import { rmSync } from 'node:fs';
import {
  Owner,
  pause,
  processAlive,
  readState,
  reportProgress,
  thisOwner,
  writeState,
} from '@appdyno/core';
import { z } from 'zod';
import type { ServerContext } from '../context.js';

const POLL_MS = 250;
const PROGRESS_MS = 5_000;

/**
 * What a server puts to the person at a device's window has: its one-time id, when it is over, so that one a call left
 * standing is shown no more once its time is up, and whose it is, as it stands for as long as that server runs. A
 * server before 1.8.0 names no owner.
 */
export const PutUp = z.object({
  id: z.string(),
  until: z.number().optional(),
  owner: Owner.optional(),
});
type PutUp = z.infer<typeof PutUp>;

/** What this process put up, by its id: for which session, and in which file. */
const mine = new Map<string, { ctx: ServerContext; file: string }>();
/** Those of them a call waits on now: one left standing past its call gives its place to the next. */
const awaited = new Set<string>();

/**
 * What stands in `file`, until it is over or its server is gone, by the pid alone, as a window looks four times a
 * second. It is then off the disk too: the menu bar's item looks again only as that folder changes.
 */
export function standsIn<T extends PutUp>(file: string, as: z.ZodType<T>): T | undefined {
  const put = readState(file, as);
  if (!put) return undefined;
  if ((put.until ?? Infinity) > Date.now() && (!put.owner || processAlive(put.owner.pid)))
    return put;
  takeDown(put.id, file);
  return undefined;
}

/** Puts `what` up in `file`, for a call that waits on it from now. */
export function putUp(ctx: ServerContext, file: string, what: PutUp & Record<string, unknown>) {
  writeState(file, { ...what, owner: thisOwner('mcp') });
  mine.set(what.id, { ctx, file });
  awaited.add(what.id);
}

/** A call waits again on what one before it left standing. */
export const waitOn = (id: string) => awaited.add(id);

/** The call that waited is over, and what it put up stands on, for the same call made again. */
export const leaveUp = (id: string) => awaited.delete(id);

/** Takes down what stands under this id, in each of these files where it is that, and never another server's. */
export function takeDown(id: string, ...files: string[]) {
  mine.delete(id);
  awaited.delete(id);
  for (const file of files) if (readState(file, PutUp)?.id === id) rmSync(file, { force: true });
}

/** A session's end: what it put to a person is asked no more, as nobody is left to hear the answer. */
export function takeDownAll(ctx: ServerContext) {
  for (const [id, put] of mine) if (put.ctx === ctx) takeDown(id, put.file);
}

/** What another call put up in `file` and waits on, or another server that runs. */
function others<T extends PutUp>(file: string, as: z.ZodType<T>) {
  const put = standsIn(file, as);
  if (!put) return undefined;
  const theirs = put.owner !== undefined && put.owner.pid !== process.pid;
  return theirs || awaited.has(put.id) ? put : undefined;
}

/**
 * Waits until nothing of another call's stands in `file`, as the person sees one at a time: put up over it, neither
 * was answered. By `by`, what still stands.
 */
export async function turnIn<T extends PutUp>(file: string, as: z.ZodType<T>, by: number) {
  let saidAt = 0;
  for (;;) {
    const other = others(file, as);
    if (!other || Date.now() >= by) return other;
    if (Date.now() - saidAt >= PROGRESS_MS) {
      saidAt = Date.now();
      reportProgress('waiting its turn: the person is asked something else on this device');
    }
    await pause(POLL_MS);
  }
}
