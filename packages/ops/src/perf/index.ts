import type { ServerContext } from '../context.js';
import type { FlowRunner } from '../flow/runner.js';
import type { Part } from '../tool.js';
import { measuredAlone } from './keep-run.js';
import { perfSnapshotOp } from './snapshot.js';
import { perfScrollOp } from './scroll.js';
import { perfLaunchOp } from './launch.js';
import { perfProfileOp } from './profile.js';
import { perfHeapOp } from './heap.js';
import { perfTraceOp } from './trace.js';
import { perfCompareOp } from './compare.js';
import { perfQueryOp } from './query.js';

/** A part whose call keeps a run, under the scenario it names or as a baseline, measures with this Mac to itself. */
const alone = <P extends Pick<Part, 'handler'>>(ctx: ServerContext, p: P): P => ({
  ...p,
  handler: (a) =>
    a.scenario === undefined && a.baseline !== true
      ? p.handler(a)
      : measuredAlone(ctx, () => p.handler(a)),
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
