import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  actionPasses,
  actions,
  frames,
  inputs,
  readProbe,
  stalls,
} from '../scripts/mirror-bench-probe.mjs';

/** Two devices' frames as the viewer's probe writes them, one of them taken over by a later one at its tick. */
const LINES = [
  { e: 'hz', n: 120, at: 500 },
  { e: 'f', st: 'a', h: 1000, sh: 1001, c: 1002, t: 1005, v: 1015 },
  { e: 'f', st: 'a', h: 1003, sh: 1004, c: 1004, t: 1005, v: 1015, sup: true },
  { e: 'f', st: 'a', h: 1010, sh: 1011, c: 1012, t: 1013, v: 1023 },
  { e: 'f', st: 'b', h: 1020, sh: 1021, c: 1022, t: 1030, v: 1040, in: 1016, cap: 30 },
  { e: 'f', st: 'a', h: 1050, sh: 1052, c: 1052, t: 1088, v: 1098 },
  { e: 'in', op: 'touch', st: 'a', at: 990 },
  { e: 'mk', st: 'a', at: 1008 },
  { e: 'busy', at: 1100, ms: 60, cpu: 40 },
  { e: 'busy', at: 1200, ms: 300, cpu: 30 },
  { e: 'busy', at: 5000, ms: 900 },
  { e: 'ui', w: { op: 'poke', pane: 3 }, at: 2000, v: 2042.25 },
].map((l) => ({ in: -1, cap: -1, sup: false, ...l })) as unknown as Parameters<typeof frames>[0];

describe("the window's probe, read back", () => {
  it("reads the viewer's times onto this process's clock, which counted the Mac's sleep too", () => {
    const file = join(mkdtempSync(join(tmpdir(), 'appdyno-probe-')), 'probe.jsonl');
    const lines = [
      { e: 'start', at: 5_000, continuous: 16_441_000, began: 4_000 },
      { e: 'f', st: 'a', h: 6_000, sh: 6_001, c: 6_002, t: 6_005, v: 6_015, in: -1, cap: 30 },
      { e: 'hz', n: 60, at: 6_500 },
    ];
    writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n'));
    const [start, frame, hz] = readProbe(file);
    expect(start).toMatchObject({ at: 16_441_000, began: 16_440_000 });
    // a time of -1 is none, and a latency is no time
    expect(frame).toMatchObject({ h: 16_442_000, v: 16_442_015, in: -1, cap: 30 });
    expect(frames(readProbe(file), 16_441_500, 16_443_000)).toMatchObject({
      handed: 1,
      displayHz: 60,
    });
    expect(hz?.n).toBe(60);
  });

  it('counts what reached the glass, what a later frame took over, and what came late', () => {
    const f = frames(LINES, 0, 2000);
    expect(f).toMatchObject({ handed: 5, superseded: 1, late: 1, perSecond: 2, displayHz: 120 });
    expect(f.toGlass).toEqual({ n: 4, p50: 20, p95: 48, max: 48 });
    expect(f.toTick.max).toBe(38);
    expect(f.arrivalToGlass).toEqual({ n: 1, p50: 24, p95: 24, max: 24 });
    expect(f.deviceToGlass.p50).toBe(54);
    // a's frames on the glass at 1015, 1023, 1098
    expect(f.glassGaps.max).toBe(75);
  });

  it('times a click to the first frame after its mark, on the glass', () => {
    expect(inputs(LINES, 0, 2000)).toMatchObject({
      toArrival: { n: 1, p50: 18 },
      toGlass: { n: 1, p50: 33 },
    });
  });

  it('counts the stalls of a span by their length', () => {
    expect(stalls(LINES, 0, 2000)).toEqual({
      over50: 2,
      over100: 1,
      over250: 1,
      longest: 300,
      // as the main thread's CPU time in each, where it waited for a core
      cpu: { over50: 0, over100: 0, over250: 0, longest: 40 },
    });
  });

  it('times an action to the tick after it was drawn', () => {
    expect(actions(LINES)).toEqual([{ what: { op: 'poke', pane: 3 }, ms: 42.3, at: 2000 }]);
  });

  it('gives each action the passes that end before the next, and the one it is handled in, begun at a wake before it', () => {
    const act = (at: number, pane: number) => ({
      e: 'ui',
      w: { op: 'poke', pane },
      at,
      idle: at,
      v: at,
    });
    const busy = (at: number, ms: number, cpu?: number) => ({ e: 'busy', at, ms, cpu });
    // the second action's own pass woke 2 ms before it was handled, and is its alone
    const lines = [
      act(1000, 1),
      busy(1000, 30),
      busy(1500, 20),
      act(2000, 2),
      busy(1998, 90, 25),
    ] as unknown as Parameters<typeof actionPasses>[0];
    expect(actionPasses(lines).map((p) => p.longest)).toEqual([30, 90]);
    // and as each pass's CPU time, its length where the probe said none
    expect(actionPasses(lines).map((p) => p.cpu)).toEqual([30, 25]);
  });
});
