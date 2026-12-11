/**
 * Pure helpers for judging resolver cache entries. Kept separate from
 * resolveTrack.js so they can be unit-tested without loading the whole
 * resolver/provider stack.
 */

/**
 * @param {object} cacheEntry
 * @returns {boolean} true when the cached entry was written from a preview.
 */
export function isTrialCacheEntry(cacheEntry) {
  if (!cacheEntry) return false;
  if (cacheEntry.trial === true) return true;
  if (cacheEntry.trial && typeof cacheEntry.trial === 'object') return true;
  return false;
}

/**
 * @param {object} cacheEntry
 * @returns {boolean} true when the cached URL is the unscoped outer URL.
 */
export function isUnsafeFallbackOuterUrl(cacheEntry) {
  return String(cacheEntry?.url || '').includes(
    'music.163.com/song/media/outer/url'
  );
}

/**
 * Older resolver builds cached preview fragments without a `trial` flag. The
 * recorded file size plus the track duration can still expose them: a complete
 * Netease stream is at least ~128 kbps, while a 45 second preview of a 3:51
 * track is only ~1.4 KB per second.
 *
 * @param {object} cacheEntry
 * @param {{ dt?: number }} [track]
 * @returns {boolean}
 */
export function isIncompleteCachedAudio(cacheEntry, track) {
  const seconds = Number(track?.dt) / 1000;
  const bytes = Number(cacheEntry?.size);
  if (!Number.isFinite(seconds) || seconds <= 0) return false;
  if (!Number.isFinite(bytes) || bytes <= 0) return false;
  return bytes / seconds < 12 * 1024;
}
