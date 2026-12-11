import { describe, expect, it } from 'vitest';
import {
  isIncompleteCachedAudio,
  isTrialCacheEntry,
  isUnsafeFallbackOuterUrl,
} from '../resolver/cacheEntry.js';

describe('resolver cache entry guards', () => {
  it('rejects entries written from a preview fragment', () => {
    expect(isTrialCacheEntry({ trial: true })).toBe(true);
    expect(isTrialCacheEntry({ trial: { start: 0, end: 45 } })).toBe(true);
  });

  it('accepts normal entries', () => {
    expect(isTrialCacheEntry({ trial: null })).toBe(false);
    expect(isTrialCacheEntry({})).toBe(false);
    expect(isTrialCacheEntry(null)).toBe(false);
  });

  it('flags the unscoped fallback outer URL', () => {
    expect(
      isUnsafeFallbackOuterUrl({
        url: 'https://music.163.com/song/media/outer/url?id=1',
      })
    ).toBe(true);
    expect(
      isUnsafeFallbackOuterUrl({ url: 'https://m801.music.126.net/a.mp3' })
    ).toBe(false);
  });

  it('flags legacy 45 second cache entries for a full-length track', () => {
    expect(
      isIncompleteCachedAudio({ size: 720000 }, { dt: 231000 })
    ).toBe(true);
    expect(
      isIncompleteCachedAudio({ size: 231 * 16 * 1024 }, { dt: 231000 })
    ).toBe(false);
    expect(isIncompleteCachedAudio({ size: 720000 }, undefined)).toBe(false);
  });
});
