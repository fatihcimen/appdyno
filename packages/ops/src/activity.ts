import {
  appendFileSync,
  closeSync,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  statSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { callClient, deviceStateFile, writeWhole } from '@appdyno/core';
import { AppDied } from './app-death.js';
import type { ServerContext } from './context.js';
import { redactLog } from './policy.js';
import { shownArgs } from './report-journal.js';
import type { Op, ToolResult } from './tool.js';
import { NOT_ACTIVITY } from './tool-kinds.js';

/** One call, for a person watching: no socket, across processes. */
export type ActivityLine = {
  at: number;
  tool: string;
  ms: number;
  ok: boolean;
  args: unknown;
  /** What it did, as the tool said it. */
  done?: string;
  /** Where it touched, as fractions of the screen. */
  touched?: { x: number; y: number };
  /** Who called, as a person knows it. */
  client?: string;
  /** A run a person started from the hub's window made it: no agent's, though it has no client to say so. */
  byPerson?: true;
  /** How a call that failed was refused: its code and hint, never its message, which may quote the screen. */
  code?: string;
  hint?: string;
  /** The app that ended under it, by its id: what it did was done, and is in `done` where the tool said it. */
  died?: string;
};

/** A session of hours stays small: past this the older half goes. */
const MAX_BYTES = 256 * 1024;

const fileOf = (serial: string) => deviceStateFile('activity', serial).replace(/\.json$/, '.jsonl');

export function appendActivity(serial: string, line: ActivityLine) {
  const file = fileOf(serial);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  appendFileSync(file, `${JSON.stringify(line)}\n`, { mode: 0o600 });
  const { size } = statSync(file);
  if (size <= MAX_BYTES) return;
  const text = readFileSync(file, 'utf8');
  // whole by a rename: a reader has the old file or the new, and by its being another file knows which
  writeWhole(file, text.slice(text.indexOf('\n', text.length / 2) + 1));
}

// one to a process: a client's actions run one at a time, and a touch on another device is told in no line of this one
let touched: { serial: string; x: number; y: number } | undefined;

/** The next line kept of this device says it touched here: only a step knows the point a ref came to. */
export const noteTouch = (serial: string, x: number, y: number) => {
  touched = { serial, x, y };
};

/** Each op's calls go in the file of the device they acted on; typed text by its length, secrets hidden. */
export function activityFor(ctx: ServerContext) {
  const clean = (s: string) => redactLog(ctx.policy, s);
  return (op: Op): Op =>
    NOT_ACTIVITY.has(op.name)
      ? op
      : {
          ...op,
          handler: async (args): Promise<ToolResult> => {
            const at = Date.now();
            const client = callClient();
            const note = (ok: boolean, done?: unknown, e?: unknown) => {
              const { code, hint } = (e ?? {}) as { code?: unknown; hint?: unknown };
              const serial = ctx.currentSerial;
              const here = touched?.serial === serial ? touched : undefined;
              if (serial)
                appendActivity(serial, {
                  at,
                  tool: op.name,
                  ms: Date.now() - at,
                  ok,
                  args: shownArgs(op, args, clean),
                  ...(typeof done === 'string' && { done }),
                  ...(here && { touched: { x: here.x, y: here.y } }),
                  ...(client
                    ? { client: ctx.person.clientNamed?.(client) ?? client }
                    : ctx.options.byPerson && { byPerson: true }),
                  ...(typeof code === 'string' && { code }),
                  ...(typeof hint === 'string' && { hint: clean(hint) }),
                  ...(e instanceof AppDied && e.app && { died: e.app }),
                });
              touched = undefined;
            };
            try {
              const out = await op.handler(args);
              note(true, (out.data as { done?: unknown } | undefined)?.done);
              return out;
            } catch (e) {
              note(false, e instanceof AppDied ? e.done : undefined, e);
              throw e;
            }
          },
        };
}

/** The lines that read as one, a line cut short by a write under way left out. */
const linesOf = (lines: string[]) =>
  lines.flatMap((l) => {
    try {
      return [JSON.parse(l) as ActivityLine];
    } catch {
      return [];
    }
  });

/** Which file is there now and how long it is, with its text from where `from` says for those: nothing where none is. */
function readFrom(file: string, from: (size: number, ino: number) => number) {
  let fd;
  try {
    fd = openSync(file, 'r');
    const { size, ino } = fstatSync(fd);
    const start = from(size, ino);
    const chunk = Buffer.alloc(size - start);
    readSync(fd, chunk, 0, chunk.length, start);
    return { size, ino, text: chunk.toString('utf8') };
  } catch {
    return { size: 0, ino: 0, text: '' };
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/**
 * The lines added since it began, for as long as it is called, each once. A file that shrank starts over. Another file
 * under the name is the newer half of the one before, which a rename put there, or a new one: it is read on from after
 * the last line this had, where it holds that line, and from its start where it does not.
 */
export function activityFollower(serial: string) {
  const file = fileOf(serial);
  let at = 0;
  let ino = 0;
  let partial = '';
  let last = '';
  const whole = (): string[] => {
    const now = readFrom(file, (size, its) => (its !== ino || size < at ? 0 : at));
    const { text } = now;
    const other = now.ino !== ino;
    ({ size: at, ino } = now);
    // with no file, nothing was had
    if (ino === 0) last = '';
    if (other) partial = '';
    const had = other && last !== '' ? `\n${text}`.lastIndexOf(`\n${last}\n`) : -1;
    const lines = (partial + (had < 0 ? text : text.slice(had + last.length + 1))).split('\n');
    partial = lines.pop() ?? '';
    last = lines.at(-1) ?? last;
    return lines;
  };
  // all that is there as it begins is behind it
  whole();
  return (): ActivityLine[] => linesOf(whole());
}

/** A device's calls from `since` on, oldest first: what a step's check reads was done, by whoever did it. */
export function activitySince(serial: string, since: number): ActivityLine[] {
  try {
    return linesOf(readFileSync(fileOf(serial), 'utf8').split('\n')).filter((l) => l.at >= since);
  } catch {
    return [];
  }
}
