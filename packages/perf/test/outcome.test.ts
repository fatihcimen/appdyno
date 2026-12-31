import { inCall } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import {
  EXIT,
  exitAs,
  exitCode,
  gateOutcome,
  isInconclusiveAs,
  OUTCOME_OF,
  outcomeLine,
  outcomeOf,
  reasonsOf,
  STATUSES,
  statusOf,
  toJson,
  toJUnit,
  toText,
  type Comparison,
  type KeyReport,
} from '../src/index.js';

const VERDICTS: Comparison['verdict'][] = [
  'ok',
  'regression',
  'improvement',
  'few-samples',
  'noisy',
  'refused',
  'new',
];

const report = (verdicts: Comparison['verdict'][], more: Partial<KeyReport> = {}): KeyReport => ({
  app: 'a',
  scenario: 's',
  deviceClass: 'ios-virtual-iPhone18_3-26',
  run: 'r',
  at: 't',
  baselined: true,
  noise: [],
  budgets: [],
  comparisons: verdicts.map((verdict, i) => ({
    kind: `k${i}`,
    unit: 'ms',
    verdict,
    current: 600,
    baseline: 500,
    shift: 100,
    percent: 20,
    n: { current: 5, baseline: 15 },
    ...(verdict === 'noisy' && { note: 'measured with high-host-load: measure again' }),
  })),
  ...more,
});

describe('three outcomes over the verdicts', () => {
  it('puts every verdict and every status in one outcome, and none in two', () => {
    const of = Object.fromEntries(VERDICTS.map((v) => [v, outcomeOf(report([v]))]));
    expect(of).toEqual({
      ok: 'pass',
      improvement: 'pass',
      new: 'pass',
      regression: 'regression',
      'few-samples': 'inconclusive',
      noisy: 'inconclusive',
      refused: 'inconclusive',
    });
    expect(Object.keys(OUTCOME_OF).toSorted()).toEqual(STATUSES.toSorted());
    expect(
      statusOf(report(['ok'], { budgets: [{ kind: 'k0', value: 9, ok: false, limit: 'max 1' }] })),
    ).toBe('over-budget');
    expect(
      outcomeOf(report([], { budgets: [{ kind: 'k', value: 9, ok: false, limit: 'max 1' }] })),
    ).toBe('regression');
    expect(outcomeOf(report(['new'], { baselined: false }))).toBe('inconclusive');
  });

  it('keeps the exit codes of a pass and a regression, and gives what it could not decide 3', () => {
    for (const v of VERDICTS)
      expect(exitCode([report([v])]), v).toBe(
        { ok: 0, improvement: 0, new: 0, regression: 1, noisy: 3, 'few-samples': 3, refused: 3 }[v],
      );
    expect(
      exitCode([report([], { budgets: [{ kind: 'k', value: 9, ok: false, limit: 'max 1' }] })]),
    ).toBe(1);
    expect(exitCode([])).toBe(0);
    expect(EXIT).toEqual({ pass: 0, regression: 1, inconclusive: 3 });
  });

  it('lets a regression anywhere win over what it could not decide elsewhere, in a key or across keys', () => {
    expect(gateOutcome([report(['noisy', 'regression', 'refused'])])).toBe('regression');
    expect(exitCode([report(['noisy']), report(['ok']), report(['regression'])])).toBe(1);
    expect(exitCode([report(['ok']), report(['few-samples'])])).toBe(3);
    expect(exitCode([report(['ok']), report(['new'], { baselined: false })])).toBe(3);
  });

  it('maps only 3, and only as a pipeline asks', () => {
    expect([0, 1, 2, 3].map((c) => exitAs(c))).toEqual([0, 1, 2, 3]);
    expect([0, 1, 2, 3].map((c) => exitAs(c, 'fail'))).toEqual([0, 1, 2, 1]);
    expect([0, 1, 2, 3].map((c) => exitAs(c, 'pass'))).toEqual([0, 1, 2, 0]);
    expect(['fail', 'pass', 'maybe', 'toString'].map(isInconclusiveAs)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it('says it on its first line, with the most severe reason, and keeps every reason in its data', () => {
    expect(outcomeLine([report(['ok', 'new'])])).toBe('PASS');
    const mixed = [report(['few-samples', 'noisy']), report(['regression'], { scenario: 't' })];
    expect(reasonsOf(mixed)).toEqual([
      'regression k0 in a t: +100 ms (20%)',
      'noisy k1 in a s: measured with high-host-load: measure again',
      'few-samples k0 in a s: +100 ms (20%)',
    ]);
    expect(outcomeLine(mixed)).toBe(
      'REGRESSION: regression k0 in a t: +100 ms (20%); 2 more below',
    );
    expect(toText([report(['noisy'])]).split('\n')[0]).toBe(
      'INCONCLUSIVE: noisy k0 in a s: measured with high-host-load: measure again',
    );
    expect(outcomeLine([report(['new'], { baselined: false })])).toBe(
      'INCONCLUSIVE: a s: no baseline and no budget, so nothing judged it: keep one with appdyno perf baseline',
    );
    expect(JSON.parse(toJson([report(['noisy'])]))).toMatchObject({
      failed: true,
      outcome: 'inconclusive',
      reasons: ['noisy k0 in a s: measured with high-host-load: measure again'],
    });
  });

  it('says to an agent by which call a baseline or a budget is kept, and to nobody else', async () => {
    const first = (r: KeyReport) =>
      inCall({ callsTools: true }, () => Promise.resolve(outcomeLine([r])));
    expect(await first(report(['new'], { baselined: false }))).toBe(
      'INCONCLUSIVE: a s: no baseline and no budget, so nothing judged it: keep one with compare_performance baseline',
    );
    const unheld = report(['new'], { baselined: false, unheld: true });
    expect(await first(unheld)).toBe(
      'INCONCLUSIVE: a s: no rule in budgets.json holds for its numbers, so nothing was checked: set one with compare_performance budget with kind: <kind>, max: <limit>',
    );
    expect(outcomeLine([unheld])).toMatch(
      /set one with appdyno perf budget --kind <kind> --max <limit>$/,
    );
  });

  it('counts only a regression and a broken budget as a JUnit failure, and skips what it could not decide', () => {
    const xml = toJUnit([
      report(['regression', 'noisy', 'ok'], {
        budgets: [{ kind: 'k2', value: 9, ok: false, limit: 'max 1' }],
      }),
      report(['new'], { baselined: false, scenario: 't' }),
    ]);
    expect(xml).toContain('tests="4" failures="2"');
    expect(xml).toContain('<failure message="regression');
    expect(xml).toContain('<skipped message="inconclusive: noisy ');
    expect(xml).toContain('name="baseline"><skipped message="inconclusive: no baseline');
    expect(xml).toContain('tests="2" failures="0"');
  });
});
