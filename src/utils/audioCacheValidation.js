// Helpers for spotting preview fragments or truncated downloads before they
// are written to (or played from) the offline track cache.
//
// Netease previews are short clips served at 128 kbps. A complete track at the
// lowest supported bitrate is ~16 KB per second, so anything below ~12 KB per
// second is either a preview fragment or a partial download.

export const MIN_FULL_AUDIO_BYTES_PER_SECOND = 12 * 1024;

export function getTrackDurationSeconds(track) {
  const milliseconds = Number(track?.dt);
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) return 0;
  return milliseconds / 1000;
}

/**
 * @param {number} byteLength
 * @param {{ dt?: number }} track
 * @returns {boolean} true when the cached payload is plausibly incomplete.
 */
export function isLikelyIncompleteAudio(byteLength, track) {
  const bytes = Number(byteLength);
  const seconds = getTrackDurationSeconds(track);
  if (!Number.isFinite(bytes) || bytes <= 0 || seconds <= 0) return false;
  return bytes / seconds < MIN_FULL_AUDIO_BYTES_PER_SECOND;
}

/**
 * @param {number} duration seconds reported by the audio element
 * @param {{ dt?: number }} track
 * @param {number} [ratio=0.8] allowed shortfall before treating as a preview
 * @returns {boolean}
 */
export function isAudioDurationTooShort(duration, track, ratio = 0.8) {
  const seconds = getTrackDurationSeconds(track);
  const value = Number(duration);
  if (!Number.isFinite(value) || value <= 0 || seconds <= 0) return false;
  return value < seconds * ratio;
}
