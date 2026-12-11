import { describe, expect, it } from 'vitest';
import {
  createTrialError,
  getSongTrialInfo,
} from '../providers/neteaseTrial.js';

describe('netease trial detection', () => {
  it('treats null, absent, and legacy "null" markers as a full track', () => {
    expect(getSongTrialInfo({ freeTrialInfo: null })).toBeNull();
    expect(getSongTrialInfo({})).toBeNull();
    expect(getSongTrialInfo({ freeTrialInfo: 'null' })).toBeNull();
  });

  it('detects a preview fragment object', () => {
    expect(
      getSongTrialInfo({ freeTrialInfo: { start: 0, end: 45 } })
    ).toEqual({ start: 0, end: 45 });
  });

  it('detects unexpected truthy markers defensively', () => {
    expect(getSongTrialInfo({ freeTrialInfo: true })).toEqual({ raw: true });
  });

  it('builds a VIP_REQUIRED error carrying the trial range', () => {
    const error = createTrialError({ start: 0, end: 45 });

    expect(error).toMatchObject({ ok: false, errorCode: 'VIP_REQUIRED' });
    expect(error.errorMessage).toContain('0-45s');
  });
});
