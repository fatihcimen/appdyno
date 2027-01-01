import type { NetworkEntry } from '@appdyno/core';

/** The most stretches a capture is counted in: as many as a window draws apart. */
const MOST = 120;
const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
/** How long a stretch may be, each of a length a person counts in. */
const STEPS = [
  ...[0.1, 0.2, 0.5, 1, 2, 5, 10, 30].map((n) => n * SECOND),
  ...[1, 2, 5, 10, 30].map((n) => n * MINUTE),
  ...[1, 3, 6, 12, 24].map((n) => n * HOUR),
];

/**
 * How many requests began in each stretch of a capture, and how many of those went wrong: `from` the first one's start
 * in ms since 1970, each `step` ms long. A stretch begins at a whole number of its own length, so that none moves as
 * more come.
 */
export type Spread = { from: number; step: number; all: number[]; bad: number[] };

/** None where fewer than two say when they began, or all began at once: there is no time to look along. */
export function spreadOf<E extends Pick<NetworkEntry, 'at'>>(
  entries: readonly E[],
  wrong: (e: E) => boolean,
): Spread | undefined {
  const began = entries.flatMap((e) => {
    const at = Date.parse(e.at ?? '');
    return Number.isNaN(at) ? [] : [{ at, e }];
  });
  const first = began.reduce((a, { at }) => Math.min(a, at), Infinity);
  const last = began.reduce((a, { at }) => Math.max(a, at), -Infinity);
  if (!(last > first)) return undefined;
  const long = (step: number) => Math.floor(last / step) - Math.floor(first / step) + 1;
  const step = STEPS.find((s) => long(s) <= MOST) ?? Math.ceil((last - first) / (MOST - 1));
  const from = Math.floor(first / step) * step;
  const all = Array.from({ length: long(step) }, () => 0);
  const bad = all.map(() => 0);
  for (const { at, e } of began) {
    const i = Math.floor((at - from) / step);
    all[i] = (all[i] ?? 0) + 1;
    if (wrong(e)) bad[i] = (bad[i] ?? 0) + 1;
  }
  return { from, step, all, bad };
}
