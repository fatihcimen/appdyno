import { must } from '@appdyno/core';
import {
  budgetsLacking,
  checkBudgets,
  compareMetric,
  unmeasured,
  type Baseline,
  type BudgetResult,
  type BudgetRule,
  type Comparison,
} from './compare.js';
import type { Noise, PerfRecord } from './record.js';
import { budgetHeldToRelease, heldToRelease } from './release.js';
import { median } from './stats.js';
import { bySteps, stepsOf } from './steps-check.js';
import type { RunKey } from './store.js';
import { xmlText } from '@appdyno/core';
import {
  EXIT,
  gateOutcome,
  judged,
  outcomeLine,
  reasonsOf,
  unjudged,
  whyUnjudged,
  verdictOutcome,
} from './outcome.js';

/** What one key's newest run says against its baseline and the budgets. */
export type KeyReport = RunKey & {
  run: string;
  at: string;
  /** Whether the key has a baseline at all: a number new to one that has is a step put in, and passes. */
  baselined: boolean;
  noise: Noise[];
  comparisons: Comparison[];
  budgets: BudgetResult[];
  /** A check of budgets alone in which no rule held for any number of any key: nothing was checked. */
  unheld?: true;
  /** Why the steps kept by their place are not judged: they moved since the baseline. */
  stepsChanged?: string;
};

/**
 * The newest `runs` (newest first) of a key against its baseline; runs of a metric are pooled. `minSamples`: a release's
 * gate, whose pass has that many samples on each side and no load on either.
 */
export function reportKey(
  key: RunKey,
  runs: PerfRecord[][],
  baseline: Baseline | undefined,
  rules: BudgetRule[],
  minSamples?: number,
): KeyReport {
  const newest = runs[0] ?? [];
  // a run of other steps, or of a wrapped command where the newest is not, measured something else: it is no sample
  const shape = (run: PerfRecord[]) =>
    JSON.stringify([run.some((r) => r.wrapped), stepsOf(run)?.map((s) => [s.key, s.action])]);
  const byKind = new Map<string, PerfRecord[]>();
  for (const r of runs.filter((run) => shape(run) === shape(newest)).flat())
    byKind.set(r.kind, [...(byKind.get(r.kind) ?? []), r]);
  const pooled = [...byKind.values()].map((rs) => ({
    ...must(rs[0], 'a record'),
    samples: rs.flatMap((r) => r.samples),
    value: median(rs.flatMap((r) => r.samples)),
    noise: [...new Set(rs.flatMap((r) => r.noise))],
    builds: [...new Set(rs.map((r) => `${r.build}${r.compile ? `, compile ${r.compile}` : ''}`))],
    // what any run of a pool is, the pool is: the newest alone would wash a mark off
    ...(rs.some((r) => r.modelled) && { modelled: true }),
    ...(rs.some((r) => r.throughHost) && { throughHost: true }),
    ...(rs.some((r) => r.wrapped) && { wrapped: true as const }),
  }));
  const kinds = pooled.map((r) => r.kind);
  const { comparisons, changed } = bySteps(
    [
      ...pooled.map((r) => {
        const base = baseline?.metrics[r.kind];
        const c = compareMetric(r.kind, r, base, r.unit, r.better);
        return minSamples === undefined ? c : heldToRelease(c, r.noise, base, minSamples);
      }),
      ...unmeasured(
        baseline,
        kinds,
        // a release's pass has samples on both sides of every number the baseline holds, be it of one run
        minSamples === undefined ? undefined : 1,
      ),
    ],
    baseline,
    stepsOf(newest),
  );
  return {
    ...key,
    run: newest[0]?.run ?? '',
    at: newest[0]?.at ?? '',
    baselined: baseline !== undefined,
    noise: [...new Set(pooled.flatMap((r) => r.noise))],
    comparisons,
    budgets: [
      ...pooled.flatMap((r) =>
        checkBudgets([r], rules).map((b) =>
          minSamples === undefined ? b : budgetHeldToRelease(b, r, minSamples),
        ),
      ),
      ...(minSamples === undefined ? [] : budgetsLacking(key, kinds, rules)),
    ],
    ...(changed && { stepsChanged: changed }),
  };
}

/** 1 on a regression or a broken budget, 3 on a change the gate could not decide, else 0. */
export const exitCode = (reports: KeyReport[]) => EXIT[gateOutcome(reports)];

const shown = (x: number | undefined) =>
  x === undefined || Number.isNaN(x) ? '?' : String(Math.round(x * 100) / 100);

/** What makes a number something other than the device's own reading, said beside it wherever it goes. */
const marksOf = (c: Comparison) =>
  `${c.modelled ? ' (modelled)' : ''}${c.throughHost ? ' (timed through the host)' : ''}`;

/** One number against its baseline: what every surface says of it. */
export const comparisonLine = (c: Comparison) => {
  const change =
    c.shift === undefined
      ? ''
      : ` ${c.shift >= 0 ? '+' : ''}${shown(c.shift)} ${c.unit}${c.percent !== undefined ? ` (${c.percent}%)` : ''}, floor ${shown(c.floor)}${c.p !== undefined ? `, p ${c.p}` : ''}`;
  const against = c.baseline === undefined ? ', no baseline' : ` against ${shown(c.baseline)}`;
  return `${c.kind}: ${shown(c.current)} ${c.unit}${against}${change} [n ${c.n.current}/${c.n.baseline}]${marksOf(c)}${c.note ? `: ${c.note}` : ''}`;
};

/** A number against a limit of the project's, and what a release's gate left open of it. */
const budgetLine = (b: BudgetResult) =>
  `${b.kind}: ${shown(b.value)} (${b.limit})${b.open ? `, ${b.open.why}` : ''}`;

const line = (c: Comparison) => `${c.verdict.padEnd(11)} ${comparisonLine(c)}`;

export function toText(reports: KeyReport[]): string {
  if (reports.length === 0) return 'no measured runs to compare';
  const all = reports.flatMap((r) => r.comparisons);
  const cannot = (verdict: Comparison['verdict'], why: string) => {
    const n = reports.flatMap(judged).filter((c) => c.verdict === verdict).length;
    return n ? [`the gate could not judge ${n} of these: ${why}`] : [];
  };
  const unlike = [...new Set(all.filter((c) => c.verdict === 'refused').map((c) => c.note))];
  const lines = reports.flatMap((r) => [
    `${r.app} ${r.scenario} on ${r.deviceClass} (run ${r.run}, ${r.at})${r.noise.length ? `; noise: ${r.noise.join(', ')}` : ''}`,
    ...r.comparisons.map((c) => `  ${line(c)}`),
    ...r.budgets.map(
      (b) =>
        `  ${b.open ? `${b.open.status} budget` : b.ok ? 'ok         ' : 'over budget'} ${budgetLine(b)}`,
    ),
    ...(r.stepsChanged ? [`  steps-changed ${r.stepsChanged}`] : []),
  ]);
  const first = outcomeLine(reports);
  return [
    first,
    ...lines,
    ...cannot('few-samples', 'this is no pass, measure more'),
    ...cannot(
      'noisy',
      "measured under load or noise, this is no pass: measure again, or take a baseline of runs that agree where the baseline's runs disagree",
    ),
    ...cannot('refused', `the two sides are not comparable, ${unlike.join('; ')}: this is no pass`),
    ...reports
      .filter(unjudged)
      .map((r) => `${r.app} ${r.scenario}: ${whyUnjudged(r)}`)
      // the first line says it of one of them already
      .filter((why) => !first.includes(why))
      .map((why) => `the gate could not judge ${why}, this is no pass`),
  ].join('\n');
}

const VERDICT_OF = { PASS: 'clear', REGRESSION: 'regression', INCONCLUSIVE: 'unjudged' } as const;

/**
 * What the gate came to by its text's first line, which `perf compare` and `perf why` both open with, for a window that
 * shows that text. None where there is no such line: a command that failed before it judged anything.
 */
export const gateVerdict = (text: string) => {
  const word = /^(PASS|REGRESSION|INCONCLUSIVE)\b/m.exec(text)?.[1] as
    keyof typeof VERDICT_OF | undefined;
  return word && VERDICT_OF[word];
};

export const toJson = (reports: KeyReport[]) =>
  JSON.stringify(
    {
      failed: exitCode(reports) !== 0,
      outcome: gateOutcome(reports),
      reasons: reasonsOf(reports),
      reports,
    },
    null,
    2,
  );

export function toJUnit(reports: KeyReport[]): string {
  const suites = reports.map((r) => {
    const name = xmlText(`${r.app} ${r.scenario} ${r.deviceClass}`);
    const heard = judged(r);
    const cases = [
      ...r.comparisons.map((c) => {
        const outcome = heard.includes(c) ? verdictOutcome(c.verdict) : undefined;
        const body =
          outcome === 'regression'
            ? `<failure message="${xmlText(line(c))}"/>`
            : outcome === 'inconclusive'
              ? `<skipped message="${xmlText(`inconclusive: ${line(c)}`)}"/>`
              : c.verdict === 'ok' || c.verdict === 'improvement'
                ? ''
                : `<skipped message="${xmlText(line(c))}"/>`;
        return `<testcase classname="${name}" name="${xmlText(c.kind)}">${body}</testcase>`;
      }),
      ...r.budgets.map(
        (b) =>
          `<testcase classname="${name}" name="budget ${xmlText(b.kind)}">${b.open ? `<skipped message="${xmlText(`inconclusive: ${shown(b.value)} (${b.limit}), ${b.open.why}`)}"/>` : b.ok ? '' : `<failure message="${xmlText(`${shown(b.value)} over ${b.limit}`)}"/>`}</testcase>`,
      ),
      ...(unjudged(r)
        ? [
            `<testcase classname="${name}" name="baseline"><skipped message="${xmlText(`inconclusive: ${whyUnjudged(r)}`)}"/></testcase>`,
          ]
        : []),
      ...(r.stepsChanged
        ? [
            `<testcase classname="${name}" name="steps"><skipped message="${xmlText(`inconclusive: ${r.stepsChanged}`)}"/></testcase>`,
          ]
        : []),
    ];
    const failures =
      heard.filter((c) => c.verdict === 'regression').length +
      r.budgets.filter((b) => !b.ok).length;
    return `<testsuite name="${name}" tests="${cases.length}" failures="${failures}">${cases.join('')}</testsuite>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites>${suites.join('')}</testsuites>\n`;
}
