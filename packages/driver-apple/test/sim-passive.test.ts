import { describe, expect, it } from 'vitest';
import { presentsAsFrames } from '../src/sim-passive.js';

describe("a simulator's screen, followed with nothing in it", () => {
  it('makes each present a frame that lasts until the next, and the first of a stretch a refresh', () => {
    // a scroll at 60 Hz, a second of stillness, then one change, as a cursor's blink
    const scroll = [1000, 1016.7, 1033.3, 1050, 1066.7];
    const m = presentsAsFrames([...scroll, 2066.7]);
    expect(m.frames.map((f) => Math.round(f.ms))).toEqual([17, 17, 17, 17, 17, 17]);
    // a present after stillness was drawn in the refresh before it: not a frame a second long
    expect(m.frames.at(-1)?.at).toBeCloseTo(2050);
    expect(m.frames[0]?.at).toBeCloseTo(983.3);
    expect(m.frames[1]?.at).toBe(1000);
  });

  it('says a frame has no length of its own here, so that no frozen frame is counted as 0', () => {
    const m = presentsAsFrames([1000, 1016.7]);
    expect(m.untimed).toContain('a frozen frame reads as a screen held still');
    expect(m.limits).toContain('status bar');
    expect(m.input).toBeUndefined();
  });

  it('has no frames where the screen never changed', () => {
    expect(presentsAsFrames([]).frames).toEqual([]);
  });
});
