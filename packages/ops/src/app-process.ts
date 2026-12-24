import { z } from 'zod';
import type { ServerContext } from './context.js';
import { checkApp, noApp } from './policy.js';
import { DoneOut } from './schemas.js';
import type { Session } from './session.js';
import { restoreCondition, setCondition } from './conditions-change.js';
import { conditions } from './conditions-kept.js';
import { definePart, DESTRUCTIVE, reply, ToolError } from './tool.js';

/** What `manage_app` does to an app's running process, beside stopping it. */
export const PROCESS_ACTIONS = ['suspend', 'resume', 'signal', 'await_exit'] as const;
type ProcessAction = (typeof PROCESS_ACTIONS)[number];

/** How long `await_exit` waits: a client ends a call at 60 s. */
const AWAIT_MS = 40_000;

const unsupported = (what: string) =>
  new ToolError(
    `this device ${what}: an iPhone does`,
    'UNSUPPORTED',
    'manage_app stop ends an app on every device',
  );

/**
 * A suspend is written down first, as a condition is, and goes on at `restore` and at the session's end; a resume puts
 * back what this tool stopped, else sets the app going all the same.
 */
async function act(s: Session, action: ProcessAction, app: string, signal?: string) {
  const apps = s.device.apps;
  switch (action) {
    case 'suspend': {
      const { also, moved } = await setCondition(s, 'suspended', 'on', app);
      return moved ? `suspended ${app}; ${also}` : `${app} was suspended already`;
    }
    case 'resume':
      if (conditions.read(s.device.serial)?.suspended?.app === app)
        await restoreCondition(s, 'suspended');
      else await s.device.settings.set('suspended', 'off', app);
      return `resumed ${app}`;
    case 'signal': {
      if (!apps.signal) throw unsupported("sends no signal to an app's process");
      const said = await apps.signal(app, signal ?? 'SIGTERM');
      s.forgetProcess();
      return said;
    }
    case 'await_exit':
      if (!apps.awaitExit) throw unsupported("does not wait for an app's process to end");
      return apps.awaitExit(app, AWAIT_MS);
  }
}

/** open_link with restart: the app the link is for ends first, so that the link starts it, as a cold start; what the answer adds. */
export async function coldStart(s: Session, app: string | undefined) {
  if (!app)
    throw new ToolError(
      'restart needs the app the link is for',
      'INVALID_ARGUMENT',
      'use_device with app selects it',
    );
  await s.device.terminate(app);
  s.forgetProcess();
  return `, in a fresh start of ${app}`;
}

export const processOps = (ctx: ServerContext) => [
  definePart({
    name: 'app_process',
    input: z
      .object({
        action: z.enum(PROCESS_ACTIONS),
        app: z.string().max(200).optional(),
        args: z.array(z.string().max(20)).max(1).optional(),
      })
      .strict(),
    output: DoneOut,
    annotations: DESTRUCTIVE,
    run: async ({ action, app, args }) => {
      const s = await ctx.session();
      const pkg = checkApp(ctx.policy, app ?? s.appId ?? '');
      if (!pkg) throw noApp();
      const said = await act(s, action, pkg, args?.[0]);
      s.acted();
      return reply(said, { done: said });
    },
  }),
];
