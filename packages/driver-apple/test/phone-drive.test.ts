import { describe, expect, it } from 'vitest';
import { driveOf, runnerAtHand } from '../src/phone-drive.js';
import { phoneRunner } from '../src/teams.js';

// a made-up id
const PHONE = '00008110-0000000000000003';
const NOW = Date.parse('2026-11-02T00:00:00Z');

describe('how an iPhone is driven', () => {
  it('by the runner where signing is named, or one was signed for it and has an hour left', () => {
    phoneRunner.remove(PHONE);
    expect(runnerAtHand(PHONE, undefined, {}, NOW)).toBe(false);
    expect(runnerAtHand(PHONE, { team: 'AAAAA11111' }, {}, NOW)).toBe(true);
    expect(runnerAtHand(PHONE, undefined, { APPDYNO_IOS_PROFILE: '/p' }, NOW)).toBe(true);
    expect(runnerAtHand(PHONE, undefined, { APPDYNO_IOS_TEAM: 'AAAAA11111' }, NOW)).toBe(true);
    phoneRunner.write(PHONE, { expires: '2026-11-02T00:30:00Z' });
    expect(runnerAtHand(PHONE, undefined, {}, NOW)).toBe(false);
    phoneRunner.write(PHONE, { expires: '2026-11-09T00:00:00Z' });
    expect(runnerAtHand(PHONE, undefined, {}, NOW)).toBe(true);
    phoneRunner.remove(PHONE);
  });

  it('with nothing installed from iOS 27 on, where no runner is at hand', () => {
    expect(driveOf(false, '27.2')).toBe('bare');
    expect(driveOf(false, '28.0')).toBe('bare');
    expect(driveOf(false, '26.5')).toBe('runner');
    expect(driveOf(true, '27.2')).toBe('runner');
    expect(driveOf(false, undefined)).toBe('runner');
  });
});
