import { randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';
import {
  callClient,
  deviceStateFile,
  type Approval,
  pause,
  readState,
  reportProgress,
  writeState,
} from '@appdyno/core';
import { z } from 'zod';
import type { ServerContext } from '../context.js';
import { liveMirror } from '../mirror-state.js';
import { ToolError } from '../tool.js';
import { HANDOFF } from './handoff.js';
import { openWindow } from './op.js';

/** How long the app's question waits for a click: past it, it got no yes. */
export const APPROVAL_MS = 120_000;
/**
 * How long a client's call waits for that click: a client ends a request at 60 s unless it says otherwise, so the call
 * answers first, and the question stands on for the same call made again.
 */
export const CALL_MS = 45_000;
const POLL_MS = 250;
const PROGRESS_MS = 5_000;

/** What the sheet lays out, each part in the window's language where it has one: a value in it stays as it came. */
const Question = z.object({
  id: z.string(),
  device: z.string(),
  name: z.string(),
  doing: z.string(),
  lost: z.string(),
  client: z.string().optional(),
  silent: z.boolean().optional(),
  /** When it is over: one its server left standing as it ended is shown no more. */
  until: z.number().optional(),
});
/** A yes is `allow: true` under the question's own id, and nothing less. */
const Answer = z.object({ id: z.string(), allow: z.boolean() });

// files of their own on the hand-off's road: a window of a version before them shows no question as a banner to be done
const questionFile = (serial: string) => deviceStateFile(HANDOFF, `${serial}.approval`);
const answerFile = (serial: string) => `${questionFile(serial)}.answer`;

/** What a device's window shows as a sheet: the app's question on this device, if one is open. */
export function approvalQuestion(serial: string) {
  const q = readState(questionFile(serial), Question);
  if (!q || (q.until ?? Infinity) <= Date.now()) return undefined;
  const { until: _, ...shown } = q;
  return shown;
}

/** A person's click in that sheet: Allow Once, or Deny. */
export const approvalAnswer = (serial: string, id: string, allow: boolean) =>
  writeState(answerFile(serial), { id, allow });

/**
 * How the Mac app asks the person what a client cannot, for a server that client started on this Mac over stdio: the
 * device's live window, opened where none is, shows the question with Allow Once and Deny, and writes back the click
 * under the question's one-time id, in a folder no tool call writes in. Unanswered for APPROVAL_MS, or its window closed,
 * it is no yes. A call waits `waitMs` of that, a client's `CALL_MS`: unanswered by then, it is refused saying the question
 * stands, and the same question asked again waits for that one, so a yes given meanwhile is taken, once. Where no window
 * opens, as on a Mac with no screen, the person is told a question went unanswered and it is refused; a server run
 * --silent opens none.
 */
export const askInApp =
  (ctx: ServerContext, waitMs = Infinity) =>
  async (question: string, about: Approval) => {
    const { serial, ...parts } = about;
    if (!serial)
      throw new ToolError(
        'it asks in the window of a device, and this question is about no device',
        'PERMISSION_REQUIRED',
      );
    const end = Date.now() + waitMs;
    const key = `${serial}\n${question}`;
    const was = standing.get(key);
    standing.delete(key);
    const asked =
      was && approvalQuestion(serial)?.id === was.id ? was : await ask(ctx, question, about, end);
    let left = false;
    let saidAt = Date.now();
    try {
      while (Date.now() < Math.min(end, asked.until)) {
        const answer = readState(answerFile(serial), Answer);
        if (answer?.id === asked.id) return answer.allow;
        // a window closed with its question standing is no yes, as a prompt closed is
        if (!liveMirror(serial)) return false;
        if (Date.now() - saidAt >= PROGRESS_MS) {
          saidAt = Date.now();
          reportProgress(`waiting for the person to answer in appdyno's window on ${serial}`);
        }
        await pause(POLL_MS);
      }
      if (Date.now() >= asked.until) return false;
      standing.set(key, asked);
      left = true;
      throw new ToolError(
        `${parts.name} on ${parts.device} waits for the person in appdyno's window, where its question stands ${Math.round((asked.until - Date.now()) / 1000)} s more: nothing was done yet`,
        'PERMISSION_REQUIRED',
        'once they answer it there, make again the call that asked it, which takes that answer',
      );
    } finally {
      if (!left) {
        rmSync(questionFile(serial), { force: true });
        rmSync(answerFile(serial), { force: true });
      }
    }
  };

/** Questions a call left standing past its wait, by what they ask on which device: the call made again waits for one. */
const standing = new Map<string, { id: string; until: number }>();

/** The question put in the device's window, opened where none is by `end`; refused where none may or can open. */
async function ask(ctx: ServerContext, question: string, about: Approval, end: number) {
  const { serial, ...parts } = about;
  if (!liveMirror(serial)) {
    if (ctx.person.silent)
      throw new ToolError(
        `${parts.name} asks the person first, and this server, run --silent, opens no window to ask in: nothing was done`,
        'PERMISSION_REQUIRED',
        "a window a person opens on the device asks there (show_mirror open, or appdyno's hub)",
      );
    await openWindow(ctx, serial, 'auto', false, end - Date.now()).catch((e: unknown) => {
      if (e instanceof ToolError && e.code === 'TIMEOUT')
        throw new ToolError(
          `${parts.name} asks the person first, in appdyno's window on ${serial}, which is still opening: nothing was done`,
          'PERMISSION_REQUIRED',
          'make this call again in a moment, and it asks there',
        );
      ctx.person.alertPerson?.(`A question went unanswered: ${question}`);
      throw new ToolError(e instanceof Error ? e.message : String(e), 'PERMISSION_REQUIRED');
    });
  }
  const id = randomBytes(8).toString('hex');
  const until = Date.now() + APPROVAL_MS;
  const client = callClient();
  rmSync(answerFile(serial), { force: true });
  writeState(questionFile(serial), {
    id,
    ...parts,
    ...(client && { client: ctx.person.clientNamed?.(client) ?? client }),
    ...(ctx.person.silent && { silent: true }),
    until,
  });
  return { id, until };
}
