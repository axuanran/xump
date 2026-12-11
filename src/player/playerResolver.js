import { getMP3, getTrackDetail } from '@/api/track';
import { isAccountLoggedIn } from '@/utils/auth';
import {
  cacheTrackSource,
  getTrackSource,
  removeCachedTrack,
} from '@/utils/db';
import { isCapacitor } from '@/utils/env';
import {
  isAudioDurationTooShort,
  isLikelyIncompleteAudio,
} from '@/utils/audioCacheValidation';
import {
  getOuterAudioUrl,
  resolveTrackSource,
} from '@/utils/resolveAudioSource';

function getRuntimeStore() {
  return globalThis?.yesplaymusicStore || null;
}

const pendingTrackCaches = new Set();

function isCacheableOnlineSource(source) {
  return (
    typeof source === 'string' &&
    (/^https?:\/\//i.test(source) || source.startsWith('/'))
  );
}

function getLocalMusicApi() {
  return globalThis?.window?.electronAPI?.localMusic || null;
}

function getStreamingApi() {
  return globalThis?.window?.electronAPI?.streaming || null;
}

export function isLocalMusicTrackId(trackId) {
  return typeof trackId === 'string' && trackId.startsWith('local:');
}

export function isStreamingTrackId(trackId) {
  return typeof trackId === 'string' && trackId.startsWith('stream:');
}

export function isCanceledRequest(error) {
  return error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED';
}

function revokeBlobUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('blob:')) return;
  try {
    URL.revokeObjectURL?.(url);
  } catch {
    // Revoking a stale object URL is best-effort.
  }
}

/**
 * Read only the duration of a local (blob) audio source.
 * Returns null when the environment cannot decode audio or the probe times out.
 *
 * @param {string} source
 * @param {number} [timeoutMs=1500]
 * @returns {Promise<number|null>}
 */
export function probeAudioDuration(source, timeoutMs = 1500) {
  return new Promise(resolve => {
    if (!source || typeof Audio !== 'function') {
      resolve(null);
      return;
    }
    let settled = false;
    const audio = new Audio();
    let timer = null;
    const finish = duration => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('error', handleError);
      try {
        audio.removeAttribute('src');
        audio.load?.();
      } catch {
        // Detach is best-effort; some embedders throw on empty sources.
      }
      resolve(duration);
    };
    const handleLoadedMetadata = () => {
      finish(Number.isFinite(audio.duration) ? audio.duration : null);
    };
    const handleError = () => finish(null);
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', handleLoadedMetadata, {
      once: true,
    });
    audio.addEventListener('error', handleError, { once: true });
    timer = setTimeout(() => finish(null), timeoutMs);
    try {
      audio.src = source;
    } catch {
      finish(null);
    }
  });
}

export default class PlayerResolver {
  constructor({ createBlobUrl, shouldCacheTrack } = {}) {
    this.createBlobUrl = createBlobUrl;
    this.shouldCacheTrack = shouldCacheTrack;
  }

  loadTrack(trackId, options = {}) {
    if (isLocalMusicTrackId(trackId)) {
      const localMusicApi = getLocalMusicApi();
      if (!localMusicApi?.get) {
        return Promise.reject(new Error('Local music is unavailable'));
      }
      return localMusicApi.get(trackId).then(track => {
        if (!track) throw new Error('Local music file is unavailable');
        return track;
      });
    }
    if (isStreamingTrackId(trackId)) {
      const streamingApi = getStreamingApi();
      if (!streamingApi?.getTrack) {
        return Promise.reject(new Error('Streaming is unavailable'));
      }
      return streamingApi.getTrack(trackId).then(track => {
        if (!track) throw new Error('Streaming track is unavailable');
        return track;
      });
    }
    return getTrackDetail(trackId, options).then(data => {
      const song = data?.songs?.[0];
      if (!song) {
        // 歌曲下架/无版权时 song/detail 会返回空 songs 数组，
        // 此前直接返回 undefined 会污染 Player 状态（后续读取 track.dt 抛错）。
        throw new Error(`Track ${trackId} is unavailable (empty song detail)`);
      }
      return song;
    });
  }

  resolveSource(track, options = {}) {
    if (track?.local === true) {
      const localMusicApi = getLocalMusicApi();
      if (!localMusicApi?.get) return Promise.resolve(track.sourceUrl || null);
      return localMusicApi
        .get(track.id)
        .then(currentTrack => currentTrack?.sourceUrl || null);
    }
    if (track?.streaming === true) {
      const streamingApi = getStreamingApi();
      if (!streamingApi?.getTrack) {
        return Promise.resolve(track.sourceUrl || null);
      }
      return streamingApi
        .getTrack(track.id)
        .then(currentTrack => currentTrack?.sourceUrl || null);
    }
    return this.resolveCachedSource(track).then(cachedSource => {
      if (cachedSource) return cachedSource;
      return resolveTrackSource(track, options)
        .then(source => {
          this.cacheResolvedSource(track, source, undefined, 'resolver');
          return source;
        })
        .catch(error => {
          if (isCanceledRequest(error)) throw error;
          return this.resolveLegacySource(track, options);
        });
    });
  }

  resolveLegacySource(track, options = {}) {
    return this.resolveNeteaseSource(track, options);
  }

  /**
   * Return a blob URL for a cached track only when the cached payload looks
   * complete. Preview fragments and interrupted downloads are deleted so the
   * next resolve can fetch a fresh source.
   *
   * @param {object} track
   * @returns {Promise<string|null>}
   */
  async resolveCachedSource(track) {
    // IndexedDB cache entries become WebView-only blob: URLs. Media3 runs in
    // another Android component and cannot open those URLs, so Android resolves
    // a fresh HTTPS source instead.
    if (isCapacitor) return null;
    const cached = await getTrackSource(String(track?.id));
    if (!cached) return null;

    if (isLikelyIncompleteAudio(cached.source?.byteLength, track)) {
      await this.dropIncompleteCache(track, 'cached payload is too small');
      return null;
    }

    if (!this.createBlobUrl) return null;
    const blobUrl = this.createBlobUrl(cached.source);
    const duration = await probeAudioDuration(blobUrl);
    if (isAudioDurationTooShort(duration, track)) {
      revokeBlobUrl(blobUrl);
      await this.dropIncompleteCache(
        track,
        `cached audio only lasts ${duration}s`
      );
      return null;
    }
    return blobUrl;
  }

  async dropIncompleteCache(track, reason) {
    console.warn(
      `[track-cache] dropping incomplete cache for track ${track?.id}: ${reason}`
    );
    try {
      await removeCachedTrack?.(track?.id);
    } catch (error) {
      console.warn(
        `[track-cache] failed to drop incomplete cache for ${track?.id}`,
        error
      );
    }
  }

  resolveNeteaseSource(track, options = {}) {
    if (!isAccountLoggedIn()) {
      const source = getOuterAudioUrl(track.id);
      this.cacheResolvedSource(track, source, undefined, 'outer');
      return Promise.resolve(source);
    }

    return getMP3(track.id, options)
      .then(result => {
        if (!result.data[0]) return null;
        if (!result.data[0].url) return null;
        if (result.data[0].freeTrialInfo !== null) return null;
        const source = result.data[0].url.replace(/^http:/, 'https:');
        this.cacheResolvedSource(track, source, result.data[0].br, 'netease');
        return source;
      })
      .catch(error => {
        if (isCanceledRequest(error)) throw error;
        return null;
      });
  }

  cacheResolvedSource(track, source, bitRate, from) {
    if (this.shouldCacheTrack?.(track) === false) return;
    if (
      isCapacitor ||
      !getRuntimeStore()?.state?.settings?.automaticallyCacheSongs ||
      !Number.isFinite(Number(track?.id)) ||
      !isCacheableOnlineSource(source)
    ) {
      return;
    }
    const cacheKey = String(track.id);
    if (pendingTrackCaches.has(cacheKey)) return;
    pendingTrackCaches.add(cacheKey);
    Promise.resolve(cacheTrackSource(track, source, bitRate, from))
      .catch(error => {
        console.error(`[track-cache] failed to cache track ${track.id}`, error);
      })
      .finally(() => pendingTrackCaches.delete(cacheKey));
  }
}
