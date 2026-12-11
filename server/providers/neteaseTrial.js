/**
 * Helpers for recognising Netease preview-only responses.
 *
 * `/song/url/v1` returns `freeTrialInfo` whenever the account may only hear a
 * short preview. It can be `null` (full song), an object (trial), or the string
 * "null" (a few legacy/unblock responses). Anything else means "trial only".
 */

/**
 * @param {object} song
 * @returns {object|null}
 */
export function getSongTrialInfo(song) {
  const info = song?.freeTrialInfo;
  if (info === null || info === undefined || info === 'null') return null;
  if (typeof info === 'object') return info;
  return { raw: info };
}

export function formatTrialRange(trial) {
  const start = Number(trial?.start);
  const end = Number(trial?.end);
  if (Number.isFinite(start) && Number.isFinite(end)) {
    return `${start}-${end}s`;
  }
  return 'unknown range';
}

export function createTrialError(trial) {
  return {
    ok: false,
    errorCode: 'VIP_REQUIRED',
    errorMessage: `需要有效权益（仅返回试听片段 ${formatTrialRange(trial)}）`,
    trial,
  };
}
