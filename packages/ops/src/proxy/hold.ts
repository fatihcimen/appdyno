import { isUtf8 } from 'node:buffer';
import {
  HELD_BODY_CAP,
  holdFor,
  isText,
  type HeldGo,
  type NetworkHeld,
  type NetworkRule,
} from '@appdyno/core';
import { setHeaders } from './change.js';
import type { ProxyState } from './server.js';
import { headersOf, type ServerAnswer } from './wire.js';

/** What a hold knows of the request it holds: its number, its rule, and how to tell the app or the capture went. */
export type Hold = {
  p: ProxyState;
  n: number;
  rule: NetworkRule & { hold: NonNullable<NetworkRule['hold']> };
  method: string;
  url: string;
  headers: Record<string, string>;
  /** The app's side, which a hold ends with where the app gives up. */
  gone: () => boolean;
};

/** Whether a rule holds what it takes at that point: its request before it goes, or its answer before the app has it. */
export const holds = (r: NetworkRule | undefined, at: 'request' | 'answer'): r is Hold['rule'] =>
  r?.hold?.at === at;

const valueOf = (h: Record<string, string>, name: string) =>
  Object.entries(h).find(([k]) => k.toLowerCase() === name)?.[1];

/** A body's text where a hold can give it whole, by its type, its size and its bytes; none where it cannot. */
function heldText(body: Buffer | undefined, headers: Record<string, string>) {
  if (!body?.length || body.length > HELD_BODY_CAP) return undefined;
  // compressed bytes are no text, whatever type they are of: read as one, they came back other bytes
  const encoding = (valueOf(headers, 'content-encoding') ?? 'identity').trim().toLowerCase();
  return encoding === 'identity' && isText(valueOf(headers, 'content-type')) && isUtf8(body)
    ? body.toString('utf8')
    : undefined;
}

/**
 * Holds a request or its answer until it is let go, its time passes, or the app or the capture goes: its file in the
 * capture's `held/` folder, and a line in the log as it begins and as it ends, which says how it went on.
 */
export async function holding(
  h: Hold,
  request: { body?: Buffer | undefined; size: number },
  answer?: { status: number; headers: Record<string, string>; body?: Buffer | undefined },
) {
  const { p, n, rule } = h;
  const at = Date.now();
  const key = `${process.pid}-${n}`;
  const [asked, given] = [
    heldText(request.body, h.headers),
    answer && heldText(answer.body, answer.headers),
  ];
  const held: NetworkHeld = {
    key,
    n,
    at,
    until: at + rule.hold.ms,
    phase: rule.hold.at,
    rule: rule.id,
    request: {
      method: h.method,
      url: h.url,
      headers: h.headers,
      size: request.size,
      ...(asked !== undefined && { body: asked }),
    },
    ...(answer && {
      answer: {
        status: answer.status,
        headers: answer.headers,
        size: answer.body?.length ?? 0,
        ...(given !== undefined && { body: given }),
      },
    }),
  };
  p.folder.line({ hold: n, at, phase: held.phase, until: held.until, key, rule: rule.id });
  const { go, said } = await holdFor(
    p.folder.dir,
    held,
    () =>
      h.gone()
        ? 'the app gave up on it while it was held'
        : p.folder.control()
          ? undefined
          : 'let go as it was: the capture stopped',
    // held longer: its line says its new time, as its first did
    (until) =>
      p.folder.line({ hold: n, at: Date.now(), phase: held.phase, until, key, rule: rule.id }),
  );
  p.folder.line({ hold: n, at: Date.now(), let: said });
  return go;
}

/** Why a hold on an answer cannot hold this one, known from its headers: it goes as it came, and its line says so. */
export function unheld(up: ServerAnswer) {
  const encoding = (up.headers['content-encoding'] ?? 'identity').trim().toLowerCase();
  if (encoding !== 'identity') return `not held: its body is encoded (${encoding})`;
  if (/^text\/event-stream/i.test(up.headers['content-type'] ?? ''))
    return 'not held: a stream of events is not held';
  if (Number(up.headers['content-length'] ?? 0) > HELD_BODY_CAP)
    return 'not held: its body is over 4 MB';
  return undefined;
}

/** Those a way on gives, each it left as it was in the lines it came in: two cookies on one line are one bad cookie. */
function givenWith(pairs: string[], given: Record<string, string>) {
  const lower = (h: Record<string, string>) =>
    new Map(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v]));
  const [was, now] = [lower(headersOf(pairs)), lower(given)];
  const stays = (name: string) => {
    const value = now.get(name.toLowerCase());
    return value !== undefined && value === was.get(name.toLowerCase());
  };
  const kept: string[] = [];
  for (let i = 0; i + 1 < pairs.length; i += 2)
    if (stays(String(pairs[i]))) kept.push(String(pairs[i]), String(pairs[i + 1]));
  return [
    ...kept,
    ...Object.entries(given)
      .filter(([k]) => !stays(k))
      .flat(),
  ];
}

/**
 * Header pairs as a way on gives them, else as they were; with a body's new length where the body is known whole, as
 * one a way on gave or one read before it was held.
 */
export function wentWith(pairs: string[], go: HeldGo | undefined, size?: number) {
  const from = go?.headers ? givenWith(pairs, go.headers) : pairs;
  return size === undefined ? from : setHeaders(from, { 'Content-Length': String(size) });
}
