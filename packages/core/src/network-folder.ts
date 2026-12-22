import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import type {
  NetworkAnswer,
  NetworkControl,
  NetworkDetail,
  NetworkEntry,
  NetworkHandle,
  NetworkMessage,
} from './device-network.js';
import { protoDetail, type KeptDetail } from './proto-body.js';
import { stateDir } from './state.js';

/**
 * A capture's own folder, as the simulator's probe and appdyno's proxy both keep one: `log.jsonl`, `bodies/` and
 * `control.json`, all gone with it. The handle names the folder and its log.
 */
export function captureFolder(root = stateDir()) {
  const dir = join(root, 'network', randomBytes(4).toString('hex'));
  mkdirSync(join(dir, 'bodies'), { recursive: true, mode: 0o700 });
  return { dir, log: join(dir, 'log.jsonl') };
}

/** What a capture does from now on, written beside and then moved into place: it is read whole or not at all. */
export function writeControl(dir: string, control: NetworkControl) {
  const file = join(dir, 'control.json');
  writeFileSync(`${file}.new`, JSON.stringify(control), { mode: 0o600 });
  renameSync(`${file}.new`, file);
}

/**
 * A file of a capture's folder `dir`: none, in the folder, is nothing kept yet. A folder gone or a file that cannot be
 * read is refused, as what was not read, taken for nothing, would pass what no one checked.
 */
const folderFile = (dir: string, file: string) =>
  readFile(file, 'utf8').catch((e: unknown) => {
    const gone = (e as NodeJS.ErrnoException).code === 'ENOENT';
    if (gone && existsSync(dir)) return undefined;
    throw new DeviceError(
      'NOT_FOUND',
      gone ? `the capture's folder is gone: ${dir}` : (e as Error).message,
    );
  });

/**
 * A capture's log, as the simulator's probe and appdyno's proxy write it: none yet, in the capture's folder, is no
 * request yet. A folder gone or a log that cannot be read is refused, as a list read as empty would pass what no one
 * checked.
 */
export const readLog = async (h: NetworkHandle) =>
  (await folderFile(dirname(String(h.log)), String(h.log))) ?? '';

/** What a stop answers where it could not read the log: no list, and why, said once all it took back is back. */
export const unreadLog = (e: unknown): NetworkAnswer => ({
  entries: [],
  unread: e instanceof Error ? e.message : String(e),
});

/** The most messages of one socket or stream a detail gives: its latest. */
const MESSAGES_KEPT = 200;

/**
 * A file of the capture's own making in its `bodies` folder, by a name a line gave: nothing that leaves the folder. One
 * that cannot be read is refused, as a body taken for none would pass a check that it never holds a word.
 */
const bodiesFile = (h: NetworkHandle, name: string | undefined, suffix: string) =>
  name && /^[\d-]+$/.test(name)
    ? folderFile(String(h.dir), join(String(h.dir), 'bodies', `${name}${suffix}`))
    : Promise.resolve(undefined);

/** How many requests' files a read of many has open at once: a capture of thousands would open them all. */
const READ_AT_ONCE = 8;

/**
 * Many requests' headers and bodies at once, their log read once for all of them, as `folderDetail` gives each; a
 * request with nothing kept is not in the map.
 */
export async function folderDetails(
  h: NetworkHandle,
  ids: number[],
): Promise<Map<number, NetworkDetail>> {
  if (ids.length === 0) return new Map<number, NetworkDetail>();
  const byId = new Map(probeEntries(await readLog(h)).map((e) => [e.id, e]));
  const got = new Map<number, NetworkDetail>();
  const left = [...ids];
  const reader = async () => {
    while (left.length > 0) {
      const id = Number(left.shift());
      const d = await keptDetail(h, byId.get(id));
      if (d) got.set(id, d);
    }
  };
  await Promise.all(Array.from({ length: Math.min(READ_AT_ONCE, ids.length) }, reader));
  return got;
}

/**
 * One request's headers and bodies, as its last line names the file they were kept in, a protobuf body as the rows
 * its bytes print to; and a socket's or a stream's last messages, as its message lines name theirs, there before it
 * ends.
 */
export const folderDetail = async (h: NetworkHandle, id: number) =>
  (await folderDetails(h, [id])).get(id);

/** What the files a request's lines name hold of it. */
async function keptDetail(
  h: NetworkHandle,
  e: Probed | undefined,
): Promise<NetworkDetail | undefined> {
  const [text, said] = await Promise.all([
    bodiesFile(h, e?.detail, '.json'),
    bodiesFile(h, e?.said, '.messages.jsonl'),
  ]);
  const messages = (said ?? '')
    .split('\n')
    .flatMap((l) => {
      try {
        const m = JSON.parse(l) as Omit<NetworkMessage, 'at'> & { at: number };
        return [{ ...m, at: new Date(m.at).toISOString() }];
      } catch {
        // empty, or the last line half written
        return [];
      }
    })
    .slice(-MESSAGES_KEPT);
  const told = messages.length > 0 ? { messages } : {};
  if (text !== undefined)
    return {
      ...protoDetail(JSON.parse(text) as KeptDetail, e?.at ?? new Date(0).toISOString()),
      ...told,
    };
  return messages.length > 0 ? { requestHeaders: {}, responseHeaders: {}, messages } : undefined;
}

type Probed = NetworkEntry & { detail?: string; said?: string };
type Line = Probed & {
  at: number;
  loaded?: string;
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

/** What the probe's log says the app made that the probe cannot see, each kind counted; nothing where it made none. */
export function probeUnseen(text: string): { unseen?: Record<string, number> } {
  const unseen: Record<string, number> = {};
  for (const [, kind] of text.matchAll(/^\{"unseen":"(\w+)"\}$/gm))
    unseen[String(kind)] = (unseen[String(kind)] ?? 0) + 1;
  return Object.keys(unseen).length > 0 ? { unseen } : {};
}

/**
 * The requests of the probe's log, each numbered as it starts: a request has a line when it starts and one when it
 * ends, by its number in its process, and one with no end yet is in flight. A line for a process the probe went into
 * is no request: what the process before it left under way ended with it.
 */
export function probeEntries(text: string, now = Date.now()): Probed[] {
  const out: Probed[] = [];
  let open = new Map<number, Probed>();
  /** And those ended, by their number: a hold's last line may come after its request's, as its app gave up on it. */
  let closed = new Map<number, Probed>();
  for (const l of text.split('\n')) {
    let e: Line;
    try {
      e = JSON.parse(l) as Line;
    } catch {
      // empty, or the last line half written
      continue;
    }
    // what the probe cannot see is counted apart, and is no request
    if (e.unseen !== undefined) continue;
    // a message is its socket's or stream's, which has not ended
    if (e.msg !== undefined) {
      const on = open.get(e.msg);
      if (on) counted(on, e);
      continue;
    }
    if (e.stream !== undefined) {
      const on = open.get(e.stream);
      if (on) {
        on.kind ??= 'sse';
        on.messages ??= { in: 0, out: 0 };
      }
      continue;
    }
    if (e.hold !== undefined) {
      const on = open.get(e.hold) ?? (e.let === undefined ? undefined : closed.get(e.hold));
      if (on) heldBy(on, e);
      continue;
    }
    if (e.loaded !== undefined) {
      for (const left of open.values())
        Object.assign(left, {
          inFlight: undefined,
          holding: undefined,
          error: 'the app ended before it did',
        });
      open = new Map();
      closed = new Map();
    } else if (e.begin !== undefined) {
      const { begin, ...start } = e;
      const entry: Probed = {
        ...start,
        id: out.length,
        at: new Date(e.at).toISOString(),
        ms: Math.max(0, Math.round(now - e.at)),
        inFlight: true,
      };
      out.push(entry);
      open.set(begin, entry);
    } else {
      const { n, ...end } = e;
      const done = { ...end, at: new Date(e.at).toISOString(), ms: Math.round(e.ms ?? 0) };
      const begun = n === undefined ? undefined : open.get(n);
      if (begun && n !== undefined) {
        open.delete(n);
        closed.set(n, begun);
        Object.assign(begun, done, { inFlight: undefined, holding: undefined });
      } else out.push({ ...done, id: out.length });
    }
  }
  return out.map(({ inFlight, holding, ...e }) => ({
    ...e,
    ...(inFlight && { inFlight }),
    ...(holding && { holding }),
  }));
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
