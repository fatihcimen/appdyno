import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';
import { readState, safeName, writeState, writeWhole } from '../state.js';
import { figmaGiven, type FigmaWays } from './figma-given.js';
import { figmaDir, figmaToken, NEW_FIGMA_TOKEN, type FigmaScope } from './figma-token.js';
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

/** The picture Figma drew, fetched with no token: its link is not Figma's API. */
async function pictureOf(link: string, ways: FigmaWays) {
  try {
    const r = await (ways.fetch ?? globalThis.fetch)(link, {
      signal: AbortSignal.timeout(PICTURE_MS),
    });
    if (!r.ok) {
      await r.body?.cancel();
      note(r.status, `Figma's picture could not be fetched (${r.status})`);
      throw new DeviceError(
        'OFFLINE',
        `Figma's picture could not be fetched (${r.status})`,
        `try again, or ${asFile}`,
      );
    }
    const bytes = Buffer.from(await r.arrayBuffer());
    if (bytes.length > MOST_PICTURE_BYTES)
      throw new DeviceError(
        'INVALID_ARGUMENT',
        "Figma's picture of the frame is over 50 MB",
        asFile,
      );
    return bytes;
  } catch (e) {
    throw e instanceof DeviceError ? e : unreached();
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

/** Keeps a frame's nodes as its version's, in place of any version before. A cache not kept fails nothing. */
function keep(node: string, version: string, text: string) {
  const here = join(node, safeName(version));
  try {
    rmSync(node, { recursive: true, force: true });
    mkdirSync(here, { recursive: true, mode: 0o700 });
    writeWhole(join(here, 'nodes.json'), text);
  } catch {
    // asked again next time
  }
}

export type FigmaRead = {
  frame: DesignFrame;
  version: string;
  /** Read from what was kept of this version: no call but the file's meta. */
  cached: boolean;
  /** Figma's picture of the frame, kept beside its nodes, where a check asked for one before. */
  picture?: string;
};

/** The call a read makes with the saved token, once the file key and node id are checked. */
async function callerFor(key: string, nodeId: string) {
  if (!FILE_KEY.test(key) || !NODE_ID.test(nodeId))
    throw new DeviceError('INVALID_ARGUMENT', 'that is no Figma file key and node id');
  const token = await figmaToken().read();
  if (!token)
    throw new DeviceError('INVALID_ARGUMENT', 'no Figma token is saved', SAVE_FIGMA_TOKEN);
  return { call: caller(token, figmaGiven()), token };
}

/** The folder of a frame's nodes, and in it one of each version kept. */
const nodeDir = (key: string, nodeId: string) => join(framesDir(), safeName(key), safeName(nodeId));

/**
 * A frame of a Figma file, with the saved token: the file's meta first, for its version (Tier 3), and only where
 * nothing is kept for that file, node and version, its nodes (Tier 1), kept then. Its picture is asked apart, by
 * `figmaPicture`, where a check needs one.
 */
export async function readFigmaFrame(at: {
  fileKey: string;
  nodeId: string;
  url?: string;
}): Promise<FigmaRead> {
  const { fileKey: key, nodeId } = at;
  const { call } = await callerFor(key, nodeId);
  const version = versionOf(await jsonOf(await call(`/v1/files/${key}/meta`)));
  const kept = keptFrame(join(nodeDir(key, nodeId), safeName(version)), nodeId, at.url);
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
  keep(nodeDir(key, nodeId), version, text);
  note(200, `frame ${nodeId} of version ${version}, read`);
  return { frame, version, cached: false };
}

/**
 * Figma's picture of a frame read before, at `scale` (4 at most): its images call alone (Tier 1), never its nodes
 * again, and the picture kept beside them, where they are kept, for the next check of that version. A refusal is said
 * in its own words, and kept as Figma's last answer.
 */
export async function figmaPicture(
  at: { fileKey: string; nodeId: string },
  version: string,
  scale: number,
): Promise<Buffer> {
  const { fileKey: key, nodeId } = at;
  if (!VERSION.test(version))
    throw new DeviceError('INVALID_ARGUMENT', 'that is no version of a Figma file');
  const { call, token } = await callerFor(key, nodeId);
  const s = Number.isFinite(scale) ? Math.min(MOST_FIGMA_SCALE, Math.max(0.01, scale)) : 2;
  const query = { ids: nodeId, scale: String(Math.round(s * 100) / 100), format: 'png' };
  const drawn = await jsonOf(await call(`/v1/images/${key}`, query));
  const link = record(drawn.images)?.[nodeId];
  if (typeof link !== 'string' || !link.startsWith('https://')) {
    const said = quoted(drawn.err, token);
    const e = new DeviceError(
      'NOT_FOUND',
      `Figma drew no picture of node ${nodeId}${said ? `, "${said}"` : ''}`,
      asFile,
    );
    note(200, e.message);
    throw e;
  }
  const png = await pictureOf(link, figmaGiven());
  const here = join(nodeDir(key, nodeId), safeName(version));
  try {
    // beside its nodes alone: a picture of no kept frame is of no later read
    if (statSync(join(here, 'nodes.json'), { throwIfNoEntry: false }))
      writeFileSync(join(here, 'frame.png'), png, { mode: 0o600 });
  } catch {
    // asked again next time
  }
  note(200, `picture of frame ${nodeId} of version ${version}, drawn`);
  return png;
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

/**
 * What a person is told of Figma here: whether a token is saved and the scopes they said it has, which are unknown where
 * they said none, Figma's last answer, and the frames kept.
 */
export type FigmaStatus = {
  saved: boolean;
  scopes?: FigmaScope[];
  last?: FigmaAnswer;
  cache: { frames: number; bytes: number };
};

/** How Figma stands on this Mac, with nothing of the token in it. */
export async function figmaStatus(): Promise<FigmaStatus> {
  const token = figmaToken();
  const saved = await token.has();
  const scopes = saved ? token.scopes() : undefined;
  const last = lastFigmaAnswer();
  return { saved, ...(scopes && { scopes }), ...(last && { last }), cache: keptFigmaFrames() };
}
