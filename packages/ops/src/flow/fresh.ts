import type { Fresh } from '@appdyno/flows';
import { approve } from '../approval.js';
import type { ServerContext } from '../context.js';
import { checkApp } from '../policy.js';
import type { Session } from '../session.js';
import { ToolError } from '../tool.js';
import { readFlow } from './shared.js';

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
) {
  if (!fresh || fresh === 'keep') return;
  if (!s.appId)
    throw new ToolError(
      `fresh ${fresh} needs the app: an app line in the flow, or use_device with app`,
      'INVALID_ARGUMENT',
    );
  const app = checkApp(ctx.policy, s.appId);
  if (fresh === 'clear') {
    if (!byPerson) await approve(ctx.policy, s, 'manage_app clear', app);
    await s.device.apps.clearData(app);
  } else await s.device.terminate(app);
  s.leftTheApp();
  s.acted();
  s.forgetProcess();
}

/** What a test run of `files` will make of their apps, a line for each `fresh` and app, said before any runs. */
export function freshSaid(files: string[]) {
  const counts = new Map<string, { fresh: Fresh; app: string; n: number }>();
  for (const file of files) {
    let flow;
    try {
      flow = readFlow(file);
    } catch {
      // a file that cannot be read fails as its own case
      continue;
    }
    const { fresh = 'keep', app = 'the selected app' } = flow;
    if (fresh === 'keep') continue;
    const key = `${fresh} ${app}`;
    const was = counts.get(key);
    counts.set(key, { fresh, app, n: (was?.n ?? 0) + 1 });
  }
  return [...counts.values()].map(({ fresh, app, n }) => {
    const at = `before the setup of each attempt at ${n} file${n === 1 ? '' : 's'}`;
    return fresh === 'clear'
      ? `fresh clear: the data of ${app} is cleared ${at}`
      : `fresh stop: ${app} is stopped ${at}, so its launch starts it cold`;
  });
}
