import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { root } from './ci-shell.js';

/** This Mac as the wait reads it, or a test's in its place. */
type Mac = {
  cores: number;
  load(): number;
  now(): number;
  pause(ms: number): Promise<unknown>;
};
/** A device suite's own, reached by its path as a script is: it is no part of any package. */
const QUIET = new URL('../../../device-tests/quiet.ts', import.meta.url).href;
const { quietNow } = (await import(QUIET)) as {
  quietNow: (maxMs?: number, mac?: Mac) => Promise<boolean>;
};

const CORES = 10;
/** Under 0.7 a core, as every wait for a quiet Mac takes it. */
const LIMIT = 7;
const STEP = Math.exp(-5 / 60);

/**
 * A Mac whose kernel counts what runs each 5 s, `queue` of them at the nth count, into its mean of a minute, as
 * getloadavg gives it, from a load of `from`: the wait on it, by a clock of its own.
 */
const waited = async (
  from: number,
  queue: (n: number) => number,
  o: { max?: number; late?: number } = {},
) => {
  let clock = 1_700;
  let counted = 0;
  let mean = from;
  const ran: number[] = [];
  const load = () => {
    for (; counted < Math.floor(clock / 5_000); counted++) {
      ran.push(queue(counted));
      mean = mean * STEP + queue(counted) * (1 - STEP);
    }
    // the kernel's own steps are of 1/2048
    return Math.round(mean * 2_048) / 2_048;
  };
  const began = clock;
  const quiet = await quietNow(o.max, {
    cores: CORES,
    load,
    now: () => clock,
    pause: (ms) => {
      clock += ms + (o.late ?? 0);
      return Promise.resolve();
    },
  });
  return { quiet, seconds: (clock - began) / 1_000, load: load(), ran };
};
/** The mean of a minute's counts, as the kernel would weigh them, had nothing run before it. */
const minute = (ran: number[]) => {
  const last = ran.slice(-12);
  const weights = last.map((_, i) => STEP ** (last.length - 1 - i));
  return (
    last.reduce((sum, n, i) => sum + n * (weights[i] ?? 0), 0) /
    weights.reduce((sum, w) => sum + w, 0)
  );
};

describe('the wait for a quiet Mac after a boot', () => {
  it('is over at once on a quiet one, as it was', async () => {
    expect(await waited(6.9, () => 1)).toMatchObject({ quiet: true, seconds: 0 });
  });

  it('ends a minute after the work did, where the mean of the boot before it took four to fall', async () => {
    const r = await waited(300, () => 1);
    expect(r.quiet).toBe(true);
    expect(r.seconds).toBeGreaterThanOrEqual(60);
    expect(r.seconds).toBeLessThan(70);
    // what the wait before this one looked at still stands over the limit fifteen times
    expect(r.load).toBeGreaterThan(100);
    const boot = await waited(20, (n) => (n < 24 ? 250 : 2));
    expect(boot.quiet).toBe(true);
    expect(boot.seconds).toBeGreaterThan(24 * 5 + 45);
    expect(boot.seconds).toBeLessThan(24 * 5 + 70);
  });

  it('goes on where work goes on, steady or in bursts, to its longest, and says so', async () => {
    for (const queue of [
      () => 8,
      () => 40,
      (n: number) => (n % 2 ? 20 : 0),
      (n: number) => (n % 6 ? 1 : 60),
    ]) {
      const r = await waited(90, queue, { max: 300_000 });
      expect(r.quiet).toBe(false);
      expect(r.seconds).toBeGreaterThanOrEqual(300);
      expect(r.seconds).toBeLessThan(302);
    }
  });

  it('never takes a minute with more in it than the limit, which the mean of before let by', async () => {
    // a wait on the mean alone: from an idle hour, a minute of 11 on 10 cores reads as 6.9
    const before = await waited(0, () => 11);
    expect(before.quiet).toBe(true);
    let seed = 20261224;
    const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
    let early = 0;
    for (let i = 0; i < 400; i++) {
      const busy = random() * 60;
      const counts = Array.from({ length: 80 }, (_, n) =>
        Math.floor(random() * (n < busy ? 200 : random() * 24)),
      );
      const r = await waited(20 + random() * 300, (n) => counts[n] ?? 0);
      if (!r.quiet || r.load <= LIMIT) continue;
      early++;
      expect(r.ran.length).toBeGreaterThanOrEqual(12);
      expect(minute(r.ran)).toBeLessThanOrEqual(LIMIT + 0.01);
    }
    expect(early).toBeGreaterThan(100);
  });

  it('counts by the time between two changes, on a Mac so busy that it looks late, and where a count changed nothing', async () => {
    const late = await waited(200, () => 1, { late: 1_900 });
    expect(late.quiet).toBe(true);
    expect(late.seconds).toBeGreaterThanOrEqual(60);
    // a mean that stands still for half a minute, each count the same as it, then falls
    let still = 0;
    const flat = await waited(30, (n) => (n < 6 ? 30 : ((still += 1), 0)));
    expect(flat.quiet).toBe(true);
    expect(still).toBeGreaterThanOrEqual(8);
    expect(minute(flat.ran)).toBeLessThanOrEqual(LIMIT + 0.01);
  });

  it('is of the suites whose own checks alone read time: where a measure of ours reads the mean, the mean must fall', () => {
    const uses = (what: string, suite: string) =>
      readFileSync(join(root, `device-tests/${suite}.test.ts`), 'utf8').includes(what);
    for (const suite of ['hub-switch', 'lifecycle']) {
      expect([suite, uses('quietNow()', suite), uses('quietHost', suite)]).toEqual([
        suite,
        true,
        false,
      ]);
      // the gate that refuses a measure over a load of 0.8 a core reads the kernel's mean
      expect([suite, uses('measure', suite)]).toEqual([suite, false]);
    }
    for (const suite of ['gate-why', 'perf-compare', 'ios-perf', 'measure-wrap', 'journey'])
      expect([suite, uses('quietNow', suite)]).toEqual([suite, false]);
  });
});
