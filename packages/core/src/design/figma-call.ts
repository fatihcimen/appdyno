import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';
import { readState, writeState } from '../state.js';
import { figmaGiven, type FigmaWays } from './figma-given.js';
import { figmaDir, figmaToken, NEW_FIGMA_TOKEN } from './figma-token.js';

/** The one place the token is sent: Figma's API, on a path built from a parsed file key and node id. */
const API = 'https://api.figma.com';
/** A wait Figma asks for under this many seconds is waited, and the call made once more; a longer one is said. */
const SHORT_WAIT_S = 10;
const CALL_MS = 30_000;

const FILE_KEY = /^[A-Za-z0-9]{8,64}$/;
const NODE_ID = /^[\w:;]{1,200}$/;

/** What a missing or refused token is answered with: how to make a new one, and how to do without. */
export const SAVE_FIGMA_TOKEN = `save one with appdyno figma token, which reads it from standard input (${NEW_FIGMA_TOKEN}), or give the path of a file that holds the frame`;

const lastFile = () => join(figmaDir(), 'last.json');

const Last = z
  .object({ at: z.number(), status: z.number().int(), said: z.string().max(500) })
  .strict();
/** Figma's last answer: its status, 0 where it could not be reached, and what was said of it. */
export type FigmaAnswer = z.infer<typeof Last>;

/** What Figma answered last, kept with no token in it. */
export const lastFigmaAnswer = () => readState(lastFile(), Last);

/** Figma's last answer kept, with nothing of the token: what was said of it is written so. */
export function noteFigmaAnswer(status: number, said: string) {
  try {
    writeState(lastFile(), { at: Date.now(), status, said: said.slice(0, 500) });
  } catch {
    // a note not kept is no failure of the read
  }
}

export type Json = Record<string, unknown>;
export const record = (v: unknown): Json | undefined =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Json) : undefined;

/** Figma's own words, as a refusal quotes them: one short line, with neither the token nor anything of its shape. */
export const quoted = (s: unknown, token: string) =>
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

export const asFile = "give check_screen the frame as a file: its nodes JSON or get_metadata's XML";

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

/** A call by its path and query; with a body, a POST of it as JSON, which is never made twice. */
type Call = (path: string, query?: Record<string, string>, body?: unknown) => Promise<Response>;

/** A call that did not reach Figma, or an answer cut off: in words of its own, as what failed may hold the header. */
export function unreached() {
  noteFigmaAnswer(0, 'Figma could not be reached');
  return new DeviceError(
    'OFFLINE',
    'Figma could not be reached',
    `check the network, or ${asFile}`,
  );
}

/**
 * A call of Figma's API with the token in its header, and no redirect followed: a header goes where a redirect sends
 * it. A read refused by a 429 with a wait under 10 s is waited and called once more; any other refusal is said, and kept
 * as the last answer.
 */
function caller(token: string, ways: FigmaWays): Call {
  const fetch = ways.fetch ?? globalThis.fetch;
  const wait = ways.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const once = async (url: string, body?: unknown) => {
    try {
      return await fetch(url, {
        ...(body === undefined
          ? { headers: { 'X-Figma-Token': token } }
          : {
              method: 'POST',
              headers: { 'X-Figma-Token': token, 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            }),
        redirect: 'error',
        signal: AbortSignal.timeout(CALL_MS),
      });
    } catch {
      throw unreached();
    }
  };
  return async (path, query = {}, body) => {
    const url = new URL(path, API);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    let r = await once(url.toString(), body);
    const after = retryAfter(r.headers);
    // a post is a person's one click: what Figma refused, it is told, and it is never sent twice
    if (body === undefined && r.status === 429 && after !== undefined && after < SHORT_WAIT_S) {
      await r.body?.cancel();
      await wait(after * 1_000);
      r = await once(url.toString());
    }
    if (r.ok) return r;
    const e = refusal(r.status, r.headers, quoted(await errorOf(r), token));
    noteFigmaAnswer(r.status, e.message);
    throw e;
  };
}

/** An answer's JSON object, or none. */
export const jsonOf = async (r: Response) => {
  try {
    return record(await r.json()) ?? {};
  } catch {
    return {};
  }
};

/**
 * The call a read of a frame or a person's comment makes with the saved token, once the file key, and the node id where
 * one is given, are checked: the token in its header alone, to Figma's API alone.
 */
export async function figmaCaller(key: string, nodeId?: string) {
  if (!FILE_KEY.test(key) || (nodeId !== undefined && !NODE_ID.test(nodeId)))
    throw new DeviceError('INVALID_ARGUMENT', 'that is no Figma file key and node id');
  const token = await figmaToken().read();
  if (!token)
    throw new DeviceError('INVALID_ARGUMENT', 'no Figma token is saved', SAVE_FIGMA_TOKEN);
  return { call: caller(token, figmaGiven()), token };
}
