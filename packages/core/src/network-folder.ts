import { randomBytes } from 'node:crypto';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
  NetworkControl,
  NetworkDetail,
  NetworkEntry,
  NetworkHandle,
} from './device-network.js';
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

/** One request's headers and bodies, as its last line names the file they were kept in. */
export async function folderDetail(
  h: NetworkHandle,
  id: number,
): Promise<NetworkDetail | undefined> {
  const name = probeEntries(await readFile(String(h.log), 'utf8').catch(() => '')).find(
    (e) => e.id === id,
  )?.detail;
  // a name of the capture's own making, and nothing that leaves the folder
  if (!name || !/^[\d-]+$/.test(name)) return undefined;
  const text = await readFile(join(String(h.dir), 'bodies', `${name}.json`), 'utf8').catch(
    () => undefined,
  );
  return text === undefined ? undefined : (JSON.parse(text) as NetworkDetail);
}

type Probed = NetworkEntry & { detail?: string };
type Line = Probed & {
  at: number;
  loaded?: string;
  begin?: number;
  n?: number;
  unseen?: string;
};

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
    if (e.loaded !== undefined) {
      for (const left of open.values())
        Object.assign(left, { inFlight: undefined, error: 'the app ended before it did' });
      open = new Map();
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
        Object.assign(begun, done, { inFlight: undefined });
      } else out.push({ ...done, id: out.length });
    }
  }
  return out.map(({ inFlight, ...e }) => (inFlight ? { ...e, inFlight } : e));
}
