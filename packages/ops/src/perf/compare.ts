import { must, stateDir, type CpuProfile } from '@appdyno/core';
import {
  answerText,
  functionDiff,
  loadMeasurement,
  pinBaseline,
  writeDashboard,
  runKeys,
  latestRuns,
  loud,
  saveBaseline,
  addToBaseline,
  cannotJoin,
  loadBaseline,
  loadBudgets,
  isKind,
  KINDS,
  saveBudget,
  type BudgetRule,
  MIN_BASELINE_RUNS,
  MIN_SAMPLES,
  mostSamples,
  runsIn,
  type KeyReport,
  type PerfRecord,
  type RunKey,
  reportKey,
  exitCode,
  gateOutcome,
  outcomeLine,
  reasonsOf,
  isKeyName,
  toJson,
  toJUnit,
  toText,
} from '@appdyno/perf';
import { z } from 'zod';
import type { ServerContext } from '../context.js';
import type { FlowRunner } from '../flow/runner.js';
import { defined } from '../flow/shared.js';
import { CompareOut } from './schemas.js';
import { counted, DESTRUCTIVE, definePart, reply, ToolError } from '../tool.js';
import { measuredLast, pruneNow, rewriteDashboard } from './keep-run.js';
import { Scenario } from './shared.js';
import { gateLooks } from './why.js';

const MeasurementId = z.string().max(40).optional();

/**
 * A key's `last` newest runs added to its baseline (`replace`: in its place), but for a number a loud run measured: what
 * it says of that, its file, and whether it can call a regression now.
 */
export async function keepBaseline(
  ctx: ServerContext,
  k: RunKey,
  last: number,
  replace?: boolean,
): Promise<{ lines: string[]; file?: string; ready: boolean }> {
  const project = ctx.perfDir;
  const lines: string[] = [];
  const runs = await latestRuns(ctx.measurementsDir, k, last);
  let base = await loadBaseline(project, k);
  let anew = replace;
  let usable = 0;
  let repeated = 0;
  const taken: PerfRecord[] = [];
  // oldest first, as a baseline holds them
  for (const run of runs.toReversed()) {
    // a number of the device's own in the same run stands
    const clean = run.filter((r) => loud(r.noise).length === 0);
    const noisy = run.filter((r) => loud(r.noise).length > 0);
    const said = [...new Set(noisy.flatMap((r) => loud(r.noise)))].join(', ');
    if (clean.length === 0) {
      lines.push(`not added, ${said}: measure ${k.scenario} again`);
      continue;
    }
    const apart = anew ? undefined : cannotJoin(base, run);
    if (apart) {
      lines.push(`not added, ${apart}`);
      continue;
    }
    const before = runsIn(base);
    base = addToBaseline(k, base, clean, anew);
    if (!anew && runsIn(base) === before) repeated++;
    anew = false;
    usable++;
    taken.push(...clean);
    if (noisy.length) lines.push(`left out, ${said}: ${noisy.map((r) => r.kind).join(', ')}`);
  }
  const held = runsIn(base);
  const short = MIN_BASELINE_RUNS - held;
  const samples = mostSamples(base);
  // one that cannot call a regression must not look done, and a run may hold one sample
  const ready = usable > 0 && short <= 0 && samples >= MIN_SAMPLES;
  const count =
    short > 0
      ? `${held} of the ${MIN_BASELINE_RUNS} runs a comparison needs, ${short} missing: it cannot call a regression yet`
      : samples < MIN_SAMPLES
        ? `${held} runs, with ${samples} of the ${MIN_SAMPLES} samples a comparison needs: it cannot call a regression yet`
        : `${held} runs`;
  // each run a loud host kept out says so in the same words: once, with how many
  if (!base || usable === 0)
    return { lines: [...counted(lines), `baseline unchanged: ${count}`], ready };
  const file = await saveBaseline(project, base);
  // pinned once the baseline holds it, as a pin holds only while it does
  await pinBaseline(stateDir(), project, taken);
  const said = counted(lines);
  said.push(
    [
      `baseline: ${file}: ${count}`,
      ...(repeated ? [`${repeated} already in it, not added again`] : []),
      ...(runs.length < last
        ? [
            `only ${runs.length} of the ${last} runs asked for ${runs.length === 1 ? 'is' : 'are'} kept`,
          ]
        : []),
    ].join('; '),
  );
  return { lines: said, file, ready };
}

/**
 * `budget` with `max` or `min`: the rule kept in the project's budgets.json, which needs no run measured; a run's kinds
 * are where the kind's name is checked, as a misspelt one would hold nothing to it and never say so.
 */
async function keepBudget(
  project: string,
  action: string,
  rule: { [K in keyof BudgetRule]?: BudgetRule[K] | undefined },
) {
  const { kind, max, min } = rule;
  if (action !== 'budget' && (kind ?? max ?? min) !== undefined)
    throw new ToolError('kind, max and min set a budget: action budget', 'INVALID_ARGUMENT');
  if (max === undefined && min === undefined) {
    if (kind) throw new ToolError('kind sets a budget with max or min', 'INVALID_ARGUMENT');
    return undefined;
  }
  if (!kind)
    throw new ToolError('a budget needs kind: launch.ttid_ms, for one', 'INVALID_ARGUMENT');
  if (!isKind(kind)) {
    const head = kind.split('.')[0] ?? '';
    const near = Object.keys(KINDS).filter((k) => k.startsWith(`${head}.`));
    throw new ToolError(
      `no kind ${kind}`,
      'INVALID_ARGUMENT',
      `a kind is as a run keeps it: ${(near.length ? near : Object.keys(KINDS)).join(', ')}`,
    );
  }
  const file = await saveBudget(project, { ...defined(rule), kind });
  const scope = [rule.app, rule.scenario, rule.deviceClass].filter(Boolean).join(', ');
  const limit = [max !== undefined && `max ${max}`, min !== undefined && `min ${min}`]
    .filter(Boolean)
    .join(', ');
  return { kind, file, line: `budget ${kind} ${limit}${scope ? ` for ${scope}` : ''}, in ${file}` };
}

/** `prune`: traces and heap dumps brought down to the limit, and what went. */
async function pruneReply(
  ctx: ServerContext,
  limitGb: number | undefined,
  dryRun: boolean | undefined,
) {
  const r = await pruneNow(ctx, limitGb ?? ctx.traceLimitGb, dryRun);
  const gb = (bytes: number) => `${(bytes / 2 ** 30).toFixed(2)} GB`;
  const verb = dryRun ? 'would remove' : 'removed';
  return reply(
    [
      `traces and heap dumps: ${gb(r.beforeBytes)} of a limit of ${gb(r.limitBytes)}; ${verb} ${r.removed.length}, ${gb(r.beforeBytes - r.afterBytes)}; ${gb(r.afterBytes)} left`,
      ...(r.stopped ? [`nothing was removed: ${r.stopped}`] : []),
      ...(r.over && !r.stopped
        ? [
            'still over the limit: what is left is named by a baseline or a recent run, or is under a day old',
          ]
        : []),
      ...r.removed.map((x) => `${verb}: ${x.name} (${x.bytes} bytes)`),
      ...(r.removed.length && !dryRun ? [`log: ${r.log}`] : []),
    ].join('\n'),
    {
      failed: false,
      exitCode: 0,
      reports: [],
      prune: {
        limitBytes: r.limitBytes,
        beforeBytes: r.beforeBytes,
        afterBytes: r.afterBytes,
        removed: r.removed.length,
        over: r.over,
        ...(r.stopped && { stopped: r.stopped }),
      },
    },
  );
}

/**
 * The keys a comparison judges: in text, named by no scenario (`free`), one after a measure here is of what it measured,
 * and a last line names the rest of that app's kept; else, as a gate's JSON and JUnit, every key asked for.
 */
function measuredKeys(
  ctx: ServerContext,
  all: RunKey[],
  action: string,
  free: boolean,
  format: string,
) {
  const latest = measuredLast.get(ctx);
  const asked =
    (action === 'compare' || action === 'why') && free && format === 'text' && latest
      ? all.filter((k) => k.app === latest.app && k.scenario === latest.scenario)
      : [];
  const keys = asked.length > 0 ? asked : all;
  const rest = [
    ...new Set(
      all.filter((k) => !keys.includes(k) && k.app === latest?.app).map((k) => k.scenario),
    ),
  ];
  const besides =
    rest.length > 0
      ? [`the scenario measured last; others kept, which scenario names: ${rest.join(', ')}`]
      : [];
  return { keys, besides };
}

/** Nothing is kept of what was asked for: under another class of device, where `classes` has some, or none at all. */
const noRuns = (asked: string | undefined, classes: string[]) =>
  classes.length > 0
    ? new ToolError(
        `no runs of device class ${String(asked)}: they are under ${[...new Set(classes)].join(', ')}`,
        'NOT_FOUND',
        'give one of those as deviceClass, or leave deviceClass out',
      )
    : new ToolError(
        'no measured runs: measure_performance keeps them, by its scenario',
        'NOT_FOUND',
        "run measure_performance with metric launch and the app's id, then call this again",
      );

/** A budget kept where no run is yet, which the next one is held to. */
const heldToNothing = (set: { line: string; file: string }) =>
  reply(`${set.line}\nno run is kept yet to hold to it: it holds from the next one`, {
    failed: false,
    exitCode: 0,
    reports: [],
    file: set.file,
  });

export function perfCompareOp(ctx: ServerContext, runner: FlowRunner) {
  return definePart({
    name: 'perf_compare',
    input: z
      .object({
        action: z
          .enum([
            'compare',
            'why',
            'reference',
            'budget',
            'baseline',
            'dashboard',
            'functions',
            'prune',
          ])
          .default('compare'),
        limitGb: z.number().min(0).max(10_000).optional(),
        dryRun: z.boolean().optional(),
        from: MeasurementId,
        to: MeasurementId,
        app: z.string().max(200).optional(),
        scenario: Scenario,
        deviceClass: z.string().max(200).optional(),
        last: z.number().int().min(1).max(20).default(1),
        replace: z.boolean().optional(),
        kind: z.string().max(200).optional(),
        max: z.number().optional(),
        min: z.number().optional(),
        format: z.enum(['text', 'json', 'junit']).default('text'),
        dsym: z.string().max(1_000).optional(),
      })
      .strict(),
    output: CompareOut,
    // the worst of its actions: `why` and `reference` replay a flow and restart the app
    annotations: DESTRUCTIVE,
    run: async ({
      action,
      limitGb,
      dryRun,
      from,
      to,
      app,
      scenario,
      deviceClass,
      last,
      replace,
      kind,
      max,
      min,
      format,
      dsym,
    }) => {
      // each names a folder of the store: a path in one would list or write another's
      const path = Object.entries({ app, scenario, deviceClass }).find(
        ([, v]) => v !== undefined && !isKeyName(v),
      );
      if (path)
        throw new ToolError(
          `${path[0]} is a name, not a path: ${String(path[1])}`,
          'INVALID_ARGUMENT',
        );
      const looks = gateLooks(ctx, runner, dsym);
      const dir = ctx.measurementsDir;
      const project = ctx.perfDir;
      if (action === 'prune') return pruneReply(ctx, limitGb, dryRun);
      if (action === 'functions') {
        const profile = async (id: string | undefined) => {
          const held = id ? await loadMeasurement(dir, id) : undefined;
          if (held?.kind !== 'cpu-profile')
            throw new ToolError(
              `give from and to: the ids measure_performance cpu answered${id ? `; ${id} is no profile kept here` : ''}`,
              'NOT_FOUND',
            );
          return held.value as CpuProfile;
        };
        const functions = functionDiff(await profile(from), await profile(to));
        return reply(
          [
            `functions, ms of CPU in each second, ${String(from)} to ${String(to)}:`,
            ...(functions.length
              ? functions
                  .slice(0, 15)
                  .map(
                    (f) =>
                      `${f.changeMs > 0 ? '+' : ''}${f.changeMs} ${f.symbol} (${f.beforeMs} to ${f.afterMs})`,
                  )
              : ['no function moved past the floor of 20 ms a second and a quarter of itself']),
          ].join('\n'),
          { failed: false, exitCode: 0, reports: [], functions: functions.slice(0, 50) },
        );
      }
      if (action === 'dashboard') {
        const file = await writeDashboard(dir, project, app ? { app } : {});
        return reply(`dashboard: ${file}`, { failed: false, exitCode: 0, reports: [], file });
      }
      const set = await keepBudget(project, action, { kind, max, min, app, scenario, deviceClass });
      const all = await runKeys(dir, {
        ...(app && { app }),
        ...(scenario && { scenario }),
        ...(deviceClass && { deviceClass }),
      });
      const { keys, besides } = measuredKeys(ctx, all, action, !scenario && !deviceClass, format);
      if (keys.length === 0 && set) return heldToNothing(set);
      if (keys.length === 0) {
        const others = deviceClass
          ? await runKeys(dir, { ...(app && { app }), ...(scenario && { scenario }) })
          : [];
        throw noRuns(
          deviceClass,
          others.map((k) => k.deviceClass),
        );
      }
      if (action === 'reference') {
        const taken: Awaited<ReturnType<typeof looks.reference>>[] = [];
        for (const k of keys) taken.push(await looks.reference(k));
        const ok = taken.every((t) => t.ok);
        return reply(taken.map((t) => t.line).join('\n'), {
          failed: !ok,
          exitCode: ok ? 0 : 1,
          reports: [],
          references: taken.flatMap((t) => t.file ?? []),
        });
      }
      if (action === 'baseline') {
        const lines: string[] = [];
        const files: string[] = [];
        let left = 0;
        for (const k of keys) {
          const added = await keepBaseline(ctx, k, last, replace);
          lines.push(...added.lines);
          if (added.file) files.push(added.file);
          if (!added.ready) left++;
        }
        await rewriteDashboard(ctx);
        return reply(lines.join('\n'), {
          failed: left > 0,
          exitCode: left > 0 ? 1 : 0,
          reports: [],
          baselines: files,
        });
      }
      const rules = await loadBudgets(project);
      const kinds = new Set<string>();
      const judged: KeyReport[] = await Promise.all(
        keys.map(async (k) => {
          const r = reportKey(
            k,
            await latestRuns(dir, k, last),
            await loadBaseline(project, k),
            rules,
          );
          for (const c of r.comparisons) kinds.add(c.kind);
          return r;
        }),
      );
      // budgets alone: with no rule for any of what was measured, nothing was checked, and that is no pass
      const unheld = judged.every((r) => r.budgets.length === 0) && { unheld: true as const };
      const reports =
        action === 'budget' ? judged.map((r) => ({ ...r, comparisons: [], ...unheld })) : judged;
      const code = exitCode(reports);
      const said = {
        failed: code !== 0,
        outcome: gateOutcome(reports),
        reasons: reasonsOf(reports),
      };
      if (action === 'why') {
        const answers: Awaited<ReturnType<typeof looks.why>>[] = [];
        for (const [i, report] of reports.entries()) {
          const key = must(keys[i], "the report's key");
          const [run = []] = await latestRuns(dir, key);
          answers.push(await looks.why(key, report, run));
        }
        await rewriteDashboard(ctx);
        const words =
          format === 'json'
            ? JSON.stringify({ ...said, answers }, null, 2)
            : format === 'junit'
              ? toJUnit(reports)
              : [outcomeLine(reports), ...answers.map(answerText), ...besides].join('\n\n');
        return reply(words, { ...said, exitCode: code, reports, answers });
      }
      const out =
        format === 'json'
          ? toJson(reports)
          : format === 'junit'
            ? toJUnit(reports)
            : toText(reports);
      if (!set) return reply([out, ...besides].join('\n'), { ...said, exitCode: code, reports });
      const held = kinds.has(set.kind)
        ? []
        : [`no run kept here has ${set.kind}: they have ${[...kinds].join(', ')}`];
      return reply([set.line, ...held, out].join('\n'), {
        ...said,
        exitCode: code,
        reports,
        file: set.file,
      });
    },
  });
}
