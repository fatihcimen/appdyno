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
});
/** A yes is `allow: true` under the question's own id, and nothing less. */
const Answer = z.object({ id: z.string(), allow: z.boolean() });

// files of their own on the hand-off's road: a window of a version before them shows no question as a banner to be done
const questionFile = (serial: string) => deviceStateFile(HANDOFF, `${serial}.approval`);
const answerFile = (serial: string) => `${questionFile(serial)}.answer`;

/** What a device's window shows as a sheet: the app's question on this device, if one is open. */
export const approvalQuestion = (serial: string) => readState(questionFile(serial), Question);

/** A person's click in that sheet: Allow Once, or Deny. */
export const approvalAnswer = (serial: string, id: string, allow: boolean) =>
  writeState(answerFile(serial), { id, allow });

/**
 * How the Mac app asks the person what a client cannot, for a server that client started on this Mac over stdio: the
 * device's live window, opened where none is, shows the question with Allow Once and Deny, and writes back the click
 * under the question's one-time id, in a folder no tool call writes in. Unanswered for APPROVAL_MS, or its window closed,
 * it is no yes. Where
 * no window opens, as on a Mac with no screen, the person is told a question went unanswered and it is refused.
 */
export const askInApp = (ctx: ServerContext) => async (question: string, about: Approval) => {
  const { serial, ...parts } = about;
  if (!serial)
    throw new ToolError(
      'it asks in the window of a device, and this question is about no device',
      'PERMISSION_REQUIRED',
    );
  if (!liveMirror(serial))
    await openWindow(ctx, serial).catch((e: unknown) => {
      ctx.person.alertPerson?.(`A question went unanswered: ${question}`);
      throw new ToolError(e instanceof Error ? e.message : String(e), 'PERMISSION_REQUIRED');
    });
  const id = randomBytes(8).toString('hex');
  const client = callClient();
  rmSync(answerFile(serial), { force: true });
  writeState(questionFile(serial), {
    id,
    ...parts,
    ...(client && { client: ctx.person.clientNamed?.(client) ?? client }),
    ...(ctx.person.silent && { silent: true }),
  });
  const end = Date.now() + APPROVAL_MS;
  let saidAt = Date.now();
  try {
    while (Date.now() < end) {
      const answer = readState(answerFile(serial), Answer);
      if (answer?.id === id) return answer.allow;
      // a window closed with its question standing is no yes, as a prompt closed is
      if (!liveMirror(serial)) return false;
      if (Date.now() - saidAt >= PROGRESS_MS) {
        saidAt = Date.now();
        reportProgress(`waiting for the person to answer in appdyno's window on ${serial}`);
      }
      await pause(POLL_MS);
    }
    return false;
  } finally {
    rmSync(questionFile(serial), { force: true });
    rmSync(answerFile(serial), { force: true });
  }
};
