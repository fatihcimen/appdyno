import { randomBytes } from 'node:crypto';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  NetworkControl,
  NetworkDetail,
  NetworkHandle,
  NetworkMessage,
} from './device-network.js';
import { folderFile, readCaptured, type Probed } from './network-log.js';
import { sweepLeft } from './network-watched.js';
import { protoDetail, type KeptDetail } from './proto-body.js';
import { stateDir } from './state.js';

/**
 * A capture's own folder, as the simulator's probe and appdyno's proxy both keep one: `log.jsonl`, `bodies/` and
 * `control.json`, all gone with it. The handle names the folder and its log.
 */
export function captureFolder(root = stateDir()) {
  sweepLeft(join(root, 'network'));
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
  // a request's number is its place in the list
  const { entries } = await readCaptured(h);
  const got = new Map<number, NetworkDetail>();
  const left = [...ids];
  const reader = async () => {
    while (left.length > 0) {
      const id = Number(left.shift());
      const d = await keptDetail(h, entries[id]);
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
