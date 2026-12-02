import { z } from 'zod';
import type { Pieces } from '../catalog.js';
import { mergeOp } from '../merge.js';
import { Scenario, SCROLLER_SWIPES } from '../perf/shared.js';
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
      "Measure performance by metric. launch: startup time (mode) over repeats; trace: why. scroll: jank and frozen frames of a list (x,y or selector; swipes, 5). heap: memory leaks, the heap to a file. frames: why frames were slow, hitches, hangs (what). cpu: top functions over seconds. snapshot: CPU, memory, frames, load and heat now (also). Returns numbers, findings, a trace's path; each run is kept for compare_performance, and with scenario (snapshot, launch, scroll) judged now.",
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
        direction: z.enum(['up', 'down']).optional().describe('frames, cpu: scroll meanwhile'),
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
      "Gate measure_performance's runs on baseline, budgets in .appdyno/perf/: a performance regression gate. compare fails the last runs on a significant change. baseline adds them, 3 needed; budget sets a kind's max, min. why replays a regression's flow for its cause, reference keeps the good build's side, restarting the app. functions diffs two cpu runs (from, to). query: read-only sql (a .trace: table) on a kept trace file, bounded. dashboard: a page. prune deletes traces past limitGb. Returns the verdict.",
    input: z
      .object({
        ...gate.input.shape,
        action: z.enum([...gate.input.shape.action.unwrap().options, 'query']).default('compare'),
        ...query.input.shape,
        trace: query.input.shape.trace.optional(),
        replace: gate.input.shape.replace.describe('baseline: start it anew'),
        dryRun: gate.input.shape.dryRun.describe('prune: list, delete nothing'),
        kind: gate.input.shape.kind.describe('budget: as launch.ttid_ms'),
      })
      .strict(),
    // the worst of its actions: `why` and `reference` replay a flow, as far as its steps reach, and restart the app
    annotations: beyond(DESTRUCTIVE),
    parts: [gate, query],
    pick: ({ action, ...a }) => (action === 'query' ? [query, a] : [gate, { ...a, action }]),
  });
