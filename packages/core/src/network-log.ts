import { existsSync } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import type {
  NetworkAnswer,
  NetworkEntry,
  NetworkHandle,
  NetworkMessage,
} from './device-network.js';
import { folderGone } from './network-watched.js';

/** A request as the log has it: with the file its headers and bodies are kept in, and its messages'. */
export type Probed = NetworkEntry & { detail?: string; said?: string };

type Line = Probed & {
  at: number;
  /** The app a process the probe went into runs, and that process. */
  loaded?: string;
  pid?: number;
  begin?: number;
  n?: number;
  unseen?: string;
  /** A message of the socket or stream of that number: which way, of what type. */
  msg?: number;
  /** The request of that number is a stream of events: its answer's headers said so, before any event came. */
  stream?: number;
  /** The request of that number is held, by its file `key` until `until`; or, with `let`, its hold ended so. */
  hold?: number;
  phase?: 'request' | 'answer';
  until?: number;
  key?: string;
  let?: string;
  dir?: NetworkMessage['dir'];
  type?: NetworkMessage['type'];
};

/** What a capture's log holds: its requests, what its app made that the probe cannot see, and the process it is of. */
export type Captured = {
  entries: Probed[];
  unseen?: Record<string, number>;
  pid?: number;
};

/** A message counted on its socket or stream, which tells its kind, and the file its text is kept in named. */
function counted(on: Probed, m: Line) {
  const was = on.messages ?? { in: 0, out: 0 };
  on.messages = {
    in: was.in + (m.dir === 'out' ? 0 : 1),
    out: was.out + (m.dir === 'out' ? 1 : 0),
    lastAt: new Date(m.at).toISOString(),
  };
  on.kind ??= m.type === 'event' ? 'sse' : 'ws';
  if (m.said) on.said = m.said;
}

/** A hold of a request as its line says: held now, by its file until its time, or ended, and how. */
function heldBy(on: Probed, e: Line) {
  if (e.let !== undefined) {
    on.holding = undefined;
    on.held = e.let;
  } else if (e.key !== undefined && e.until !== undefined) {
    // taken by its rule from its hold on, not only once it ends
    if (e.rule) on.rule = e.rule;
    on.holding = {
      at: e.phase === 'answer' ? 'answer' : 'request',
      until: new Date(e.until).toISOString(),
      key: e.key,
    };
  }
}

const parsed = (text: string) => {
  try {
    return text ? (JSON.parse(text) as Line) : undefined;
  } catch {
    // the last line, half written
    return undefined;
  }
};

/**
 * The requests of a log, taken line by line, each numbered as it starts: a request has a line when it starts and one
 * when it ends, by its number in its process, and one with no end yet is in flight. A line for a process the probe went
 * into is no request: what the process before it left under way ended with it.
 */
class Lines {
  private readonly out: (Probed & { began?: number })[] = [];
  private open = new Map<number, Probed>();
  /** And those ended, by their number: a hold's last line may come after its request's, as its app gave up on it. */
  private closed = new Map<number, Probed>();
  private readonly unseen: Record<string, number> = {};
  private pid: number | undefined;

  take(e: Line) {
    // what the probe cannot see is counted apart, and is no request
    if (e.unseen !== undefined) this.unseen[e.unseen] = (this.unseen[e.unseen] ?? 0) + 1;
    // a message is its socket's or stream's, which has not ended
    else if (e.msg !== undefined) {
      const on = this.open.get(e.msg);
      if (on) counted(on, e);
    } else if (e.stream !== undefined) {
      const on = this.open.get(e.stream);
      if (on) {
        on.kind ??= 'sse';
        on.messages ??= { in: 0, out: 0 };
      }
    } else if (e.hold !== undefined) {
      const ended = e.let === undefined ? undefined : this.closed.get(e.hold);
      const on = this.open.get(e.hold) ?? ended;
      if (on) heldBy(on, e);
    } else if (e.loaded !== undefined) this.loaded(e.pid);
    else if (e.begin !== undefined) this.begun(e, e.begin);
    else this.ended(e);
  }

  private loaded(pid: number | undefined) {
    for (const left of this.open.values())
      Object.assign(left, {
        inFlight: undefined,
        holding: undefined,
        error: 'the app ended before it did',
      });
    this.open = new Map();
    this.closed = new Map();
    this.pid = pid;
  }

  private begun({ begin: _, ...start }: Line, begin: number) {
    const at = new Date(start.at).toISOString();
    const entry = { ...start, id: this.out.length, at, inFlight: true, began: start.at };
    this.out.push(entry);
    this.open.set(begin, entry);
  }

  private ended({ n, ...end }: Line) {
    const done = { ...end, at: new Date(end.at).toISOString(), ms: Math.round(end.ms ?? 0) };
    const begun = n === undefined ? undefined : this.open.get(n);
    if (begun && n !== undefined) {
      this.open.delete(n);
      this.closed.set(n, begun);
      Object.assign(begun, done, { inFlight: undefined, holding: undefined });
    } else this.out.push({ ...done, id: this.out.length });
  }

  /** All of it as it stands at `now`, which says how long what is under way has been: a list of the reader's own. */
  read(now: number): Captured {
    const { pid, unseen } = this;
    return {
      entries: this.out.map(({ inFlight, holding, began, ...e }) => ({
        ...e,
        // one its process left under way was as long as it had been
        ...(e.ms === undefined &&
          began !== undefined && { ms: Math.max(0, Math.round(now - began)) }),
        ...(inFlight && { inFlight }),
        ...(holding && { holding }),
      })),
      ...(Object.keys(unseen).length > 0 && { unseen: { ...unseen } }),
      ...(pid !== undefined && { pid }),
    };
  }
}

function linesOf(text: string) {
  const all = new Lines();
  for (const l of text.split('\n')) {
    const e = parsed(l);
    if (e) all.take(e);
  }
  return all;
}

/** The requests of a log's text, as `readCaptured` reads them of its file. */
export const probeEntries = (text: string, now = Date.now()) => linesOf(text).read(now).entries;

/** What a log's text says the app made that the probe cannot see, each kind counted; nothing where it made none. */
export function probeUnseen(text: string): { unseen?: Record<string, number> } {
  const { unseen } = linesOf(text).read(0);
  return unseen ? { unseen } : {};
}

/** A folder gone or a file of it that cannot be read: refused, as what was not read, taken for nothing, would pass what no one checked. */
function unreadFile(dir: string, e: unknown): undefined {
  const gone = (e as NodeJS.ErrnoException).code === 'ENOENT';
  if (gone && existsSync(dir)) return undefined;
  throw new DeviceError(
    'NOT_FOUND',
    gone ? `the capture's folder is gone: ${dir}` : (e as Error).message,
  );
}

/** A file of a capture's folder `dir`: none, in the folder, is nothing kept yet. */
export const folderFile = (dir: string, file: string) =>
  readFile(file, 'utf8').catch((e: unknown) => unreadFile(dir, e));

const NEWLINE = 0x0a;
/** How much of what was read last is looked at again, to tell the log from another written in its place. */
const SEAM = 64;

/**
 * A log read as it grows: a read takes what came since the last alone, as a capture of thousands is read again with
 * each request that comes and after each action.
 */
class Log {
  private lines = new Lines();
  private at = 0;
  private seam = Buffer.alloc(0);
  private turn: Promise<unknown> = Promise.resolve();

  constructor(private readonly file: string) {}

  /** What it holds now; reads made at once take their turn, each with what the last left. */
  read(now: number | undefined): Promise<Captured> {
    const mine = this.turn.then(async () => {
      await this.more();
      return this.lines.read(now ?? Date.now());
    });
    this.turn = mine.catch(() => undefined);
    return mine;
  }

  private async more() {
    const f = await open(this.file).catch((e: unknown) => unreadFile(dirname(this.file), e));
    if (!f) {
      this.anew();
      return;
    }
    try {
      const { size } = await f.stat();
      const from = this.at - this.seam.length;
      const came = size < this.at ? undefined : await bytes(f, from, size - from);
      if (came?.subarray(0, this.seam.length).equals(this.seam)) this.take(came);
      else {
        this.anew();
        this.take(await bytes(f, 0, size));
      }
    } catch (e) {
      this.anew();
      unreadFile(dirname(this.file), e);
    } finally {
      await f.close();
    }
  }

  private anew() {
    this.lines = new Lines();
    this.at = 0;
    this.seam = Buffer.alloc(0);
  }

  /** The seam, and what came after it: each whole line, and the last where all of it is there, with no end yet. */
  private take(came: Buffer) {
    const start = this.seam.length;
    const last = came.lastIndexOf(NEWLINE) + 1;
    const whole = Math.max(start, last);
    for (const l of came.toString('utf8', start, whole).split('\n')) {
      const e = parsed(l);
      if (e) this.lines.take(e);
    }
    const rest = whole < came.length ? parsed(came.toString('utf8', whole)) : undefined;
    if (rest) this.lines.take(rest);
    const read = rest ? came.length : whole;
    this.at += read - start;
    this.seam = Buffer.from(came.subarray(Math.max(0, read - SEAM), read));
  }
}

/** The bytes of an open file from `from`, as many as it has of `length`. */
async function bytes(f: Awaited<ReturnType<typeof open>>, from: number, length: number) {
  const all = Buffer.alloc(length);
  let got = 0;
  while (got < length) {
    const { bytesRead } = await f.read(all, got, length - got, from + got);
    if (bytesRead === 0) break;
    got += bytesRead;
  }
  return all.subarray(0, got);
}

/** The logs this process reads, by their file: those of its captures that run. */
const logs = new Map<string, Log>();
/** The most logs kept as read: the one read longest ago goes, and would be read whole again. */
const LOGS = 8;

/**
 * What a capture's log holds, as the simulator's probe, appdyno's proxy and a trace's reader write it: none yet, in the
 * capture's folder, is no request yet. A folder gone or a log that cannot be read is refused, as a list read as empty
 * would pass what no one checked.
 */
export function readCaptured(h: NetworkHandle, now?: number): Promise<Captured> {
  const file = String(h.log);
  const log = logs.get(file) ?? new Log(file);
  logs.delete(file);
  logs.set(file, log);
  for (const old of logs.keys()) if (logs.size > LOGS) logs.delete(old);
  return log.read(now);
}

/** A capture's folder gone, with all that was read of it; one a window reads is left to that window (`leftFolder`). */
export function endFolder(h: NetworkHandle) {
  logs.delete(String(h.log));
  folderGone(String(h.dir));
}

/** What a stop answers where it could not read the log: no list, and why, said once all it took back is back. */
export const unreadLog = (e: unknown): NetworkAnswer => ({
  entries: [],
  unread: e instanceof Error ? e.message : String(e),
});
