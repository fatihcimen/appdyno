import {
  appendFileSync,
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { callClient, deviceStateFile } from '@appdyno/core';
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
  /** How a call that failed was refused: its code and hint, never its message, which may quote the screen. */
  code?: string;
  hint?: string;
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
  writeFileSync(file, text.slice(text.indexOf('\n', text.length / 2) + 1), { mode: 0o600 });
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
                  ...(client && { client: ctx.person.clientNamed?.(client) ?? client }),
                  ...(typeof code === 'string' && { code }),
                  ...(typeof hint === 'string' && { hint: clean(hint) }),
                });
              touched = undefined;
            };
            try {
              const out = await op.handler(args);
              note(true, (out.data as { done?: unknown } | undefined)?.done);
              return out;
            } catch (e) {
              note(false, undefined, e);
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

/** The lines added since it began, for as long as it is called: a file that shrank starts over. */
export function activityFollower(serial: string) {
  const file = fileOf(serial);
  const sizeOf = () => {
    try {
      return statSync(file).size;
    } catch {
      return 0;
    }
  };
  let at = sizeOf();
  let partial = '';
  return (): ActivityLine[] => {
    const size = sizeOf();
    if (size < at) at = 0;
    if (size === at) return [];
    const fd = openSync(file, 'r');
    const chunk = Buffer.alloc(size - at);
    readSync(fd, chunk, 0, chunk.length, at);
    closeSync(fd);
    at = size;
    const lines = (partial + chunk.toString('utf8')).split('\n');
    partial = lines.pop() ?? '';
    return linesOf(lines);
  };
}

/** A device's calls from `since` on, oldest first: what a step's check reads was done, by whoever did it. */
export function activitySince(serial: string, since: number): ActivityLine[] {
  try {
    return linesOf(readFileSync(fileOf(serial), 'utf8').split('\n')).filter((l) => l.at >= since);
  } catch {
    return [];
  }
}
