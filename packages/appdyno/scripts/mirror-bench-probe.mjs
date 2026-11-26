// What a test build's viewer timed (APPDYNO_VIEWER_PROBE, mac/Viewer/SelfTestProbe.m), read back for a span of a
// run: frames from the Mac's hand-off to the display's tick, a person's click to the frame it changed on the glass,
// the main thread's stalls, and actions on the window. Times are read onto this process's `process.hrtime`, a clock
// that counts the Mac's sleep, from the viewer's, which does not: after a sleep of 3 h they were 11,441 s apart, and no
// frame fell in a span.
import { readFileSync } from 'node:fs';

/** The clock the viewer's lines are on. */
export const nowMs = () => Number(process.hrtime.bigint()) / 1e6;

/**
 * @param {number[]} values
 * @param {number} p
 */
const at = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length
    ? Math.round(
        /** @type {number} */ (sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]) *
          10,
      ) / 10
    : -1;
};

/** @param {number[]} values */
export const spread = (values) => ({
  n: values.length,
  p50: at(values, 0.5),
  p95: at(values, 0.95),
  max: at(values, 1),
});

/**
 * A line of the probe, by its kind `e`: each kind has the fields its comment in SelfTestProbe.m names; a frame that is no
 * stream's has `in` and `cap` of -1.
 * @typedef {{ e: string; st: string; at: number; h: number; sh: number; c: number; t: number; v: number;
 *   sup: boolean; in: number; cap: number; n: number; ms: number; cpu?: number; w?: unknown }} Line
 */

/** @param {string} file */
export const readProbe = (file) => {
  const lines = readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      /** @type {unknown} */
      const line = JSON.parse(l);
      return /** @type {Partial<Line> & Record<string, unknown>} */ (line);
    });
  const start = lines.find((l) => l.e === 'start');
  const ahead = typeof start?.continuous === 'number' ? start.continuous - (start.at ?? 0) : 0;
  return lines.map((line) => {
    /** @type {Record<string, unknown>} */
    const moved = {};
    for (const k of TIMES)
      if (typeof line[k] === 'number' && /** @type {number} */ (line[k]) >= 0)
        moved[k] = /** @type {number} */ (line[k]) + ahead;
    return /** @type {Line} */ ({ in: -1, cap: -1, sup: false, ...line, ...moved });
  });
};

/** The fields that are times on the viewer's clock; a time of -1 is none. */
const TIMES = ['at', 'h', 'sh', 'c', 't', 'v', 'in', 'idle', 'began', 'parentBegan'];

/**
 * The time between frames on the glass, each device's apart.
 * @param {Line[]} shown
 */
const gapsOf = (shown) => {
  /** @type {Map<string, number>} */
  const last = new Map();
  const gaps = [];
  for (const l of shown) {
    const before = last.get(l.st);
    if (before !== undefined) gaps.push(l.v - before);
    last.set(l.st, l.v);
  }
  return gaps;
};

/** Two 60 Hz frames: a frame later than this after the Mac had it is a frame a person sees late. */
const LATE_MS = 33.4;

/**
 * Frames between `from` and `to`, with what became of them.
 * @param {Line[]} lines
 * @param {number} from
 * @param {number} to
 */
export function frames(lines, from, to) {
  const all = lines.filter((l) => l.e === 'f' && l.h >= from && l.h < to);
  const shown = all.filter((l) => !l.sup);
  const seconds = (to - from) / 1000;
  const glass = shown.map((l) => l.v - l.h);
  const streamed = shown.filter((l) => l.in >= 0);
  const ticks = lines.filter((l) => l.e === 'hz' && l.at >= from && l.at < to).map((l) => l.n);
  return {
    handed: all.length,
    perSecond: Math.round((shown.length / seconds) * 10) / 10,
    /** given to the layer and never on the glass: a later one took its tick */
    superseded: all.length - shown.length,
    late: glass.filter((ms) => ms > LATE_MS).length,
    /** the Mac had it, to the tick that shows it */
    toGlass: spread(glass),
    /** of which the wait to be given to the layer, none where its source's thread gives it and the main thread's for one
     * of a new size, and the wait for a tick once it was committed */
    toMain: spread(shown.map((l) => l.sh - l.h)),
    toTick: spread(shown.map((l) => l.t - l.h)),
    /** between one frame on the glass and the next, for a device: a hole is a frame a person misses */
    glassGaps: spread(gapsOf(shown)),
    /** a stream's: arrival on the Mac, and the device's capture, to the glass */
    arrivalToGlass: spread(streamed.map((l) => l.v - l.in)),
    deviceToGlass: spread(streamed.filter((l) => l.cap >= 0).map((l) => l.cap + l.v - l.in)),
    displayHz: ticks.length ? at(ticks, 0.5) : -1,
  };
}

/**
 * A pass's main-thread CPU time, its length where the probe did not say it.
 * @param {Line} l
 */
const cpuOf = (l) => l.cpu ?? l.ms;

/**
 * How many of these spans run past 50, 100 and 250 ms, and the longest.
 * @param {number[]} spans
 */
const counted = (spans) => ({
  over50: spans.filter((ms) => ms > 50).length,
  over100: spans.filter((ms) => ms > 100).length,
  over250: spans.filter((ms) => ms > 250).length,
  longest: Math.round(Math.max(0, ...spans)),
});

/**
 * The main thread awake at once, between `from` and `to`; and as its CPU time in each, which a window kept behind is
 * judged by: an app that can never come forward runs it at the default priority, and waits for a core within a pass.
 * @param {Line[]} lines
 * @param {number} from
 * @param {number} to
 */
export function stalls(lines, from, to) {
  const busy = lines.filter((l) => l.e === 'busy' && l.at >= from && l.at < to);
  return { ...counted(busy.map((l) => l.ms)), cpu: counted(busy.map(cpuOf)) };
}

/**
 * Each click or key the window sent, to the first frame after it that `mark` was answered by, on the glass.
 * @param {Line[]} lines
 * @param {number} from
 * @param {number} to
 */
export function inputs(lines, from, to) {
  const marks = lines.filter((l) => l.e === 'mk' && l.at >= from && l.at < to);
  const sent = lines.filter((l) => l.e === 'in');
  const shown = lines.filter((l) => l.e === 'f' && !l.sup);
  const toArrival = [];
  const toGlass = [];
  for (const m of marks) {
    const input = sent.findLast((l) => l.at <= m.at && l.st === m.st);
    const frame = shown.find((l) => l.st === m.st && l.h >= m.at);
    if (!input) continue;
    toArrival.push(m.at - input.at);
    if (frame) toGlass.push(frame.v - input.at);
  }
  return { toArrival: spread(toArrival), toGlass: spread(toGlass) };
}

/**
 * Actions on the window: from each start to the tick after the window was drawn again.
 * @param {Line[]} lines
 */
export const actions = (lines) =>
  lines
    .filter((l) => l.e === 'ui')
    .map((l) => ({ what: l.w, ms: Math.round((l.v - l.at) * 10) / 10, at: l.at }));

/**
 * Each action on the window with the main thread's longest pass from it until the next action, what came of it too: the
 * parent's answers, a pane's first layout. A pass under the probe's 17 ms is not written, and counts as 0. A pass that
 * ends past the next action holds that one: the main thread handles one thing at a time, and it began from a wake before.
 * @param {Line[]} lines
 */
export function actionPasses(lines) {
  const acts = actions(lines);
  const busy = lines.filter((l) => l.e === 'busy');
  return acts.map((a, i) => {
    const until = acts[i + 1]?.at ?? Infinity;
    const passes = busy.filter((b) => b.at + b.ms > a.at && b.at + b.ms <= until);
    return {
      what: a.what,
      longest: Math.round(Math.max(0, ...passes.map((b) => b.ms))),
      cpu: Math.round(Math.max(0, ...passes.map(cpuOf))),
    };
  });
}

/**
 * Frames a window had time for and never showed, of those `frames` counts: a later one took the tick, though it came a
 * whole tick or more after. Two inside one tick are the display's limit, and no drop.
 * @param {Line[]} lines
 * @param {number} from
 * @param {number} to
 */
export function dropped(lines, from, to) {
  const all = lines.filter((l) => l.e === 'f' && l.h >= from && l.h < to);
  const ticks = lines.filter((l) => l.e === 'hz' && l.at >= from && l.at < to).map((l) => l.n);
  const tick = 1000 / Math.max(1, at(ticks, 0.5));
  const drops = all.filter((f, i) => {
    if (!f.sup) return false;
    const next = all.slice(i + 1).find((g) => g.st === f.st);
    return !next || next.h - f.h >= tick;
  }).length;
  return { drops, percent: Math.round((drops / Math.max(1, all.length)) * 1000) / 10 };
}
