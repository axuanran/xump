import path from 'node:path';
import { createRequire } from 'node:module';
import { loadCookie } from '../storage/cookieStore.js';
import { logEntry } from '../storage/logger.js';
import { createTrialError, getSongTrialInfo } from './neteaseTrial.js';

const runtimeRequire = createRequire(
  import.meta.url || path.join(path.dirname(process.execPath), 'package.json')
);
const neteaseApi = runtimeRequire('@neteasecloudmusicapienhanced/api/main.js');

const QUALITY_LEVELS = new Set([
  'standard',
  'exhigh',
  'lossless',
  'hires',
  'jyeffect',
  'sky',
  'jymaster',
]);

export const providerName = 'netease';

/**
 * @param {number} trackId
 * @param {{ quality?: string }} context
 * @returns {Promise<{ok: boolean, url?: string, mime?: string, quality?: string, source?: string, expiresAt?: number, errorCode?: string, errorMessage?: string, trial?: object}>}
 */
export async function resolve(trackId, context = {}) {
  const level = normalizeLevel(context.quality);
  const cookie = loadCookie();

  try {
    const response = await neteaseApi.song_url_v1({
      id: trackId,
      level,
      cookie: cookie || undefined,
    });

    const data = response.body || response;

    if (data.code === 301) {
      return { ok: false, errorCode: 'NEED_LOGIN', errorMessage: '需要登录' };
    }

    const song = data.data?.[0];
    if (!song) {
      return {
        ok: false,
        errorCode: 'NO_SOURCE',
        errorMessage: '没有可用音源',
      };
    }

    // A trial response still contains a playable `url` (a short clip). This
    // provider must never hand that clip to the player as if it were the full
    // track, otherwise VIP users with a stale resolver cookie silently hear
    // 20-45 second previews.
    const trial = getSongTrialInfo(song);
    if (trial) {
      logEntry({
        trackId,
        result: 'trial',
        source: 'netease',
        quality: song.level || level,
        br: song.br,
        size: song.size,
        trial,
        note: 'netease returned a preview fragment; treated as VIP_REQUIRED',
      });
      return createTrialError(trial);
    }

    if (!song.url) {
      return {
        ok: false,
        errorCode: 'NO_SOURCE',
        errorMessage: '没有可用音源',
      };
    }

    const url = song.url.replace(/^http:/, 'https:');

    return {
      ok: true,
      url,
      mime: song.type || 'audio/mpeg',
      quality: song.level || level,
      br: song.br,
      size: song.size,
      md5: song.md5,
      urlExt: getUrlExt(url),
      source: 'netease',
      trial: null,
      expiresAt: Date.now() + 30 * 60 * 1000,
    };
  } catch (error) {
    if (
      error.code === 'ECONNABORTED' ||
      error.code === 'ETIMEDOUT' ||
      error.code === 'UND_ERR_CONNECT_TIMEOUT'
    ) {
      return {
        ok: false,
        errorCode: 'PROVIDER_TIMEOUT',
        errorMessage: '音源超时',
      };
    }
    return {
      ok: false,
      errorCode: 'PROVIDER_FAILED',
      errorMessage: error.message,
    };
  }
}

function normalizeLevel(level) {
  if (typeof level === 'string' && QUALITY_LEVELS.has(level)) {
    return level;
  }
  if (level === 999000) return 'jymaster';
  if (level === 350000 || level === 'flac') return 'lossless';
  if (level === 320000) return 'exhigh';
  return 'standard';
}

function getUrlExt(url) {
  try {
    const clean = String(url).split('?')[0];
    const index = clean.lastIndexOf('.');
    return index >= 0 ? clean.slice(index + 1) : '';
  } catch {
    return '';
  }
}
