import { describe, expect, it } from 'vitest';
import { byMinute, quietAndBusy } from '../scripts/mirror-bench-minutes.mjs';
import { panelHz, phoneFpsNeeded } from '../scripts/mirror-bench-phone.mjs';

const second = (o: Record<string, number>) => ({
  lostPackets: 0,
  heldPictures: 0,
  droppedPictures: 0,
  frozenMs: 0,
  arrived: 60,
  load: 10,
  ...o,
});

describe('a stream, minute by minute', () => {
  it('gives each minute its own rise, its worst load, and takes a reconnect from zero', () => {
    const seconds = [
      ...Array.from({ length: 60 }, () => second({})),
      second({ lostPackets: 100, heldPictures: 30, frozenMs: 500, load: 300, loopLagMs: 80 }),
      ...Array.from({ length: 59 }, () =>
        second({ lostPackets: 100, heldPictures: 30, frozenMs: 500 }),
      ),
      second({ lostPackets: 5, heldPictures: 2, frozenMs: 40 }),
    ];
    const minutes = byMinute(seconds);
    expect(minutes.map((m: { lost: number }) => m.lost)).toEqual([0, 100, 5]);
    expect(minutes[1]).toMatchObject({ held: 30, frozenMs: 500, load: 300, lagMs: 80 });
    expect(minutes[2]).toMatchObject({ held: 2, frozenMs: 40 });
  });

  it('leaves out seconds with no counts, and tells quiet minutes from loaded ones', () => {
    const seconds = [{ arrived: 1, load: 1 }, second({ lostPackets: 3, load: 100 }), second({})];
    const minutes = byMinute(seconds);
    expect(minutes).toHaveLength(1);
    expect(quietAndBusy(minutes, 60)).toEqual([
      'at or under load 60: 0 min, 0 lost, 0 of 0 pictures held, 0.0 s frozen',
      'above load 60: 1 min, 3 lost, 0 of 120 pictures held, 0.0 s frozen',
    ]);
  });
});

describe("a phone's panel", () => {
  // as a 120 Hz phone lists them: the mirror's display first, at the system's 60, and the panel resting at 60 now
  const dump = [
    '  DisplayDeviceInfo{"appdyno-mirror": uniqueId="virtual:shell,appdyno-mirror", 720 x 1600, modeId 1, renderFrameRate 60.0, modes [{id=1, width=720, height=1600, fps=60.0, vsync=60.0}]}',
    '  DisplayDeviceInfo{"Built-in Screen": uniqueId="local:1", 1080 x 2400, modeId 2, renderFrameRate 60.0, modes [{id=1, width=1080, height=2400, fps=120.0, vsync=120.0}, {id=2, width=1080, height=2400, fps=60.0, vsync=60.0}]}',
  ].join('\n');

  it('is read by its own modes, not by the mirror beside it or its rate at rest', () => {
    expect(panelHz(dump)).toBe(120);
    expect(() => panelHz('Display Devices: size=0')).toThrow(/rates/);
  });

  it('takes 60 frames of an app drawing 120 as a miss, and 59 of one drawing 60 as a pass', () => {
    expect(phoneFpsNeeded(120, 119.5)).toBeGreaterThan(60);
    expect(phoneFpsNeeded(60, 60)).toBe(59);
    expect(phoneFpsNeeded(120, 40)).toBe(59);
  });
});
