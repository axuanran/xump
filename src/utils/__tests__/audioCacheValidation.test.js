import { describe, expect, it } from 'vitest';
import {
  isAudioDurationTooShort,
  isLikelyIncompleteAudio,
} from '../audioCacheValidation';

describe('audio cache validation', () => {
  it('flags a 45 second preview cached for a 3:51 track', () => {
    expect(isLikelyIncompleteAudio(720000, { dt: 231000 })).toBe(true);
  });

  it('accepts a complete 128 kbps payload', () => {
    expect(isLikelyIncompleteAudio(231 * 16 * 1024, { dt: 231000 })).toBe(
      false
    );
  });

  it('ignores payloads or tracks without usable metadata', () => {
    expect(isLikelyIncompleteAudio(1000, {})).toBe(false);
    expect(isLikelyIncompleteAudio(0, { dt: 231000 })).toBe(false);
    expect(isLikelyIncompleteAudio(undefined, { dt: 231000 })).toBe(false);
  });

  it('detects audio elements much shorter than the track', () => {
    expect(isAudioDurationTooShort(45, { dt: 231000 })).toBe(true);
    expect(isAudioDurationTooShort(231, { dt: 231000 })).toBe(false);
    expect(isAudioDurationTooShort(null, { dt: 231000 })).toBe(false);
    expect(isAudioDurationTooShort(45, {})).toBe(false);
  });
});
