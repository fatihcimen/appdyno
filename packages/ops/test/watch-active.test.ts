import type { FrameMark, LiveSample } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { bursts, measureSpans, type Watched } from '../src/watch/active.js';
import type { RunSpan } from '../src/watch/spans.js';

const T = 1_795_000_000_000;
const OFFSET = 25;

/** `n` frames of `ms` each, one after another from `at`: an animation the app drew. */
const drawn = (at: number, n: number, ms = 16): FrameMark[] =>
  Array.from({ length: n }, (_, i) => ({ at: T + at + i * ms, ms }));

/** A reading a second, on this Mac's clock: the device's minus the offset. */
const reading = (at: number, over: Partial<LiveSample>): LiveSample => ({
  at: T + at - OFFSET,
  ...over,
});

const span = (id: string, at: number, ms: number, over: Partial<RunSpan> = {}): RunSpan => ({
  id,
  at: T + at,
  ms,
  withinMs: 1,
  by: 'log',
  ...over,
});

const watched = (over: Partial<Watched> = {}): Watched => ({
  frames: { frames: [], input: [] },
  samples: [],
  offsetMs: OFFSET,
  ...over,
});

describe('bursts of frames', () => {
  it("are frames closer than the settle's quiet window, joined", () => {
    const frames = [
      ...drawn(0, 3),
      // 199 ms after the last ended: the same burst
      ...drawn(48 + 199, 2),
      // 200 ms after: the screen held still between
      ...drawn(48 + 199 + 32 + 200, 1),
    ];
    expect(bursts(frames).map((b) => [b.at - T, b.end - T])).toEqual([
      [0, 279],
      [479, 495],
    ]);
  });
});

describe('the app at work and waiting', () => {
  it('add up to the span, and a stretch drawn while the CPU was busy counts once', () => {
    const [s] = measureSpans(
      [span('checkout.pay', 0, 5_000)],
      watched({
        frames: { frames: drawn(100, 25) },
        samples: [
          // busy in the second of the frames, and in one with none
          reading(0, { cpuPercent: 60 }),
          reading(1_000, { cpuPercent: 4 }),
          reading(2_000, { cpuPercent: 35 }),
          reading(3_000, { cpuPercent: 0 }),
        ],
      }),
    );
    expect(s).toMatchObject({ activeMs: 2_000, waitingMs: 3_000 });
  });

  it('is counted only inside the span: work before or after it is not its own', () => {
    const [s] = measureSpans(
      [span('a', 1_000, 1_000)],
      watched({ frames: { frames: [...drawn(500, 100), ...drawn(1_900, 50)] } }),
    );
    // frames from 500 to 2100 and 1900 to 2700 are one burst, of which 1000 to 2000 is the span's
    expect(s).toMatchObject({ activeMs: 1_000, waitingMs: 0 });
  });

  it('comes from the CPU alone where no frames were seen, and says why there are none', () => {
    const [s] = measureSpans(
      [span('a', 0, 3_000)],
      watched({
        frames: { why: 'the trace could not be read' },
        samples: [reading(0, { cpuPercent: 50 }), reading(1_000, { cpuPercent: 1 })],
      }),
    );
    expect(s).toMatchObject({ activeMs: 1_000, waitingMs: 2_000 });
    expect(s?.absent.frames).toBe('the trace could not be read');
    expect(s?.framesP95Ms).toBeUndefined();
  });

  it('comes from the reading of the second a span shorter than one fell in', () => {
    const [s] = measureSpans(
      [span('a', 0, 300)],
      watched({
        frames: { why: 'the trace could not be read' },
        samples: [reading(-500, { cpuPercent: 50 })],
      }),
    );
    expect(s).toMatchObject({ activeMs: 300, waitingMs: 0 });
  });

  it('is not there, never 0, with no frames and no CPU reading, and says why', () => {
    const [s] = measureSpans(
      [span('a', 0, 3_000)],
      watched({
        frames: { why: 'no frame source on this device' },
        samples: [reading(0, { absent: { cpuPercent: 'not read here' } })],
      }),
    );
    expect(s).not.toHaveProperty('activeMs');
    expect(s).not.toHaveProperty('waitingMs');
    expect(s?.absent.active).toBe(
      'no frames (no frame source on this device) and no CPU reading (not read here)',
    );
  });
});

describe('a response', () => {
  it("runs from an input's end to the end of the burst it set off", () => {
    const [s] = measureSpans(
      [span('a', 0, 10_000)],
      watched({
        frames: {
          // a tap at 1000 answered by frames from 1050 to 1450; a swipe 3000 to 3300 flung on to 3800
          frames: [...drawn(1_050, 25), ...drawn(3_000, 50)],
          input: [
            { at: T + 1_000, ms: 20 },
            { at: T + 3_000, ms: 300 },
            // a touch that moved nothing: no response, not a fast one
            { at: T + 6_000, ms: 20 },
          ],
        },
      }),
    );
    expect(s?.response).toEqual({ p50Ms: 465, p95Ms: 497, n: 2 });
  });

  it('is not there where the device does not say what reached the app, nor where nothing did', () => {
    const frames = drawn(0, 10);
    const [unsaid] = measureSpans([span('a', 0, 1_000)], watched({ frames: { frames } }));
    expect(unsaid).not.toHaveProperty('response');
    expect(unsaid?.absent.response).toBe('this device does not say what reached the app');
    const [none] = measureSpans([span('a', 0, 1_000)], watched({ frames: { frames, input: [] } }));
    expect(none?.absent.response).toBe('no input reached the app in this span');
  });
});

describe("a span's frames and memory", () => {
  it('are its slowest frames, the frozen ones, and the most it held', () => {
    const [s, idle] = measureSpans(
      [span('a', 0, 2_000), span('idle', 5_000, 1_000)],
      watched({
        frames: { frames: [...drawn(0, 19), { at: T + 400, ms: 800 }] },
        samples: [reading(100, { memoryMb: 120 }), reading(1_100, { memoryMb: 150 })],
      }),
    );
    expect(s).toMatchObject({ framesP95Ms: 55, frozen: 1, memoryKb: 150 * 1024 });
    // drew nothing, so froze nothing, and has no slowest frame to give
    expect(idle).toMatchObject({ frozen: 0, absent: { frames: 'no frame in this span' } });
    expect(idle?.absent.memory).toBe('no memory reading in this span');
  });

  it('say why only of a run that never had the reading, not a span that fell between two', () => {
    const gone = { at: T + 9_000, absent: { memoryMb: 'dev.appdyno.fixture is not running' } };
    const [between] = measureSpans(
      [span('between', 2_000, 1_000)],
      watched({ samples: [reading(100, { memoryMb: 120 }), gone] }),
    );
    expect(between?.absent.memory).toBe('no memory reading in this span');
    const [never] = measureSpans([span('never', 2_000, 1_000)], watched({ samples: [gone] }));
    expect(never?.absent.memory).toBe('dev.appdyno.fixture is not running');
  });
});
