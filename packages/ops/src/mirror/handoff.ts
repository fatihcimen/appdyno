import { randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';
import {
  callDeadline,
  deviceStateFile,
  pause,
  readState,
  reportProgress,
  writeState,
} from '@appdyno/core';
import { z } from 'zod';
import type { ServerContext } from '../context.js';
import { HandOffOut } from '../schemas.js';
import { ACT, defineOp, reply, ToolError } from '../tool.js';
import { liveMirror } from '../mirror-state.js';
import { afterActions } from '../turn.js';

const POLL_MS = 250;
const PROGRESS_MS = 5_000;
const DEFAULT_S = 300;
const MAX_S = 3_600;

/**
 * `silent`: the server that asks is run --silent, so a window shows it with no sound. `until`: when it is over, so that
 * one a call left standing is shown no more once its time is up, whether or not a call waits for it then.
 */
const Request = z.object({
  id: z.string(),
  reason: z.string(),
  silent: z.boolean().optional(),
  until: z.number().optional(),
});
const Done = z.object({ id: z.string() });

/** The state folder's folder where a server and a window say what concerns a person: no tool call writes in it. */
export const HANDOFF = 'handoff';

const requestFile = (serial: string) => deviceStateFile(HANDOFF, serial);
const doneFile = (serial: string) => `${requestFile(serial)}.done`;

/** What a mirror's parent shows: the request on this device, if one is open. */
export function handoffRequest(serial: string) {
  const r = readState(requestFile(serial), Request);
  if (!r || (r.until ?? Infinity) <= Date.now()) return undefined;
  const { until: _, ...shown } = r;
  return shown;
}

/** A person said they are done, by the window. */
export const handoffDone = (serial: string, id: string) => writeState(doneFile(serial), { id });

/** A request as a call put it to the person: its id, what for, from when to when, and the screen it found. */
type Asked = { id: string; reason: string; started: number; end: number; before?: string };

/** Requests a call left standing past its client's time, by device: the same reason asked again waits on for one. */
const standing = new Map<string, Asked>();

/** A request put to the person, said once: in the window's banner, or with none by a sound and a notification. */
async function ask(ctx: ServerContext, serial: string, reason: string, timeoutS: number) {
  const id = randomBytes(4).toString('hex');
  const started = Date.now();
  const end = started + timeoutS * 1000;
  rmSync(doneFile(serial), { force: true });
  writeState(requestFile(serial), {
    id,
    reason,
    ...(ctx.person.silent && { silent: true }),
    until: end,
  });
  const window = liveMirror(serial) !== undefined;
  // with a window, its parent shows the banner and sounds it, unless silent; with none, a sound and a notification
  if (!window) ctx.person.alertPerson?.(reason);
  // the screen as the actions sent before the ask left it: their own change is no answer of the person's
  const before = window ? undefined : await afterActions(ctx.acting, () => screenSign(ctx));
  return { id, reason, started, end, ...(before !== undefined && { before }) };
}

export function handoffOps(ctx: ServerContext) {
  return [
    defineOp({
      name: 'ask_person',
      title: 'Ask the person',
      description:
        'Ask your person to do what no tool can (Face ID, a passcode not saved) and wait until they say done or, with no window, the screen changes. A system alert: answer_alert. They see reason on this Mac, in the live window or a notification. Returns when done, or no answer at timeoutS; a TIMEOUT before that: call again, it waits on.',
      words: {
        reason: 'what to do, as they read it',
        timeoutS: 'seconds to wait, 1 to 3600',
      },
      input: z
        .object({
          reason: z.string().min(1).max(500),
          timeoutS: z.number().int().min(1).max(MAX_S).default(DEFAULT_S),
        })
        .strict(),
      output: HandOffOut,
      annotations: ACT,
      // its wait only reads the screen: a call sent meanwhile, as a passcode the person gave in the chat, goes at once,
      // where it waited its turn behind the wait for the change it was to make
      readsOnly: () => true,
      run: async ({ reason, timeoutS }) => {
        const serial = await ctx.defaultSerial();
        const was = standing.get(serial);
        standing.delete(serial);
        // the same request asked again waits on for it: what the person did meanwhile is taken, and nothing is said twice
        const asked =
          was?.reason === reason && handoffRequest(serial)?.id === was.id
            ? was
            : await ask(ctx, serial, reason, timeoutS);
        const { id, started, end, before } = asked;
        const answerBy = Math.min(end, callDeadline());
        const waited = () => Math.round((Date.now() - started) / 1000);
        let saidAt = Date.now();
        let left = false;
        try {
          while (Date.now() < answerBy) {
            if (readState(doneFile(serial), Done)?.id === id) {
              const t = `a person said done after ${waited()} s`;
              return reply(t, { done: t, by: 'person', waitedMs: Date.now() - started });
            }
            // a read that failed, as of a runner starting again, tells no change
            const now = before === undefined ? undefined : await screenSign(ctx);
            if (now !== undefined && now !== before) {
              const t = `the screen changed after ${waited()} s`;
              return reply(t, { done: t, by: 'screen', waitedMs: Date.now() - started });
            }
            if (Date.now() - saidAt >= PROGRESS_MS) {
              saidAt = Date.now();
              reportProgress(`waiting for a person: ${reason}`);
            }
            await pause(POLL_MS);
          }
          if (Date.now() < end) {
            standing.set(serial, asked);
            left = true;
            throw new ToolError(
              `still waiting for a person after ${waited()} s: ${reason}; the request stands ${Math.round((end - Date.now()) / 1000)} s more, asked once`,
              'TIMEOUT',
              'ask_person with the same reason goes on waiting, and takes what they did meanwhile',
            );
          }
          const t = `no answer in ${Math.round((end - started) / 1000)} s: ${reason}`;
          return reply(t, { done: t, by: 'timeout', waitedMs: Date.now() - started });
        } finally {
          if (!left) {
            rmSync(requestFile(serial), { force: true });
            rmSync(doneFile(serial), { force: true });
          }
        }
      },
    }),
  ];
}

/** What tells a change on the screen, from a device with a tree; none where there is no way to read one. */
async function screenSign(ctx: ServerContext): Promise<string | undefined> {
  try {
    return (await (await ctx.session()).device.tree()).hash;
  } catch {
    return undefined;
  }
}
