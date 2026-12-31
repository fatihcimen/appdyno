import { randomBytes } from 'node:crypto';
import { readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  callClient,
  callDeadline,
  callSignal,
  callYes,
  deviceStateFile,
  isAlive,
  isThisProcess,
  Owner,
  pause,
  processAlive,
  readState,
  reportProgress,
  safeName,
  stateDir,
  thisOwner,
  writeState,
} from '@appdyno/core';
import { z } from 'zod';
import type { ServerContext } from '../context.js';
import { STALE_HINT, text, ToolError, type Op } from '../tool.js';
import { holding } from '../turn.js';
import { HANDOFF, personWords } from './handoff.js';

const POLL_MS = 250;
const PROGRESS_MS = 5_000;
/** A hand back is told to an agent that calls within this long of it: after, the screen it knew is long another. */
const TOLD_MS = 30 * 60_000;
/** A person's word waits this long for an agent: after, it was about another day's screen. */
const NOTE_MS = 24 * 3_600_000;

/**
 * A device a person took over in its window, whose process it is: its row in the hub and the menu bar hand it back too.
 * With no `until`, and that process alive, a person has it now.
 */
const Taken = z.object({
  id: z.string(),
  since: z.number(),
  until: z.number().optional(),
  owner: Owner,
});

const names = (dir: string) => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};

const takenFile = (serial: string) => deviceStateFile(HANDOFF, `${serial}.taken`);
const newId = () => randomBytes(4).toString('hex');

/** A person took the device over: what an agent sends it waits from now on, and what is under way ends first. */
export function takeOver(serial: string, owner = thisOwner('window')) {
  writeState(takenFile(serial), { id: newId(), since: Date.now(), owner });
}

/** The person gave it back. */
export function handBack(serial: string) {
  const t = readState(takenFile(serial), Taken);
  if (t && t.until === undefined) writeState(takenFile(serial), { ...t, until: Date.now() });
}

/** Since when a person has the device, if one has. */
export function takenOver(serial: string) {
  const t = readState(takenFile(serial), Taken);
  return t && t.until === undefined && isAlive(t.owner) ? { since: t.since } : undefined;
}

/**
 * That as another process than the window's own finds it, whose calls are the person's. `quick`: by the pid alone, for a
 * wait that asked in full as it began and looks four times a second.
 */
function takenFromHere(serial: string, quick = false) {
  const t = readState(takenFile(serial), Taken);
  if (!t || t.until !== undefined || isThisProcess(t.owner)) return undefined;
  return (quick ? processAlive(t.owner.pid) : isAlive(t.owner)) ? t : undefined;
}

/** Whether a person has any device of this Mac now: one look at a folder, before one is asked for by its default. */
const anyTaken = () =>
  names(join(stateDir(), HANDOFF)).some((f) => {
    if (!f.endsWith('.taken.json')) return false;
    const t = readState(join(stateDir(), HANDOFF, f), Taken);
    return t !== undefined && t.until === undefined && !isThisProcess(t.owner);
  });

/** An agent, which decides anew what to do; not a program or a terminal, whose steps were written down before. */
const byAgent = () => callClient() !== undefined && callYes() === undefined;

/** What each server said of a take over: the taking, and the handing back. */
const told = new WeakMap<ServerContext, Set<string>>();
const saidIn = (ctx: ServerContext) => {
  const said = told.get(ctx) ?? new Set<string>();
  told.set(ctx, said);
  return said;
};
const backOf = (id: string) => `${id} back`;

/** Refuses an agent that would close the window a person has the device in, which would hand it back for them. */
export function leaveToPerson(serial: string) {
  if (byAgent() && takenFromHere(serial))
    throw new ToolError(
      'a person has the device in this window: it stays open until they hand it back',
      'POLICY_DENIED',
      'what only reads answers meanwhile',
    );
}

const lasted = (ms: number) =>
  ms < 120_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} min`;

/**
 * Before an act on `serial`: at once where no person has the device, else a wait until they hand it back. An agent's
 * act is then refused with nothing done, as it was aimed at a screen a person has changed since; a program's goes on. A
 * client is answered in its time, `by`, and the same call made again waits on.
 */
export async function pastPerson(ctx: ServerContext, serial: string, by = callDeadline()) {
  let t = takenFromHere(serial);
  if (!t) return;
  let last = t;
  let saidAt = 0;
  while (t) {
    last = t;
    if (Date.now() >= by) {
      saidIn(ctx).add(t.id);
      throw new ToolError(
        `a person has had the device for ${lasted(Date.now() - t.since)}, taken over in appdyno's window: nothing was done`,
        'TIMEOUT',
        'the same call again waits on until they hand it back, and what only reads answers meanwhile',
        false,
      );
    }
    if (Date.now() - saidAt >= PROGRESS_MS) {
      saidAt = Date.now();
      reportProgress('a person has the device: waiting until they hand it back');
    }
    await pause(POLL_MS);
    t = takenFromHere(serial, true);
  }
  if (!byAgent()) return;
  saidIn(ctx).add(backOf(last.id));
  const left = readState(takenFile(serial), Taken);
  const how =
    left?.id === last.id && left.until === undefined
      ? 'the window a person took the device over in is gone'
      : `a person had the device for ${lasted(Date.now() - last.since)} and handed it back`;
  throw new ToolError(
    `${how}: nothing was done, as the screen may be another now`,
    'STALE',
    STALE_HINT,
    false,
  );
}

/**
 * What waits for the person who has the device a call acts on, or none has: told apart with no wait, so that calls keep
 * the order they were sent in. A call that names no device yet acts on the default one.
 */
export function heldByPerson(ctx: ServerContext, by: number) {
  const known = ctx.currentSerial;
  if (known ? !takenFromHere(known) : !anyTaken()) return undefined;
  return async () => {
    const serial = known ?? (await ctx.defaultSerial().catch(() => undefined));
    if (serial) await pastPerson(ctx, serial, by);
  };
}

/** What an agent was not told yet of a person who has, or had, this device. */
function takeoverLine(ctx: ServerContext, serial: string) {
  const t = readState(takenFile(serial), Taken);
  if (!t || isThisProcess(t.owner)) return undefined;
  const said = saidIn(ctx);
  if (t.until === undefined && isAlive(t.owner)) {
    if (said.has(t.id)) return undefined;
    said.add(t.id);
    return "a person took the device over in appdyno's window: what acts on it waits until they hand it back";
  }
  // a window that went without a word is told of to an agent that knew the device was taken, and to no other
  const known = t.until === undefined ? said.has(t.id) : Date.now() - t.until < TOLD_MS;
  if (!known || said.has(backOf(t.id))) return undefined;
  said.add(backOf(t.id));
  return t.until === undefined
    ? 'the window a person took the device over in is gone: what acts on it goes on, and the screen may be another now'
    : `a person had the device for ${lasted(t.until - t.since)} and handed it back: the screen may be another now`;
}

const Note = z.object({
  id: z.string(),
  text: z.string(),
  at: z.number(),
  owner: Owner,
  /** When it was put in an answer, and whose. */
  read: z.number().optional(),
  by: z.string().optional(),
});

const notesDir = (serial: string) => join(stateDir(), HANDOFF, 'notes', safeName(serial));
const noteFile = (serial: string, id: string) => join(notesDir(serial), `${id}.json`);
const readFile = (serial: string, id: string) => join(notesDir(serial), `${id}.read.json`);

let lastAt = 0;

/** Leaves the agent a word, for its next answer on this device: its id. */
export function tellAgent(serial: string, words: string, owner = thisOwner('window')) {
  const id = newId();
  // two said in one moment keep their order
  lastAt = Math.max(Date.now(), lastAt + 1);
  writeState(noteFile(serial, id), { id, text: personWords(words), at: lastAt, owner });
  return id;
}

/** Takes a word back, or clears one that was read. */
export function untellAgent(serial: string, id: string) {
  rmSync(noteFile(serial, id), { force: true });
  rmSync(readFile(serial, id), { force: true });
}

const notesKept = (serial: string) =>
  names(notesDir(serial))
    .filter((f) => f.endsWith('.json'))
    .flatMap((f) => readState(join(notesDir(serial), f), Note) ?? [])
    .filter((n) => Date.now() - n.at < NOTE_MS)
    .sort((a, b) => a.at - b.at);

/** The words left for the agent on this device, oldest first, each with who read it where one has. */
export const notesOf = (serial: string) => notesKept(serial).map(({ owner: _, ...n }) => n);

/** What a person left for the agent on this device, each taken by the one server whose rename finds it there. */
function noteLines(serial: string) {
  // the window's own calls are the person's
  const waiting = notesKept(serial).filter((n) => n.read === undefined && !isThisProcess(n.owner));
  return waiting.flatMap((n) => {
    const to = readFile(serial, n.id);
    try {
      renameSync(noteFile(serial, n.id), to);
    } catch {
      return [];
    }
    writeState(to, { ...n, read: Date.now(), by: callClient() });
    return [`the person at this device says, in appdyno's window: ${JSON.stringify(n.text)}`];
  });
}

/**
 * An op whose answer to an agent, or refusal, says what a person did and said at the device's window since its last
 * one: that they took the device over or handed it back, and each word they left. Said by the call a client made, never
 * by a step within it.
 */
export const sayingPerson = (ctx: ServerContext, op: Op): Op => ({
  ...op,
  handler: async (args) => {
    if (!byAgent() || holding.getStore() === ctx.acting) return op.handler(args);
    const lines = () => {
      const serial = ctx.currentSerial;
      // a call its client gave up is answered to nobody: what a person said is kept for the next
      if (!serial || callSignal()?.aborted) return [];
      const line = takeoverLine(ctx, serial);
      return [...(line ? [line] : []), ...noteLines(serial)];
    };
    try {
      const r = await op.handler(args);
      const said = lines();
      return said.length > 0 ? { ...r, blocks: [...r.blocks, ...text(said.join('\n'))] } : r;
    } catch (e) {
      const said = lines();
      if (said.length > 0 && e instanceof Error) e.message += `\n${said.join('\n')}`;
      throw e;
    }
  },
});
