import type { IncomingMessage, ServerResponse } from 'node:http';
import type { NetworkRule } from '@appdyno/core';
import { setIn } from '@appdyno/flows';
import { closeOn, goneOn } from './wire.js';

/** The longest real answer whose body a rule changes: a longer one goes as it came. */
export const CHANGE_CAP = 4 * 1024 * 1024;

type Change = NonNullable<NetworkRule['set']>;

/** Header pairs, `[name, value, …]` as a message has them, with each of `set` in place of those of its name in any case. */
export function setHeaders(pairs: string[], set: Record<string, string> = {}) {
  const named = new Set(Object.keys(set).map((n) => n.toLowerCase()));
  const kept: string[] = [];
  for (let i = 0; i + 1 < pairs.length; i += 2)
    if (!named.has(String(pairs[i]).toLowerCase()))
      kept.push(String(pairs[i]), String(pairs[i + 1]));
  return [...kept, ...Object.entries(set).flat()];
}

/**
 * The headers a request a rule changes goes with, as pairs: those it sets, and where the answer's body is to change, an
 * answer asked for plain, as an encoded one cannot be changed.
 */
export const requestSet = (pairs: string[], change: Change) =>
  setHeaders(pairs, {
    ...change.request,
    ...(change.fields && { 'Accept-Encoding': 'identity' }),
  });

/** Why the body of this answer cannot be changed, known from its headers alone. */
function unchangeable(up: IncomingMessage) {
  const encoding = (up.headers['content-encoding'] ?? 'identity').trim().toLowerCase();
  if (encoding !== 'identity') return `its body is encoded (${encoding})`;
  if (/^text\/event-stream/i.test(up.headers['content-type'] ?? ''))
    return 'a stream of events is not changed';
  if (Number(up.headers['content-length'] ?? 0) > CHANGE_CAP) return 'its body is over 4 MB';
  return undefined;
}

/**
 * What the answer to the app is handed to: the server's headers as pairs with none of one hop, its head, its body at the
 * throttle's pace, and its end.
 */
export type Changing = {
  wire: string[];
  res: ServerResponse;
  answerWith: (code: number, headers: Record<string, string>, wire?: string[]) => void;
  headersOf: (pairs: string[]) => Record<string, string>;
  pass: (chunk: Buffer) => Promise<void>;
  /** The request's last line, with what of the change could not be made, and why. */
  end: (error?: string, unset?: string) => void;
};

/**
 * The server's answer as a rule changes it: its status and headers set and, where it sets values in the JSON body,
 * the body read whole first and sent with its new length. A body that cannot be changed goes as it came, and its line
 * says why. A head goes out once, before any of the body.
 */
export async function changedAnswer(up: IncomingMessage, change: Change, c: Changing) {
  const status = change.status ?? up.statusCode ?? 502;
  let wire = setHeaders(c.wire, change.headers);
  const head = () => c.answerWith(status, c.headersOf(wire), wire);
  let unset = change.fields && unchangeable(up);
  let holding = !!change.fields && !unset;
  if (!holding) head();
  const held: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of up as AsyncIterable<Buffer>) {
      if (goneOn(c.res)) break;
      if (holding && size + chunk.length <= CHANGE_CAP) {
        held.push(chunk);
        size += chunk.length;
        continue;
      }
      if (holding) {
        // one that states no length and grows past the cap goes on as it came
        holding = false;
        unset = 'its body is over 4 MB';
        head();
        for (const part of held) await c.pass(part);
      }
      await c.pass(chunk);
    }
  } catch (e) {
    closeOn(c.res);
    c.end(e instanceof Error ? e.message : String(e), unset);
    return;
  }
  if (holding) {
    const whole = Buffer.concat(held);
    const made = setIn(whole.toString('utf8'), change.fields ?? []);
    if ('unset' in made) ({ unset } = made);
    const body = 'body' in made ? Buffer.from(made.body) : whole;
    wire = setHeaders(wire, { 'Content-Length': String(body.length) });
    head();
    if (body.length > 0) await c.pass(body);
  }
  c.res.end(() => c.end(undefined, unset));
}
