import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';
import { readState, safeName, stateDir, writeState, writeWhole } from '../state.js';
import { figmaGiven, type FigmaWays } from './figma-given.js';
import { figmaToken, NEW_FIGMA_TOKEN } from './figma-token.js';
import { type DesignFrame, frameOfJson } from './frame.js';

/** The one place the token is sent: Figma's API, on a path built from a parsed file key and node id. */
const API = 'https://api.figma.com';
/** Figma draws a frame's picture at 4 times its size at most. */
export const MOST_FIGMA_SCALE = 4;
/** A wait Figma asks for under this many seconds is waited, and the call made once more; a longer one is said. */
const SHORT_WAIT_S = 10;
/** A frame's nodes larger than this are a page's, where one frame was meant. */
const MOST_NODES_BYTES = 20_000_000;
const MOST_PICTURE_BYTES = 50_000_000;
const CALL_MS = 30_000;
const PICTURE_MS = 60_000;

const FILE_KEY = /^[A-Za-z0-9]{8,64}$/;
const NODE_ID = /^[\w:;]{1,200}$/;
const VERSION = /^[\w.:-]{1,64}$/;

/** What a missing or refused token is answered with: how to make a new one, and how to do without. */
export const SAVE_FIGMA_TOKEN = `save one with appdyno figma token, which reads it from standard input (${NEW_FIGMA_TOKEN}), or give the path of a file that holds the frame`;

/** Where Figma's answers are kept: the last of them, and each frame read, by its file, node and version. */
export const figmaDir = () => join(stateDir(), 'figma');
const framesDir = () => join(figmaDir(), 'frames');
const lastFile = () => join(figmaDir(), 'last.json');

const Last = z
  .object({ at: z.number(), status: z.number().int(), said: z.string().max(500) })
  .strict();
/** Figma's last answer: its status, 0 where it could not be reached, and what was said of it. */
export type FigmaAnswer = z.infer<typeof Last>;

/** What Figma answered last, kept with no token in it. */
export const lastFigmaAnswer = () => readState(lastFile(), Last);

function note(status: number, said: string) {
  try {
    writeState(lastFile(), { at: Date.now(), status, said: said.slice(0, 500) });
  } catch {
    // a note not kept is no failure of the read
  }
}

type Json = Record<string, unknown>;
const record = (v: unknown): Json | undefined =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Json) : undefined;

/** Figma's own words, as a refusal quotes them: one short line, with neither the token nor anything of its shape. */
const quoted = (s: unknown, token: string) =>
  typeof s === 'string'
    ? s
        .split(token)
        .join('•••')
        .replace(/figd_[\w-]+/g, '•••')
        .replace(/\p{Cc}+/gu, ' ')
        .trim()
        .slice(0, 120)
    : '';

/** A wait in words, rounded up: `40 seconds`, `3 minutes`, `2 days`. */
export function waitWords(seconds: number) {
  const [n, unit] =
    seconds < 60
      ? [seconds, 'second']
      : seconds < 3_600
        ? [seconds / 60, 'minute']
        : seconds < 86_400
          ? [seconds / 3_600, 'hour']
          : [seconds / 86_400, 'day'];
  const whole = Math.max(1, Math.ceil(n));
  return `${whole} ${unit}${whole === 1 ? '' : 's'}`;
}

/** `Retry-After` in seconds, where it is a count of them. */
function retryAfter(headers: Headers) {
  const said = headers.get('retry-after')?.trim();
  return said && /^\d{1,9}$/.test(said) ? Number(said) : undefined;
}

const asFile = "give check_screen the frame as a file: its nodes JSON or get_metadata's XML";

/** Which of a token's faults Figma's words name, else what the status may mean. */
function faultOf(status: number, said: string) {
  if (/expired/i.test(said)) return 'it has expired';
  if (/revoked/i.test(said)) return 'it was revoked';
  if (/scope/i.test(said)) return 'it lacks a scope it needs';
  return status === 401
    ? 'it is expired, revoked or no token'
    : 'it is expired, revoked, lacks a scope, or its account cannot open this file';
}

/** A refusal in words of its own, for a call Figma did not answer with what was asked. Nothing is tried again. */
function refusal(status: number, headers: Headers, said: string): DeviceError {
  const quote = said ? `, "${said}"` : '';
  if (status === 401 || status === 403)
    return new DeviceError(
      'PERMISSION_REQUIRED',
      `Figma refused the saved token (${status}${quote}): ${faultOf(status, said)}`,
      `make a new one in ${NEW_FIGMA_TOKEN}; save it with appdyno figma token`,
    );
  if (status === 429) {
    const after = retryAfter(headers);
    const low = headers.get('x-figma-rate-limit-type')?.toLowerCase() === 'low';
    return new DeviceError(
      'OFFLINE',
      `Figma limits this token's reads: try again in ${after === undefined ? 'a while' : waitWords(after)}${
        low
          ? ". This seat allows only a few file reads a month; a file has no such limit, an export or an agent's own Figma tool"
          : ''
      }`,
      `or ${asFile}`,
    );
  }
  if (status === 404)
    return new DeviceError(
      'NOT_FOUND',
      `Figma has no such file for this token${quote}`,
      "copy the frame's link again, from a file the token's account can open",
    );
  return new DeviceError('OFFLINE', `Figma answered ${status}${quote}`, `try again, or ${asFile}`);
}

/** What a refusal's body says, as Figma writes it: `err`, or `message`. */
async function errorOf(r: Response) {
  try {
    const body = record(JSON.parse(await r.text()));
    return body?.err ?? body?.message;
  } catch {
    return undefined;
  }
}

type Call = (path: string, query?: Record<string, string>) => Promise<Response>;

/** A call that did not reach Figma, or an answer cut off: in words of its own, as what failed may hold the header. */
function unreached() {
  note(0, 'Figma could not be reached');
  return new DeviceError(
    'OFFLINE',
    'Figma could not be reached',
    `check the network, or ${asFile}`,
  );
}

/**
 * A call of Figma's API with the token in its header, and no redirect followed: a header goes where a redirect sends
 * it. A 429 with a wait under 10 s is waited and called once more; any other refusal is said, and kept as the last
 * answer.
 */
function caller(token: string, ways: FigmaWays): Call {
  const fetch = ways.fetch ?? globalThis.fetch;
  const wait = ways.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const once = async (url: string) => {
    try {
      return await fetch(url, {
        headers: { 'X-Figma-Token': token },
        redirect: 'error',
        signal: AbortSignal.timeout(CALL_MS),
      });
    } catch {
      throw unreached();
    }
  };
  return async (path, query = {}) => {
    const url = new URL(path, API);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    let r = await once(url.toString());
    const after = retryAfter(r.headers);
    if (r.status === 429 && after !== undefined && after < SHORT_WAIT_S) {
      await r.body?.cancel();
      await wait(after * 1_000);
      r = await once(url.toString());
    }
    if (r.ok) return r;
    const e = refusal(r.status, r.headers, quoted(await errorOf(r), token));
    note(r.status, e.message);
    throw e;
  };
}

const jsonOf = async (r: Response) => {
  try {
    return record(await r.json()) ?? {};
  } catch {
    return {};
  }
};

/** The file's version, as its meta answer gives it, under `file` or on its own. */
function versionOf(meta: Json) {
  const v = record(meta.file)?.version ?? meta.version;
  const version = typeof v === 'number' ? String(v) : v;
  if (typeof version !== 'string' || !VERSION.test(version))
    throw new DeviceError('UNSUPPORTED', "Figma's answer of the file gave no version", asFile);
  return version;
}

/** The picture Figma drew, fetched with no token: its link is not Figma's API. None where it drew none. */
async function pictureOf(link: unknown, ways: FigmaWays) {
  if (typeof link !== 'string' || !link.startsWith('https://')) return undefined;
  try {
    const r = await (ways.fetch ?? globalThis.fetch)(link, {
      signal: AbortSignal.timeout(PICTURE_MS),
    });
    const bytes = r.ok ? Buffer.from(await r.arrayBuffer()) : undefined;
    return bytes && bytes.length <= MOST_PICTURE_BYTES ? bytes : undefined;
  } catch {
    return undefined;
  }
}

/** A frame read before, from the folder of its version; none where it is not whole there. */
function keptFrame(here: string, nodeId: string, url?: string) {
  try {
    const frame = frameOfJson(
      JSON.parse(readFileSync(join(here, 'nodes.json'), 'utf8')),
      nodeId,
      url,
    );
    const png = join(here, 'frame.png');
    return { frame, ...(statSync(png, { throwIfNoEntry: false }) && { picture: png }) };
  } catch {
    return undefined;
  }
}

/** Keeps a frame's nodes and picture as its version's, in place of any version before. A cache not kept fails nothing. */
function keep(node: string, version: string, text: string, png: Buffer | undefined) {
  const here = join(node, safeName(version));
  try {
    rmSync(node, { recursive: true, force: true });
    mkdirSync(here, { recursive: true, mode: 0o700 });
    if (png) writeFileSync(join(here, 'frame.png'), png, { mode: 0o600 });
    // last: the nodes are there only once all is
    writeWhole(join(here, 'nodes.json'), text);
    return png ? join(here, 'frame.png') : undefined;
  } catch {
    return undefined;
  }
}

export type FigmaRead = {
  frame: DesignFrame;
  version: string;
  /** Read from what was kept of this version: no call but the file's meta. */
  cached: boolean;
  /** Figma's picture of the frame, kept beside its nodes, where it drew one. */
  picture?: string;
};

/**
 * A frame of a Figma file, with the saved token: the file's meta first, for its version (Tier 3), and only where
 * nothing is kept for that file, node and version, its nodes and its picture at `scale` (Tier 1 both), kept then.
 */
export async function readFigmaFrame(
  at: { fileKey: string; nodeId: string; url?: string },
  scale = 2,
): Promise<FigmaRead> {
  const { fileKey: key, nodeId } = at;
  if (!FILE_KEY.test(key) || !NODE_ID.test(nodeId))
    throw new DeviceError('INVALID_ARGUMENT', 'that is no Figma file key and node id');
  const token = await figmaToken().read();
  if (!token)
    throw new DeviceError('INVALID_ARGUMENT', 'no Figma token is saved', SAVE_FIGMA_TOKEN);
  const ways = figmaGiven();
  const call = caller(token, ways);
  const version = versionOf(await jsonOf(await call(`/v1/files/${key}/meta`)));
  const node = join(framesDir(), safeName(key), safeName(nodeId));
  const kept = keptFrame(join(node, safeName(version)), nodeId, at.url);
  if (kept) {
    note(200, `frame ${nodeId} of version ${version}, kept from before`);
    return { ...kept, version, cached: true };
  }
  const text = await (await call(`/v1/files/${key}/nodes`, { ids: nodeId })).text().catch(() => {
    throw unreached();
  });
  if (text.length > MOST_NODES_BYTES)
    throw new DeviceError('INVALID_ARGUMENT', `node ${nodeId} is over 20 MB: give one frame`);
  let nodes: unknown;
  try {
    nodes = JSON.parse(text);
  } catch {
    throw new DeviceError('UNSUPPORTED', "Figma's nodes answer is no JSON", asFile);
  }
  // Figma's word for a node the file does not hold, or no longer does
  if (record(record(nodes)?.nodes)?.[nodeId] === null)
    throw new DeviceError(
      'NOT_FOUND',
      `the file has no node ${nodeId}`,
      "copy the frame's link again: the frame may have been deleted",
    );
  const frame = frameOfJson(nodes, nodeId, at.url);
  const s = Number.isFinite(scale) ? Math.min(MOST_FIGMA_SCALE, Math.max(0.01, scale)) : 2;
  const query = { ids: nodeId, scale: String(Math.round(s * 100) / 100), format: 'png' };
  // the picture is for a person's compare, which the check does not need: Figma refusing it leaves the frame read and
  // kept, and its refusal as Figma's last answer
  const drawn = await call(`/v1/images/${key}`, query).then(jsonOf, () => undefined);
  const png = await pictureOf(record(drawn?.images)?.[nodeId], ways);
  const picture = keep(node, version, text, png);
  if (drawn)
    note(200, `frame ${nodeId} of version ${version}, read${png ? '' : ', with no picture'}`);
  return { frame, version, cached: false, ...(picture && { picture }) };
}

/** The frames kept, and their bytes on disk. */
export function keptFigmaFrames() {
  let frames = 0;
  let bytes = 0;
  const walk = (dir: string) => {
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      const path = join(dir, name);
      const stat = statSync(path, { throwIfNoEntry: false });
      if (stat?.isDirectory()) walk(path);
      else if (stat) {
        bytes += stat.size;
        if (name === 'nodes.json') frames += 1;
      }
    }
  };
  walk(framesDir());
  return { frames, bytes };
}

/** Deletes every frame kept; what there was. */
export function forgetFigmaFrames() {
  const was = keptFigmaFrames();
  rmSync(framesDir(), { recursive: true, force: true });
  return was;
}
