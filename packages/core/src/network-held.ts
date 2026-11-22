import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { sleep } from './call.js';
import type { NetworkFail } from './device-network.js';

/**
 * A request a rule holds, as its holder writes it in the capture's `held/` folder: the simulator's probe in the app, or
 * appdyno's proxy. Its request as it would go, and with `answer` its server's answer as the app would have it, each
 * with its body's text where it is text and within what a hold keeps. It holds real values: the folder is this user's
 * alone, and what an agent is told of it is cleaned.
 */
export type NetworkHeld = {
  key: string;
  /** Its number in its holder's log, and when the hold began and ends. */
  n: number;
  at: number;
  until: number;
  phase: 'request' | 'answer';
  rule?: string;
  request: HeldSide & { method: string; url: string };
  answer?: HeldSide & { status: number };
};

type HeldSide = { headers: Record<string, string>; body?: string; size: number };

/**
 * How a held request goes on, as the server writes it: each part that changed whole, the request's or the answer's by
 * which is held, or a failure in one of the ways a rule fails one; and what its log line says of it.
 */
export type HeldGo = {
  method?: string;
  url?: string;
  status?: number;
  headers?: Record<string, string>;
  body?: string;
  fail?: NetworkFail;
  said: string;
};

/** A held request's text bodies are kept to here, as a rule changes a body no longer. */
export const HELD_BODY_CAP = 4 * 1024 * 1024;

/** How often a holder looks for its request's way on. */
const LOOK_MS = 100;

/** How long the server waits for a holder to take what it wrote: one that does not, has died with its app. */
const TAKEN_MS = 3_000;

const heldDir = (dir: string) => join(dir, 'held');
const heldFile = (dir: string, key: string) => join(heldDir(dir), `${key}.json`);
const goFile = (dir: string, key: string) => join(heldDir(dir), `${key}.go.json`);

/** A key as a holder names one, `pid-n`: nothing that leaves the folder. */
const KEY = /^\d+-\d+$/;

const readJson = (file: string): unknown => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    // gone, or half written
    return undefined;
  }
};

/** What is held in a capture's folder now: what its time has passed by more than a look is its holder's, gone. */
export function listHeld(dir: string, now = Date.now()): NetworkHeld[] {
  let names: string[];
  try {
    names = readdirSync(heldDir(dir));
  } catch {
    return [];
  }
  return names
    .filter((f) => /^\d+-\d+\.json$/.test(f))
    .flatMap((f) => (readJson(join(heldDir(dir), f)) as NetworkHeld | undefined) ?? [])
    .filter((h) => h.until + TAKEN_MS > now)
    .sort((a, b) => a.at - b.at);
}

/** One held request by its key, as its holder wrote it; none where it is no longer held. */
export const heldOf = (dir: string, key: string) =>
  KEY.test(key) ? (readJson(heldFile(dir, key)) as NetworkHeld | undefined) : undefined;

/**
 * Lets a held request go, as `go` says: written once, whoever writes first, then waited for until its holder takes it.
 * `taken`: it went so; `late`: its holder let it go at its time first, or another let it go a moment before; `stuck`:
 * nothing took it, as its app has ended.
 */
export async function letGo(dir: string, key: string, go: HeldGo) {
  if (!KEY.test(key) || !existsSync(heldFile(dir, key))) return 'late' as const;
  const file = goFile(dir, key);
  try {
    writeFileSync(file, JSON.stringify(go), { mode: 0o600, flag: 'wx' });
  } catch {
    return 'late' as const;
  }
  const end = Date.now() + TAKEN_MS;
  while (Date.now() < end && existsSync(heldFile(dir, key))) await sleep(LOOK_MS / 2);
  const left = existsSync(file);
  rmSync(file, { force: true });
  if (!left) return 'taken' as const;
  return existsSync(heldFile(dir, key)) ? ('stuck' as const) : ('late' as const);
}

/**
 * A holder's side, as appdyno's proxy holds a request: its file written, then looked at until a way on comes, its time
 * passes, or `gone` says the app or the capture went. `said` is what its log line says of how it went on.
 */
export async function holdFor(
  dir: string,
  held: NetworkHeld,
  gone: () => string | undefined,
): Promise<{ go?: HeldGo; said: string }> {
  const file = heldFile(dir, held.key);
  try {
    mkdirSync(heldDir(dir), { recursive: true, mode: 0o700 });
    writeFileSync(`${file}.new`, JSON.stringify(held), { mode: 0o600 });
    renameSync(`${file}.new`, file);
  } catch {
    // no folder: the capture stopped as it began
    return { said: 'not held: the capture stopped' };
  }
  const take = () => {
    const go = readJson(goFile(dir, held.key)) as HeldGo | undefined;
    if (go) rmSync(goFile(dir, held.key), { force: true });
    return go;
  };
  for (;;) {
    const go = take();
    if (go) {
      rmSync(file, { force: true });
      return { go, said: go.said };
    }
    const why = gone();
    const late = Date.now() >= held.until;
    if (why || late) {
      rmSync(file, { force: true });
      // what the server wrote as it was let go at its time goes all the same
      const last = take();
      if (last) return { go: last, said: last.said };
      return {
        said:
          why ??
          `let go as it was after ${Math.round((held.until - held.at) / 1000)} s: no one let it go`,
      };
    }
    await sleep(LOOK_MS);
  }
}
