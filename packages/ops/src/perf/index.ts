import { deviceClass, latestRuns } from '@appdyno/perf';
import type { ServerContext } from '../context.js';
import type { FlowRunner } from '../flow/runner.js';
import { checkApp } from '../policy.js';
import { text, type Part, type ToolResult } from '../tool.js';
import { gateLine, judgedAgain } from './again.js';
import { windowPaused } from '../mirror-state.js';
import { deviceInfo, measuredAlone } from './keep-run.js';
import { perfSnapshotOp } from './snapshot.js';
import { perfScrollOp } from './scroll.js';
import { perfLaunchOp } from './launch.js';
import { perfProfileOp } from './profile.js';
import { perfHeapOp } from './heap.js';
import { perfTraceOp } from './trace.js';
import { perfCompareOp } from './compare.js';
import { perfQueryOp } from './query.js';

/**
 * A part whose call keeps a run, under the scenario it names or as a baseline, measures with this Mac to itself. Its
 * device is opened first: a lease that waits in line while holding the host would hold up the runs that hold devices,
 * and a window another process streams it in stops its stream for each go, as it does for a measure of its own.
 * A run kept under a scenario is judged as `compare_performance` would judge it, and measured again where more samples
 * would decide what the gate could not, as `remeasure` bounds it; the answer is the last go's, with the gate's word.
 */
const alone = <P extends Pick<Part, 'handler'>>(ctx: ServerContext, p: P): P => ({
  ...p,
  handler: async (a) => {
    if (a.scenario === undefined && a.baseline !== true) return p.handler(a);
    const s = await ctx.session();
    const once = () => windowPaused(s.device.serial, () => p.handler(a));
    const began = Date.now();
    const first = await measuredAlone(ctx, once);
    if (a.baseline === true || typeof a.scenario !== 'string') return first;
    const key = {
      app: checkApp(ctx.policy, typeof a.app === 'string' ? a.app : (s.meantApp ?? '')),
      scenario: a.scenario,
      deviceClass: deviceClass(deviceInfo(s)),
    };
    // a part that kept nothing under that key has nothing for the gate: an older run's pass would read as its own
    const [[kept] = []] = await latestRuns(ctx.measurementsDir, key, 1);
    if (!kept || Date.parse(kept.at) < began) return first;
    // a go refused is the end of it: what the first kept is still the answer
    const go = (): Promise<ToolResult | Error> => once().catch((e: unknown) => e as Error);
    const { last, failed, gate } = await judgedAgain<ToolResult | Error>(ctx, s, key, {
      first,
      go,
      passed: (r) => !(r instanceof Error),
      times: typeof a.remeasure === 'number' ? a.remeasure : undefined,
    });
    const shown = last as ToolResult;
    const said = {
      ...gate,
      ...(failed instanceof Error && {
        remeasured: `measured again: that go was refused: ${failed.message}`,
      }),
    };
    return {
      blocks: [
        ...shown.blocks,
        ...text(
          [
            `kept as ${key.scenario}; the gate: ${gateLine(said)}`,
            ...(said.remeasured ? [said.remeasured] : []),
          ].join('\n'),
        ),
      ],
      data: { ...shown.data, gate: said },
    };
  },
});

export function perfOps(ctx: ServerContext, runner: FlowRunner) {
  return [
    alone(ctx, perfSnapshotOp(ctx)),
    alone(ctx, perfScrollOp(ctx)),
    alone(ctx, perfLaunchOp(ctx)),
    perfProfileOp(ctx),
    perfHeapOp(ctx),
    perfTraceOp(ctx),
    perfCompareOp(ctx, runner),
    perfQueryOp(ctx),
  ];
}
