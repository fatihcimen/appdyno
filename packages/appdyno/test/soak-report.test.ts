import { describe, expect, it } from 'vitest';

/** The soak's judge, reached by its path as a device suite's own: it is no part of any package. */
const REPORT = new URL('../../../device-tests/soak-report.ts', import.meta.url).href;
type Call = {
  cycle: number;
  scenario: string;
  tool: string;
  injected: boolean;
  ok: boolean;
  ms: number;
  atMs: number;
};
type Budget = { what: string; unit: string; passed?: boolean };
const { budgets } = (await import(REPORT)) as { budgets: (run: unknown) => Budget[] };

const SCENES = ['form', 'list', 'web'];

/**
 * A run of 45 cycles whose order each cycle the seed deals: a tap takes 800 ms after `web` and 1650 after the rest, as
 * what the scenario before leaves sets it, a read of `web` is 5 times as slow one time in six, and a link and three
 * checks go with each, as a soak's scenarios have several calls.
 */
const run = (slower: (cycle: number, k: number) => number) => {
  let seed = 11;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  const cycles: {
    n: number;
    ms: number;
    order: string[];
    failed: number;
    rssMb: number;
    heapMb: number;
  }[] = [];
  const calls: Call[] = [];
  let k = 0;
  for (let n = 1; n <= 45; n++) {
    const order = [...SCENES].sort(() => next() - 0.5);
    cycles.push({ n, ms: 1, order, failed: 0, rssMb: 200, heapMb: 80 });
    order.forEach((scenario, i) => {
      const before = i > 0 ? order[i - 1] : (cycles[n - 2]?.order.at(-1) ?? 'start');
      const tap = before === 'web' ? 800 : 1650;
      const read = scenario === 'web' && next() < 1 / 6 ? 470 : 90;
      for (const [tool, ms] of [
        ['open_link', 1500],
        ['tap_screen', tap],
        ['read_screen', read],
        ['check_element', 120],
        ['check_element', 120],
        ['check_element', 120],
      ] as const)
        calls.push({
          cycle: n,
          scenario,
          tool,
          injected: false,
          ok: true,
          ms: ms * slower(n, k++),
          atMs: 0,
        });
    });
  }
  return {
    device: 'x',
    platform: 'ios',
    seed: 1,
    minutes: 30,
    threshold: 99,
    startedAt: '',
    endedAt: '',
    memory: { start: { rssMb: 200, heapMb: 80 }, end: { rssMb: 200, heapMb: 80 }, maxRssMb: 200 },
    calls,
    cycles,
    recoveries: {},
  };
};

const over = (b: Budget[]) =>
  b.filter((x) => x.unit === 'ms' && x.passed === false).map((x) => x.what);

describe("the soak's judge", () => {
  it('holds a time set by the scenario before, and a slow read now and then, as no growth', () => {
    const b = budgets(run(() => 1));
    expect(b.find((x) => x.what === 'list: tap_screen, p50')?.passed).toBe(true);
    expect(b.find((x) => x.what === 'every call, p95')?.passed).toBe(true);
    expect(over(b)).toEqual([]);
  });

  it('fails a run whose calls grow slower, and one whose stalls come more often', () => {
    expect(over(budgets(run((n) => (n > 30 ? 1.5 : 1))))).toContain('list: tap_screen, p50');
    expect(over(budgets(run((n, k) => (n > 30 && k % 10 === 0 ? 4 : 1))))).toContain(
      'every call, p95',
    );
  });
});
