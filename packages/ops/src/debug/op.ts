import { z } from 'zod';
import { approveExpressions } from '../approval.js';
import type { ServerContext } from '../context.js';
import { checkApp, checkLocked, noApp, redactLog } from '../policy.js';
import type { Session } from '../session.js';
import { defineOp, DESTRUCTIVE, reply } from '../tool.js';
import { held, heldOn, letGo, on, standing } from './held.js';
import { stacksText } from './words.js';
import { Ask, checkAsk, Told } from './work.js';

const DebugOut = Told.omit({ lines: true });

export function debugOps(ctx: ServerContext) {
  const clean = (t: string) => redactLog(ctx.policy, t);
  const answer = ({ lines, done, stopped, ...rest }: Told) =>
    reply([done, ...lines].map(clean).join('\n'), {
      ...rest,
      done: clean(done),
      ...(stopped && { stopped: { ...stopped, at: clean(stopped.at) } }),
    });

  /** Before code of the caller's runs in the app, an expression or a breakpoint's condition: the person's yes, once. */
  const approved = async (s: Session, app: string) => {
    const now = held(s.device.serial);
    if (now?.app !== app || !now.trusted) await approveExpressions(ctx.policy, s, app);
  };

  const run = async (s: Session, app: string, ask: Ask): Promise<Told> => {
    const { serial } = s.device;
    switch (ask.action) {
      case 'stacks': {
        // read beside the app where that can be done: only one that stands still is its debugger's to read
        const still = standing(serial)?.app === app;
        const seen = still ? undefined : await s.device.debug?.stacks?.(app);
        if (seen) return stacksText(app, seen);
        const there = held(serial)?.app === app;
        const { ask: asked } = await on(ctx, s, app, true);
        try {
          return await asked(ask);
        } finally {
          // one put on for this alone goes with it: the app is as it was
          if (!there) await letGo(serial);
        }
      }
      case 'break': {
        if (ask.when) await approved(s, app);
        const debug = await on(ctx, s, app);
        if (ask.when) debug.trust();
        return debug.ask(ask);
      }
      case 'wait':
        return (await waited(s, app)).ask(ask);
      case 'evaluate': {
        const debug = heldOn(serial, app);
        await approved(s, app);
        debug.trust();
        return debug.ask(ask);
      }
      case 'detach': {
        const was = await letGo(serial);
        return {
          done: was ? `the debugger let ${was} go: it runs on` : 'no app is debugged here',
          lines: [],
        };
      }
      default:
        return heldOn(serial, app).ask(ask);
    }
  };

  /** For a wait: the debugger there is, or was, else one that stops at a crash alone. */
  const waited = (s: Session, app: string) => {
    try {
      return heldOn(s.device.serial, app);
    } catch (e) {
      if ((e as { code?: string }).code !== 'INVALID_ARGUMENT') throw e;
      return on(ctx, s, app);
    }
  };

  return [
    defineOp({
      name: 'debug_app',
      title: 'Debug an app',
      description:
        'A debugger (LLDB) on the running app. stacks: what each thread does now, as in a hang. break (iOS): a breakpoint; then act with the other tools: the call that meets it returns the stack and variables, as at a crash. Stopped, the app takes no input until continue or detach. evaluate runs code in the app. Returns where it stands. A past crash: read_logs.',
      input: Ask.extend({
        app: z.string().max(200).optional().describe('default: the selected app'),
      }).strict(),
      output: DebugOut,
      annotations: DESTRUCTIVE,
      readsOnly: ({ action }) => action === 'stacks' || action === 'variables',
      run: async ({ app: given, ...ask }) => {
        if (ask.action === 'evaluate' || ask.when) checkLocked(ctx.policy, 'debug_app evaluate');
        checkAsk(ask);
        const s = await ctx.session();
        const app = checkApp(ctx.policy, given ?? held(s.device.serial)?.app ?? s.appId ?? '');
        if (!app) throw noApp();
        return answer(await run(s, app, ask));
      },
    }),
  ];
}
