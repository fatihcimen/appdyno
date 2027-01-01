import type { Tap, Till } from '../shop/till.ts';

/**
 * A run on one clock: what the agent did, then what the visitor did, each with the screen it met and the one it led to.
 * Pure: the page draws it, and a moment of it is found again from the time alone. What makes a run is in `hand.ts`.
 */

/** A request a step sent. The example shop has no server: these are drawn in, and the page says so. */
export type Request = { method: string; path: string; status: number; at: number; ms: number };

export type Step = {
  /** When it began, in ms from the run's start, and how long it took. */
  t: number;
  ms: number;
  who: 'agent' | 'you';
  /** What was tapped, and its name on the screen. Without them the screen was read. */
  tapped?: Tap;
  name: string;
  before: Till;
  after: Till;
  request?: Request;
  /** The app died of it. */
  bad: boolean;
};
/** There is always a first step. */
export type Run = readonly [Step, ...Step[]];

export const endOf = (run: Run) => {
  const { t, ms } = run.at(-1) ?? run[0];
  return t + ms;
};

/** What a moment shows: its step, the phone as it was, and where the finger was while it was down. */
export const momentAt = (run: Run, t: number) => {
  const index = Math.max(
    0,
    run.findLastIndex((step) => step.t <= t),
  );
  const step = run[index] ?? run[0];
  const over = t >= step.t + step.ms;
  return {
    index,
    step,
    over,
    till: over ? step.after : step.before,
    pressed: over ? undefined : step.tapped,
  };
};

/** Where the arrows stop: each step's start, where the app died and where the run ends. Or only where it died. */
const stopsOf = (run: Run, problems: boolean) => {
  const died = run.filter((step) => step.bad).map((step) => step.t + step.ms);
  return problems
    ? died
    : [...run.map((step) => step.t), ...died, endOf(run)].sort((a, b) => a - b);
};

/** The stop after or before a moment, or the next problem. With none that way, the last one there is. */
export const nextStop = (run: Run, t: number, way: number, problems = false) => {
  const stops = stopsOf(run, problems);
  return way > 0
    ? (stops.find((stop) => stop > t) ?? stops.at(-1) ?? t)
    : (stops.findLast((stop) => stop < t) ?? stops[0] ?? t);
};

/** A moment as a clock shows it: minutes, seconds and tenths. */
export const clockOf = (ms: number) => {
  const tenths = Math.floor(ms / 100);
  const seconds = Math.floor(tenths / 10);
  const two = String(seconds % 60).padStart(2, '0');
  return `${Math.floor(seconds / 60)}:${two}.${tenths % 10}`;
};
