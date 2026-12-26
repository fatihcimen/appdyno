/** A request as its beat is told by: what it asked of where, when it began, how long it took and if it was answered. */
export type Ask = { id: number; key: string; at: number; ms: number; ok: boolean };

/**
 * What an app asks of one address on a timer: how far apart, when first and last, and the requests, but for the
 * one that set it going.
 */
export type Timer = { key: string; everyMs: number; first: number; last: number; ids: number[] };

/** Requests on an even beat that make a timer: three are two gaps, which chance makes even. */
const MIN_ASKS = 4;
/** The shortest beat taken for one: requests closer than this are a burst. */
const MIN_EVERY_MS = 1_000;
/** How far a gap may be from the beat's first, of it: a timer set as an answer comes has the answer's time in it. */
const UNEVEN = 0.15;
/** The share of an address's requests, while its beat lasts, that keep it: under this some fall on any beat. */
const MOST = 0.6;
/** Requests that may stand between a beat's first two, as those an action sends, and the newest a beat is sought in. */
const BETWEEN = 2;
const NEWEST = 200;
/** How far apart two waits from an action to its request are, where the action is what sends it. */
const SAME_WAIT_MS = 150;

/** The requests on the beat that `first` and `second` set, each the nearest to a gap after the one before. */
function beatOf(first: Ask, second: Ask, after: Ask[]) {
  const gap = second.at - first.at;
  const beat = [first, second];
  let last = second.at;
  let near: Ask | undefined;
  const off = (a: Ask) => Math.abs(a.at - last - gap);
  for (const a of after) {
    if (near && a.at > last + gap * (1 + UNEVEN)) {
      beat.push(near);
      last = near.at;
      near = undefined;
    }
    if (a.at > last + gap * (1 + UNEVEN)) break;
    if (off(a) <= gap * UNEVEN && (!near || off(a) < off(near))) near = a;
  }
  return near ? [...beat, near] : beat;
}

/** A beat whole: with those of the `older` requests that keep it, found by the same steps the other way. */
function sinceBegun(beat: Ask[], older: Ask[]) {
  const [first, second] = beat;
  if (!first || !second) return beat;
  const back = (a: Ask): Ask => ({ ...a, at: -a.at });
  const before = beatOf(back(second), back(first), older.toReversed().map(back)).slice(2);
  return [...before.toReversed().map(back), ...beat];
}

/** The longest beat among an address's requests, the oldest first. */
function longestOf(asks: Ask[]) {
  let longest: Ask[] = [];
  for (const [i, first] of asks.entries())
    for (const [j, second] of asks.slice(i + 1, i + 2 + BETWEEN).entries()) {
      if (second.at - first.at < MIN_EVERY_MS) continue;
      const beat = beatOf(first, second, asks.slice(i + j + 2));
      if (beat.length > longest.length) longest = beat;
    }
  return longest;
}

const spread = (n: number[]) => Math.max(...n) - Math.min(...n);

/**
 * Whether the actions keep the beat, as a flow that taps Refresh again and again: each request waits about as long
 * after the newest action, or as long as the others after some action before it.
 */
function keptByActions(beat: Ask[], gap: number, began: number[]) {
  const waits = beat.map(({ at }) =>
    began.filter((b) => b <= at && b > at - gap).map((b) => at - b),
  );
  const [first = [], ...rest] = waits;
  if (waits.some((w) => w.length === 0)) return false;
  return (
    spread(waits.map((w) => Math.min(...w))) <= 2 * UNEVEN * gap ||
    first.some((w) => rest.every((r) => r.some((x) => Math.abs(x - w) <= SAME_WAIT_MS)))
  );
}

/** Whether a beat is a timer's: idle between its requests, not tried again after failures, and no action's. */
function isTimer(beat: Ask[], asks: Ask[], began: number[]) {
  const [first, last] = [beat[0], beat.at(-1)];
  if (!first || !last || beat.length < MIN_ASKS) return false;
  const gap = (last.at - first.at) / (beat.length - 1);
  const before = beat.slice(0, -1);
  return (
    before.every((a, i) => (beat[i + 1]?.at ?? 0) - a.at - a.ms >= gap / 2) &&
    before.filter((a) => a.ok).length * 2 >= before.length &&
    beat.length >= MOST * asks.filter((a) => a.at >= first.at && a.at <= last.at).length &&
    !keptByActions(beat, gap, began)
  );
}

/**
 * What the app asks on a timer, as a status it polls, among its requests: time alone ties a request to the action before
 * it, and one of these falls under whatever action comes then. `began`: when the actions began, the oldest first. What
 * could be an action's is left to it: a beat has four requests, is even, and is not the actions' own. A beat's first
 * request is what an action set going, if one did.
 */
export function timersIn(asks: Ask[], began: number[]): Timer[] {
  const by = new Map<string, Ask[]>();
  for (const a of asks) {
    const same = by.get(a.key);
    if (same) same.push(a);
    else by.set(a.key, [a]);
  }
  return [...by].flatMap(([key, all]) => {
    const timers: Timer[] = [];
    const sorted = all.toSorted((a, b) => a.at - b.at);
    let [older, left] = [sorted.slice(0, -NEWEST), sorted.slice(-NEWEST)];
    for (;;) {
      const newest = longestOf(left);
      if (!isTimer(newest, left, began))
        return timers.toSorted((a, b) => (a.ids[0] ?? 0) - (b.ids[0] ?? 0));
      const beat = sinceBegun(newest, older);
      const [first, last] = [beat[0]?.at ?? 0, beat.at(-1)?.at ?? 0];
      timers.push({
        key,
        everyMs: Math.round((last - first) / (beat.length - 1) / 100) * 100,
        first,
        last,
        ids: beat.slice(1).map((a) => a.id),
      });
      const on = new Set(beat.map((a) => a.id));
      [older, left] = [older, left].map((some) => some.filter((a) => !on.has(a.id))) as [
        Ask[],
        Ask[],
      ];
    }
  });
}
