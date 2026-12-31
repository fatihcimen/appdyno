import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  callClient,
  callDeadline,
  deviceStateFile,
  onLine,
  pause,
  readState,
  reportProgress,
  stateDir,
  writeState,
} from '@appdyno/core';
import { z } from 'zod';
import type { ServerContext } from '../context.js';
import { HandOffOut } from '../schemas.js';
import { ACT, defineOp, reply, ToolError } from '../tool.js';
import { liveMirror } from '../mirror-state.js';
import { afterActions } from '../turn.js';
import { leaveUp, PutUp, putUp, standsIn, takeDown, turnIn, waitOn } from './put-up.js';

const POLL_MS = 250;
/** A screen that changed is an answer once it is this long the same: a person who types an address changes it each letter. */
const STILL_MS = 3_000;
const PROGRESS_MS = 5_000;
const DEFAULT_S = 300;
const MAX_S = 3_600;

/**
 * `silent`: the server that asks is run --silent, so a window shows it with no sound. `client`: who asks, as a person
 * knows it.
 */
const Request = PutUp.extend({
  reason: z.string(),
  silent: z.boolean().optional(),
  client: z.string().optional(),
});
/** `cannot`: the person could not do it, and why in their words, which may be none. */
const Done = z.object({ id: z.string(), cannot: z.string().optional() });

/** The state folder's folder where a server and a window say what concerns a person: no tool call writes in it. */
export const HANDOFF = 'handoff';

/** Where that folder is, made where none is yet: the item in the menu bar watches it, and asks nothing till it changes. */
export function handoffFolder() {
  const folder = join(stateDir(), HANDOFF);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  return folder;
}

const requestFile = (serial: string) => deviceStateFile(HANDOFF, serial);
const doneFile = (serial: string) => `${requestFile(serial)}.done`;

/** The request on this device, until its time is up or its server is gone. */
const standsOn = (serial: string) => standsIn(requestFile(serial), Request);

const answerTo = (serial: string, id: string) => {
  const said = readState(doneFile(serial), Done);
  return said?.id === id ? said : undefined;
};

/** What a mirror's parent shows: the request on this device, until the person answers it or its time is up. */
export function handoffRequest(serial: string) {
  const r = standsOn(serial);
  if (!r || answerTo(serial, r.id)) return undefined;
  const { owner: _, ...shown } = r;
  return shown;
}

/** The most characters a person says to an agent at once. */
const SAID_CHARS = 1_000;

/** What a person wrote for an agent, on one line. */
export const personWords = (words: string) =>
  words.replace(/\s+/g, ' ').trim().slice(0, SAID_CHARS);

/** A person said by the window that they are done; with `cannot`, that they cannot, and why where they wrote it. */
export const handoffDone = (serial: string, id: string, cannot?: string) =>
  writeState(doneFile(serial), {
    id,
    ...(cannot !== undefined && { cannot: personWords(cannot) }),
  });

/** A request as a call put it to the person: its id, what for, from when to when, and the screen it found. */
type Asked = { id: string; reason: string; started: number; end: number; before?: string };

/** Requests a call left standing past its client's time, by device: the same reason asked again waits on for one. */
const standing = new Map<string, Asked>();

/**
 * A request put to the person in its turn, within its own time, and said once: in the window, or with none by a sound
 * and a notification.
 */
async function ask(ctx: ServerContext, serial: string, reason: string, timeoutS: number) {
  const id = randomBytes(4).toString('hex');
  const started = Date.now();
  const end = started + timeoutS * 1000;
  const client = callClient();
  const other = await turnIn(requestFile(serial), Request, Math.min(end, callDeadline()));
  if (other)
    throw new ToolError(
      `another request stands on this device: ${onLine(other.reason)}; yours was not shown yet`,
      'TIMEOUT',
      'the same call again waits its turn',
    );
  rmSync(doneFile(serial), { force: true });
  putUp(ctx, requestFile(serial), {
    id,
    reason,
    ...(ctx.person.silent && { silent: true }),
    until: end,
    ...(client && { client: ctx.person.clientNamed?.(client) ?? client }),
  });
  const window = liveMirror(serial) !== undefined;
  // with a window, its parent shows the request and sounds it, unless silent; with none, a sound and a notification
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
        'Ask your person to do what no tool can, as Face ID on a phone or a passcode, and wait. They read reason on this Mac. A system alert: answer_alert. On TIMEOUT call again: that waits on. Returns when done, refused or unanswered.',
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
          was?.reason === reason && standsOn(serial)?.id === was.id
            ? was
            : await ask(ctx, serial, reason, timeoutS);
        const { id, started, end, before } = asked;
        waitOn(id);
        const answerBy = Math.min(end, callDeadline());
        const waited = () => Math.round((Date.now() - started) / 1000);
        let saidAt = Date.now();
        let left = false;
        let seen = before;
        let since = 0;
        try {
          while (Date.now() < answerBy) {
            const said = answerTo(serial, id);
            if (said) {
              const t = answered(said.cannot, waited());
              return reply(t, {
                done: t,
                by: 'person',
                ...(said.cannot !== undefined && { cannot: true }),
                waitedMs: Date.now() - started,
              });
            }
            // a window opened since has the person's word, and a read that failed, as of a runner starting again, tells
            // no change
            const now =
              before === undefined || liveMirror(serial) ? undefined : await screenSign(ctx);
            if (now !== undefined && now !== seen) {
              seen = now;
              since = Date.now();
            }
            if (now !== undefined && now !== before && Date.now() - since >= STILL_MS) {
              const t = `the screen changed after ${waited()} s; read it to see whether it is done`;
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
          if (left) leaveUp(id);
          else takeDown(id, requestFile(serial), doneFile(serial));
        }
      },
    }),
  ];
}

/** What a person said: that it is done, or that they cannot, with why where they wrote it. */
function answered(cannot: string | undefined, after: number) {
  if (cannot === undefined) return `a person said done after ${after} s`;
  return cannot ? `a person said they cannot: ${cannot}` : 'a person said they cannot';
}

/** What tells a change on the screen, from a device with a tree; none where there is no way to read one. */
async function screenSign(ctx: ServerContext): Promise<string | undefined> {
  try {
    return (await (await ctx.session()).device.tree()).hash;
  } catch {
    return undefined;
  }
}
