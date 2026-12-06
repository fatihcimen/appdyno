import { median } from '@appdyno/core';
import type { Timings } from '@appdyno/flows';

/** One part of a run split across machines: the `i`th of `n`, from 1. */
export type Shard = { i: number; n: number };

/** `i/n` as a shard; none where the words are no part of a split. */
export function shardOf(words: string): Shard | undefined {
  const m = /^(\d+)\/(\d+)$/.exec(words);
  const [i, n] = [Number(m?.[1]), Number(m?.[2])];
  return m && i >= 1 && i <= n ? { i, n } : undefined;
}

/** By the order of their characters' codes, which no locale changes. */
export const byCodes = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The part each name falls to, from 0. With no timings, the names in order dealt in turn. With them, the longest
 * first, each to the part that has the least time so far (the first of those that tie): a name an earlier run did not
 * time counts as the middle of those it did.
 */
function partsOf(names: string[], n: number, timings: Timings | undefined): Map<string, number> {
  const sorted = names.toSorted(byCodes);
  if (!timings) return new Map(sorted.map((name, k) => [name, k % n]));
  const timed = names.flatMap((name) => (Object.hasOwn(timings, name) ? [timings[name] ?? 0] : []));
  const guess = timed.length > 0 ? median(timed) : 1;
  const ms = (name: string) => (Object.hasOwn(timings, name) ? (timings[name] ?? 0) : guess);
  const loads = Array.from({ length: n }, () => 0);
  const parts = new Map<string, number>();
  for (const name of sorted.toSorted((a, b) => ms(b) - ms(a))) {
    const lightest = loads.indexOf(Math.min(...loads));
    parts.set(name, lightest);
    loads[lightest] = (loads[lightest] ?? 0) + ms(name);
  }
  return parts;
}

/**
 * The names that fall to a shard, in the order they were given. The split reads nothing of the machine, so that every
 * job makes the same one; with `timings`, the same file of them on every job, it is balanced by time.
 */
export function inShard<T>(
  all: T[],
  nameOf: (one: T) => string,
  { i, n }: Shard,
  timings?: Timings,
): T[] {
  const parts = partsOf(all.map(nameOf), n, timings);
  return all.filter((one) => parts.get(nameOf(one)) === i - 1);
}
