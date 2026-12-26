import { stepsInOrder, type Flow, type FlowStep, type Fresh } from '@appdyno/flows';
import { approve } from '../approval.js';
import type { ServerContext } from '../context.js';
import { checkApp } from '../policy.js';
import type { Session } from '../session.js';
import { ToolError } from '../tool.js';

/**
 * The selected app as a flow's `fresh` has it before the setup's first step: `stop` ends it, `clear` empties its data
 * as `manage_app clear` does, and `keep` touches nothing. A clear loses what the app keeps, so it is asked of the
 * person as that is, unless `byPerson`: a person at a terminal ran the project whose file or flow says it.
 */
export async function freshen(
  ctx: ServerContext,
  s: Session,
  fresh: Fresh | undefined,
  byPerson: boolean,
  /** Another app than the selected one, as a `clear` step may name it. */
  named?: string,
) {
  if (!fresh || fresh === 'keep') return;
  const id = named ?? s.appId;
  if (!id)
    throw new ToolError(
      `fresh ${fresh} needs the app: an app line in the flow, or use_device with app`,
      'INVALID_ARGUMENT',
    );
  const app = checkApp(ctx.policy, id);
  if (fresh === 'clear') {
    if (!byPerson) await approve(ctx.policy, s, 'manage_app clear', app);
    await s.device.apps.clearData(app);
  } else await s.device.terminate(app);
  s.leftTheApp();
  s.acted();
  s.forgetProcess();
}

/** A `clear` step, asked of the person as the file's own `fresh clear` is; its time is the whole of it. */
export async function cleared(ctx: ServerContext, s: Session, st: FlowStep, byPerson: boolean) {
  const began = Date.now();
  await freshen(ctx, s, 'clear', byPerson, st.args.app as string | undefined);
  return { actMs: Date.now() - began };
}

/**
 * The selected app, stopped by `freshen`, running again: started where what the run set of its network did not start
 * it, with what a capture holds in its launches, as the probe's start does. In front, and its process one to learn.
 */
export async function startedAgain(s: Session) {
  const app = s.appId;
  if (!app)
    throw new ToolError(
      'a fresh start needs the app: an app line in the flow, or use_device with app',
      'INVALID_ARGUMENT',
    );
  if (!(await s.device.appRunning(app))) await s.device.launch(app);
  s.leftTheApp(false);
  s.acted();
  s.forgetProcess();
}

/**
 * What a test run of `files`, each as `read` takes it, will make of their apps: a line for each `fresh` and app, and for
 * each app a `clear` step of theirs empties.
 */
export function freshSaid(files: string[], read: (file: string) => Flow) {
  const counts = new Map<string, { fresh: Fresh; app: string; n: number }>();
  const cleared = new Map<string, number>();
  for (const file of files) {
    let flow;
    try {
      flow = read(file);
    } catch {
      // a file that cannot be read fails as its own case
      continue;
    }
    const { fresh = 'keep', app = 'the selected app' } = flow;
    const steps = stepsInOrder(flow).filter((st) => st.action === 'clear');
    for (const x of new Set(steps.map((st) => String(st.args.app ?? app))))
      cleared.set(x, (cleared.get(x) ?? 0) + 1);
    if (fresh === 'keep') continue;
    const key = `${fresh} ${app}`;
    const was = counts.get(key);
    counts.set(key, { fresh, app, n: (was?.n ?? 0) + 1 });
  }
  const filesOf = (n: number) => `${n} file${n === 1 ? '' : 's'}`;
  return [
    ...[...counts.values()].map(({ fresh, app, n }) => {
      const at = `before the setup of each attempt at ${filesOf(n)}`;
      return fresh === 'clear'
        ? `fresh clear: the data of ${app} is cleared ${at}`
        : `fresh stop: ${app} is stopped ${at}, so its launch starts it cold`;
    }),
    ...[...cleared].map(
      ([app, n]) => `clear: the data of ${app} is cleared by a step of ${filesOf(n)}`,
    ),
  ];
}
