import { z } from 'zod';
import type { Pieces } from '../catalog.js';
import { mergeOp } from '../merge.js';
import { Scenario, SCROLLER_SWIPES } from '../perf/shared.js';
import { AIM } from '../step-schemas.js';
import { beyond, DESTRUCTIVE, refuseGiven } from '../tool.js';

export const measurePerformance = (
  p: Pick<
    Pieces,
    'perf_snapshot' | 'perf_launch' | 'perf_scroll' | 'perf_trace' | 'perf_profile' | 'perf_heap'
  >,
) => {
  const by = {
    snapshot: p.perf_snapshot,
    launch: p.perf_launch,
    scroll: p.perf_scroll,
    frames: p.perf_trace,
    cpu: p.perf_profile,
    heap: p.perf_heap,
  };
  return mergeOp({
    name: 'measure_performance',
    title: 'Measure performance',
    description:
      "Measure an app's performance by metric: startup time, jank and slow frames, CPU, or memory leaks. Use it to find what is slow, or to keep runs that compare_performance judges; a whole journey is timed by run_flow, iterations. Open the screen to measure first. launch starts the app anew, so it ends on its first screen; scroll swipes its list; the others record it as it is, or scrolling with direction. Returns numbers, findings and a trace's path; under a scenario it also judges the run.",
    words: {
      metric:
        'scroll: jank of a list; frames: why they were slow, hangs (what); cpu: top functions; heap: leaks, or a dump; snapshot: CPU, memory, frames now (also)',
      cpuWindowMs: 'snapshot: ms to read CPU, 500 to 10000',
      batteryWindowMs: 'snapshot, also battery: ms, 1000 to 600000',
      remeasure: 'with scenario: up to 3 more runs while undecided',
      mode: 'launch: cold ends the app; warm keeps its process',
      repeats: 'launch: starts, 1 to 10, default 5; scroll: rounds',
      compile: 'launch, Android: compile the app so first',
      trace: 'launch: one more start, for where its time went',
      direction: 'scroll: default up; frames, cpu: scroll this way meanwhile',
      swipes: 'scroll: in a round, 1 to 10, default 5',
      x: 'scroll: a point on the list, with y',
      y: AIM.y,
      selector: 'scroll: the list by text, id or role',
      seconds: 'to record: frames default 5, cpu 3, heap profile 5',
      what: "frames: their timing; hangs: an iPhone's; xct_: Apple's own tests",
      profile: 'heap, Android: top allocations in place of a dump',
    },
    input: z
      .object({
        metric: z.enum(['snapshot', 'launch', 'scroll', 'frames', 'cpu', 'heap']),
        ...by.snapshot.input.shape,
        ...by.launch.input.shape,
        ...by.scroll.input.shape,
        ...by.frames.input.omit({ scroll: true }).shape,
        ...by.heap.input.shape,
        // what several metrics take, each with a limit and a default of its own, is each one's to hold
        repeats: z.number().int().optional(),
        seconds: z.number().optional(),
        direction: z.enum(['up', 'down']).optional(),
        swipes: z.number().int().optional(),
        // the tool a measure is kept by says what that is; the others take the name it was kept under
        scenario: Scenario.describe('the name a measure is kept under'),
      })
      .strict(),
    // the worst of its metrics: a launch stops the app and starts it
    annotations: DESTRUCTIVE,
    parts: [by.snapshot, by.launch, by.scroll, by.frames, by.cpu, by.heap],
    pick: ({ metric, direction, ...a }) => {
      if (metric !== 'frames' && metric !== 'cpu') return [by[metric], { ...a, direction }];
      const { swipes, ...rest } = a;
      refuseGiven(
        { swipes },
        `metric ${metric}`,
        `swipes is scroll's: ${metric} with direction scrolls ${SCROLLER_SWIPES} swipes while it records`,
      );
      return [by[metric], { ...rest, scroll: direction }, { scroll: 'direction' }];
    },
  });
};

export const comparePerformance = ({
  perf_compare: gate,
  perf_query: query,
}: Pick<Pieces, 'perf_compare' | 'perf_query'>) =>
  mergeOp({
    name: 'compare_performance',
    title: 'Performance baseline and gate',
    description:
      "Performance regression gate: judge the runs measure_performance kept, against a baseline and budgets in .appdyno/perf/. Use it after a change, to learn if the app got slower: keep the good build's runs by baseline, measure the new build under the same scenario, then compare. compare only reads; why and reference replay a flow and restart the app; prune deletes old traces for good. Returns PASS, REGRESSION or INCONCLUSIVE (measure again) with the numbers, or what the action made.",
    words: {
      action:
        "baseline: add the last runs, 3 needed; budget: set kind's max, min, or check them alone; why: a regression's cause; reference: the good build, for why; functions: diff two cpu runs; query: a trace; dashboard: a page",
      limitGb: 'prune: GB of traces to keep',
      from: "functions: the earlier cpu run's id",
      to: "functions: the later one's id",
      app: "one app's runs; default: what was measured last",
      deviceClass: 'runs of one kind of device',
      last: 'compare, baseline: newest runs, 1 to 20',
      max: "budget: the most, in kind's unit",
      min: "budget: the least, in kind's unit",
      format: 'json, junit: for CI',
      dsym: 'why, iOS: a .dSYM, to name functions',
      trace: 'query: the file a measure named',
      sql: 'query: one SELECT, of a .pftrace',
      table: 'query: a table of a .trace; none lists them',
      limit: 'query: rows, 1 to 500',
    },
    input: z
      .object({
        ...gate.input.shape,
        action: z.enum([...gate.input.shape.action.unwrap().options, 'query']).default('compare'),
        ...query.input.shape,
        trace: query.input.shape.trace.optional(),
        replace: gate.input.shape.replace.describe('baseline: start it anew'),
        dryRun: gate.input.shape.dryRun.describe('prune: list, delete nothing'),
        kind: gate.input.shape.kind.describe(
          'budget: launch.ttid_ms (iOS launch.until_ms), frames.p95_ms…; a wrong one lists them',
        ),
      })
      .strict(),
    // the worst of its actions: `why` and `reference` replay a flow, as far as its steps reach, and restart the app
    annotations: beyond(DESTRUCTIVE),
    parts: [gate, query],
    pick: ({ action, ...a }) => (action === 'query' ? [query, a] : [gate, { ...a, action }]),
  });
