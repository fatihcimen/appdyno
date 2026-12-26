import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Writable } from 'node:stream';
import { BODY_CAP, isText, openedSent, packedAs, LONG_CAP } from '@appdyno/core';
import { streamOf } from './wire.js';

/** How long a body of no stated length is waited for: an app that sends more only once it is answered is not kept waiting. */
const WAIT_MS = 2_000;

/** What of a request's body was read before it goes: `ended`, all of it; else the rest is still to come. */
export type Sent = { body: Buffer; ended: boolean };

const typeOf = (req: IncomingMessage) => req.headers['content-type'];
/** The length a request states for its body, 0 where it states none. */
export const lengthOf = (req: IncomingMessage) => Number(req.headers['content-length'] ?? 0);

/** Whether a body comes though its length is not stated: over HTTP/1 it says so, and an HTTP/2 stream is not ended. */
export function comesInParts(req: IncomingMessage, res: ServerResponse) {
  if (lengthOf(req) > 0) return false;
  const stream = streamOf(res);
  return stream ? !stream.endAfterHeaders : req.headers['transfer-encoding'] !== undefined;
}

/** A request's body read to its end; or to `cap`, or for `WAIT_MS` where `parts` says that it states no length. */
function readTo(req: IncomingMessage, cap: number, parts: boolean) {
  return new Promise<Sent>((resolve, reject) => {
    const got: Buffer[] = [];
    let size = 0;
    const done = (ended: boolean) => {
      clearTimeout(clock);
      req.off('data', more).off('end', end).off('error', fail).off('close', gone);
      if (!ended) req.pause();
      resolve({ body: Buffer.concat(got), ended });
    };
    const more = (chunk: Buffer) => {
      got.push(chunk);
      size += chunk.length;
      if (size > cap) done(false);
    };
    const end = () => done(true);
    const fail = (e: Error) => {
      clearTimeout(clock);
      reject(e);
    };
    const gone = () => fail(new Error('the app closed the connection'));
    const clock = parts ? setTimeout(() => done(false), WAIT_MS) : undefined;
    req.on('data', more).on('end', end).on('error', fail).on('close', gone);
  });
}

/**
 * A request's body, read before the request goes where a rule asks of it (`asked`), whole to the most one is kept to,
 * or where a short one is kept: none where it is not read, and an error where the app went before it had all come. One
 * of no stated length is waited for only where its type is text, as a call that streams both ways never ends.
 */
export async function readSent(
  req: IncomingMessage,
  res: ServerResponse,
  { asked, keeps }: { asked: boolean; keeps: boolean },
): Promise<Sent | undefined> {
  const length = lengthOf(req);
  const parts = comesInParts(req, res);
  if (length > 0 && length <= (asked ? LONG_CAP : keeps ? BODY_CAP : 0))
    return readTo(req, LONG_CAP, false);
  return parts && asked && isText(typeOf(req)) ? readTo(req, LONG_CAP, true) : undefined;
}

/**
 * What a rule looks in for what a body holds: its text, opened where it was compressed; empty where the request has no
 * body, and undefined where it has one that was not read whole or cannot be opened.
 */
export function textSent(req: IncomingMessage, res: ServerResponse, sent: Sent | undefined) {
  if (!sent) return lengthOf(req) > 0 || comesInParts(req, res) ? undefined : '';
  return sent.ended ? openedSent(sent.body, packedAs(req.headers))?.toString('utf8') : undefined;
}

/**
 * The rest of a body no server gets, read and let go before a rule's own answer: an answer that closes the connection
 * while the app still sends is one the app may never hear. An app that waits for its answer first gets it in `WAIT_MS`.
 */
export const letGo = (req: IncomingMessage) =>
  new Promise<void>((resolve) => {
    if (req.readableEnded || req.destroyed) {
      resolve();
      return;
    }
    const done = () => {
      clearTimeout(clock);
      resolve();
    };
    const clock = setTimeout(done, WAIT_MS);
    req.once('end', done).once('close', done).resume();
  });

/**
 * A request's body as it goes to its server: what was read of it first, then the rest as it comes. `passed` takes what
 * is kept of it, to the most one is, `sized` is told how much has gone, and `ended` that it was all.
 */
export function forward(
  req: IncomingMessage,
  out: Writable,
  head: Buffer | undefined,
  o: { passed?: Buffer[] | undefined; sized: (bytes: number) => void; ended: () => void },
) {
  const cap = isText(typeOf(req)) ? LONG_CAP : BODY_CAP;
  let size = 0;
  const pass = (chunk: Buffer) => {
    if (size < cap) o.passed?.push(chunk.subarray(0, cap - size));
    size += chunk.length;
    o.sized(size);
  };
  if (head) {
    pass(head);
    out.write(head);
  }
  req.on('data', pass).once('end', o.ended);
  req.pipe(out);
}
