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

const SCENES = ['form', 'list', 'web', 'dialog', 'rotate', 'read', 'banner'];

/**
 * A run of 45 cycles whose order each cycle the seed deals: a tap takes 800 ms after `web` and 1650 after the rest, as
 * what the scenario before leaves sets it, a read of `web` is 5 times as slow one time in six, and a link and three
 * checks go with each, as a soak's scenarios have several calls. Seven scenarios, as the soak's, leave a place two
 * calls a third after each. A read of `read` is 300 ms after `web` and 90 after the rest; `deal` orders a cycle's
 * scenarios in place of the seed.
 */
const run = (
  slower: (cycle: number, k: number, place: string) => number,
  seed = 11,
  deal?: (cycle: number, order: string[]) => string[],
) => {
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
    // a shuffle by the seed alone: a sort by a random order is each engine's own, and Node 22's dealt other orders
    let order = [...SCENES];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [order[i], order[j]] = [order[j] ?? '', order[i] ?? ''];
    }
    if (deal) order = deal(n, order);
    cycles.push({ n, ms: 1, order, failed: 0, rssMb: 200, heapMb: 80 });
    order.forEach((scenario, i) => {
      const before = i > 0 ? order[i - 1] : (cycles[n - 2]?.order.at(-1) ?? 'start');
      const tap = before === 'web' ? 800 : 1650;
      const read =
        scenario === 'web' && next() < 1 / 6
          ? 470
          : scenario === 'read' && before === 'web'
            ? 300
            : 90;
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
          ms: ms * slower(n, k++, `${scenario}: ${tool}`),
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
  b
    .filter((x) => (x.unit === 'ms' || x.what.endsWith(', stalls')) && x.passed === false)
    .map((x) => x.what);
/** The last third of the 42 cycles after the warm-up. */
const LATE = 31;

describe("the soak's judge", () => {
  it('holds a time set by the scenario before, and a slow read now and then, as no growth', () => {
    const b = budgets(run(() => 1));
    expect(b.find((x) => x.what === 'list: tap_screen, p50')?.passed).toBe(true);
    expect(b.find((x) => x.what === 'read_screen, stalls')?.passed).toBe(true);
    expect(over(b)).toEqual([]);
  });

  it('holds a read slower after one scenario as no stall, the shuffle dealing that one before it more late', () => {
    // as an emulator's soak on 2026-12-05 dealt it: `web` before `read` once in the first third, now and then in the
    // second, and in every cycle of the last
    const deal = (n: number, order: string[]) => {
      const rest = order.filter((s) => s !== 'web' && s !== 'read');
      return n === 8 || n === 20 || n === 26 || n > LATE
        ? ['web', 'read', ...rest]
        : ['read', 'web', ...rest];
    };
    expect(over(budgets(run(() => 1, 11, deal)))).toEqual([]);
    // and a read that does grow slower after it is a stall still
    const slower = (n: number, _: number, p: string) =>
      n > LATE && p === 'read: read_screen' ? 3 : 1;
    expect(over(budgets(run(slower, 11, deal)))).toContain('read_screen, stalls');
  });

  it('fails a run whose calls grow slower, one place of it, and its stalls in one place', () => {
    expect(over(budgets(run((n) => (n > LATE ? 1.5 : 1))))).toContain('list: tap_screen, p50');
    const one = (place: string, x: number) => (n: number, _: number, p: string) =>
      n > LATE && p === place ? x : 1;
    expect(over(budgets(run(one('list: tap_screen', 1.6))))).toEqual(['list: tap_screen, p50']);
    let left = 6;
    const stalls = (n: number, _: number, p: string) =>
      n > LATE && p === 'list: open_link' && left-- > 0 ? 5 : 1;
    // its tool's stalls fail, and nothing else's: every tool's and its place's p50 may too, as 6 of 14 is near half
    const stalled = over(budgets(run(stalls)));
    expect(stalled).toContain('open_link, stalls');
    expect(stalled.filter((w) => !/open_link|every tool/.test(w))).toEqual([]);
  });
});
