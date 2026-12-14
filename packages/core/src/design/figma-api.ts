import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { safeName, writeWhole } from '../state.js';
import {
  asFile,
  figmaCaller,
  jsonOf,
  lastFigmaAnswer,
  noteFigmaAnswer,
  quoted,
  record,
  unreached,
  type FigmaAnswer,
  type Json,
} from './figma-call.js';
import { figmaGiven, type FigmaWays } from './figma-given.js';
import { figmaDir, figmaToken, type FigmaScope } from './figma-token.js';
import { type DesignFrame, frameOfJson } from './frame.js';

export type { FigmaAnswer } from './figma-call.js';

/** Figma draws a frame's picture at 4 times its size at most. */
export const MOST_FIGMA_SCALE = 4;
/** A frame's nodes larger than this are a page's, where one frame was meant. */
const MOST_NODES_BYTES = 20_000_000;
const MOST_PICTURE_BYTES = 50_000_000;
const PICTURE_MS = 60_000;

const VERSION = /^[\w.:-]{1,64}$/;

/** Each frame read, by its file, node and version. */
const framesDir = () => join(figmaDir(), 'frames');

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
      noteFigmaAnswer(r.status, `Figma's picture could not be fetched (${r.status})`);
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
  const { call } = await figmaCaller(key, nodeId);
  const version = versionOf(await jsonOf(await call(`/v1/files/${key}/meta`)));
  const kept = keptFrame(join(nodeDir(key, nodeId), safeName(version)), nodeId, at.url);
  if (kept) {
    noteFigmaAnswer(200, `frame ${nodeId} of version ${version}, kept from before`);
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
  noteFigmaAnswer(200, `frame ${nodeId} of version ${version}, read`);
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
  const { call, token } = await figmaCaller(key, nodeId);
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
    noteFigmaAnswer(200, e.message);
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
  noteFigmaAnswer(200, `picture of frame ${nodeId} of version ${version}, drawn`);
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
