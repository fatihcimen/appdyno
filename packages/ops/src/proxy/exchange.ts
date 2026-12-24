import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import type { Writable } from 'node:stream';
import {
  BODY_CAP,
  sleep,
  type NetworkEntry,
  type NetworkFail,
  type NetworkRule,
  type Side,
} from '@appdyno/core';
import { answered, failBefore } from './answer.js';
import { requestSet, setHeaders } from './change.js';
import { holding, holds, wentWith } from './hold.js';
import { DOWN, Link } from './link.js';
import { EventReader } from './sse.js';
import type { ProxyState } from './server.js';
import {
  closeOn,
  FAILED,
  goneOn,
  headersOf,
  listed,
  requestPairs,
  streamOf,
  valueOf,
  wireOf,
  type ServerAnswer,
} from './wire.js';

/** A request's body whole: one no longer than the cap, as its length said. */
async function whole(req: IncomingMessage) {
  const parts: Buffer[] = [];
  for await (const chunk of req as AsyncIterable<Buffer>) parts.push(chunk);
  return Buffer.concat(parts);
}

/**
 * A request's first line, with what the app spoke to the proxy for it; and where it asks for a stream of events, that it
 * is one from its start, as its server may say so only later.
 */
function begin(
  p: ProxyState,
  b: Begun,
  headers: Record<string, string>,
  proto: NonNullable<NetworkEntry['proto']>,
) {
  p.folder.line({ begin: b.n, at: b.started, method: b.method, url: b.url, proto });
  if (/text\/event-stream/i.test(valueOf(headers, 'accept') ?? ''))
    p.folder.line({ stream: b.n, at: b.started });
}

/**
 * A request's body read whole before it goes, where `read` says: none where it does not; null where the app went
 * before its body had all come, which its last line then says.
 */
async function readFirst(p: ProxyState, req: IncomingMessage, begun: Begun, read: boolean) {
  const sent = read ? await whole(req).catch(() => undefined) : undefined;
  if (!read || sent) return sent;
  p.folder.line(
    lastLine(begun, { status: 0, bytes: 0, error: 'the app closed the connection before the end' }),
  );
  return null;
}

/** A request's body as it goes to its server: what was read first whole, else in parts, kept to the cap as they pass. */
function forward(
  req: IncomingMessage,
  out: Writable,
  request: Side,
  keep: boolean,
  length: number,
) {
  if (request.body) return void out.end(request.body);
  let size = 0;
  req.on('data', (chunk: Buffer) => {
    if (keep && size < BODY_CAP)
      request.body = Buffer.concat([
        request.body ?? Buffer.alloc(0),
        chunk.subarray(0, BODY_CAP - size),
      ]);
    size += chunk.length;
    request.size = Math.max(size, length);
  });
  req.pipe(out);
}

/** How a request ended, as its last line in the log has it. */
type Ended = {
  status: number;
  bytes: number;
  error?: string | undefined;
  how?: string | undefined;
  rule?: NetworkRule | undefined;
  to?: string | undefined;
  detail?: string | undefined;
  /** What of a rule's change could not be made, and why. */
  unset?: string | undefined;
  /** The rule that asks what its body holds, which could not be read. */
  unasked?: string | undefined;
};

/** A request as it began: its number, when, and what it asked for. */
type Begun = { n: number; started: number; method: string; url: string };

/** A request's last line, by its number: how it ended, what a rule did to it, and the name of what was kept of it. */
export const lastLine = (
  { n, started, method, url }: Begun,
  { rule, error, how, to, detail, unset, unasked, ...e }: Ended,
) => ({
  at: Date.now(),
  method,
  url,
  ...e,
  ms: Date.now() - started,
  n,
  ...(error && { error }),
  ...(how && { how }),
  ...(rule && { rule: rule.id }),
  ...(to && { to }),
  ...(detail && { detail }),
  ...(unset && { unset }),
  ...(unasked && { unasked }),
});

/** Whether a request sends a body no rule can look in: longer than is kept, of no stated length, or compressed. */
function unreadable(req: IncomingMessage, res: ServerResponse, length: number) {
  if (length > BODY_CAP) return true;
  if (length > 0)
    return (req.headers['content-encoding'] ?? 'identity').trim().toLowerCase() !== 'identity';
  const stream = streamOf(res);
  return stream ? !stream.endAfterHeaders : req.headers['transfer-encoding'] !== undefined;
}

/** What a rule or the throttle did, as the log names it. */
export const howOf = (lost: boolean, unruled: boolean, rule: NetworkRule | undefined) =>
  lost
    ? 'lost'
    : unruled
      ? 'unmatched'
      : rule?.fail
        ? 'failed'
        : rule?.status !== undefined
          ? 'mocked'
          : rule?.to
            ? 'sent'
            : rule?.set
              ? 'changed'
              : rule?.hold
                ? 'held'
                : rule && 'delayed';

/**
 * One request of the app, as the probe takes one: a line as it starts; its body read first where it is kept or a rule
 * asks what it holds, within the cap; the first rule that takes it, the throttle's wait and the rule's; then a failure,
 * the rule's own answer, or the request sent on, to the host it names or the rule's; and a line as it ends, with its
 * headers and bodies kept where the capture keeps them. `url`: the request whole, as the app asked for it. `socket`: the
 * connection it came on, which a stream of HTTP/2 does not name by itself. On HTTP/2 a failure ends the request's
 * stream alone, the request goes on by HTTP/2 where its server speaks it, and the server's trailers reach the app.
 */
export async function exchange(
  p: ProxyState,
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  socket: Socket = req.socket,
) {
  const c = p.folder.control();
  const h2 = !!streamOf(res);
  const raw = requestPairs(req.rawHeaders);
  // its capture has stopped: the app finds no proxy here any more
  if (!c) {
    closeOn(res);
    return;
  }
  let method = req.method ?? 'GET';
  const started = Date.now();
  const n = p.next();
  const begun = { n, started, method, url: url.href };
  const requestHeaders = headersOf(raw);
  begin(p, begun, requestHeaders, h2 ? 'h2' : 'h1');
  const length = Number(req.headers['content-length'] ?? 0);
  const book = p.book(c);
  const read = (c.bodies || book.readsBody) && length > 0 && length <= BODY_CAP;
  let sent = await readFirst(p, req, begun, read);
  if (sent === null) return;
  const unread = unreadable(req, res, length);
  const asks = {
    method,
    url,
    header: (name: string) => valueOf(requestHeaders, name),
    body: unread ? undefined : sent?.toString('utf8'),
  };
  const unasked = unread ? book.unasked(asks) : undefined;
  const rule = book.take(asks);
  const lost = Link.lost(c.throttle);
  const unruled = !rule && c.unmatched === 'fail';
  let fail: NetworkFail | undefined = lost ? 'reset' : unruled ? 'offline' : rule?.fail;
  const how = howOf(lost, unruled, rule);
  let ended = false;
  let status: number | undefined;
  let to: string | undefined;
  let received = 0;
  const kept: Buffer[] = [];
  let keptBytes = 0;
  let response: Side & { encoding?: string | undefined } = { headers: {}, size: 0 };
  // what the request is sent with, which its kept detail says: an answer held is asked for plain, to be changed
  let sentHeaders = rule?.set
    ? headersOf(requestSet(wireOf(raw), rule.set))
    : holds(rule, 'answer')
      ? headersOf(setHeaders(wireOf(raw), { 'Accept-Encoding': 'identity' }))
      : requestHeaders;
  const request: Side = {
    headers: sentHeaders,
    type: valueOf(requestHeaders, 'content-type'),
    body: sent,
    size: sent?.length ?? length,
  };
  /** `unset`: what of a rule's change could not be made, and why. */
  const end = (error?: string, unset?: string) => {
    if (ended) return;
    ended = true;
    const detail = c.bodies
      ? p.folder.keep(request, { ...response, body: Buffer.concat(kept), size: received })
      : undefined;
    const said = { error, how, rule, to, detail, unset, unasked };
    p.folder.line(lastLine(begun, { status: status ?? 0, bytes: received, ...said }));
  };
  // the app gave up: what is under way goes no further, and its line says so
  res.once('close', () =>
    end(
      res.writableFinished
        ? undefined
        : // what a rule holds open ends as the app gives up on it
          fail === 'stall' || fail === 'timeout'
          ? FAILED[fail]
          : 'the app closed the connection before the end',
    ),
  );
  let events: EventReader | undefined;
  const answerWith = (code: number, headers: Record<string, string>, wire?: string[]) => {
    status = code;
    response = {
      ...response,
      headers,
      type: valueOf(headers, 'content-type'),
      encoding: valueOf(headers, 'content-encoding'),
    };
    // HTTP/2 takes no header of one hop, and a name given twice as a list
    if (h2) res.writeHead(code, listed(wireOf(wire ?? Object.entries(headers).flat())));
    else res.writeHead(code, wire ?? headers);
    // a stream of events, read as it passes, each counted as the probe counts it; one compressed is passed unread
    const encoded = (response.encoding ?? 'identity').trim().toLowerCase() !== 'identity';
    if (/^text\/event-stream/i.test(response.type ?? '') && !encoded) {
      // a stream from its headers on, before its first event: no action waits for it to end
      p.folder.line({ stream: n, at: Date.now() });
      events = new EventReader((e) =>
        p.folder.said(
          n,
          {
            dir: 'in',
            type: 'event',
            bytes: e.bytes,
            text: Buffer.from(e.data),
            ...(e.event && { event: e.event }),
          },
          c.bodies,
        ),
      );
    }
  };
  /** Bytes to the app at the throttle's pace down, kept to the cap. */
  const pass = async (chunk: Buffer) => {
    received += chunk.length;
    events?.push(chunk);
    if (keptBytes < BODY_CAP) {
      kept.push(chunk.subarray(0, BODY_CAP - keptBytes));
      keptBytes += Math.min(chunk.length, BODY_CAP - keptBytes);
    }
    await sleep(p.link.passed(DOWN, c.throttle?.down ?? 0, chunk.length) - Date.now());
    if (!res.write(chunk))
      await new Promise<void>((r) => {
        res.once('drain', r);
        res.once('close', r);
      });
  };

  await sleep((rule?.delayMs ?? 0) + p.link.waitMs(c.throttle, request.size));
  // the app gave up while it waited
  if (goneOn(res)) return;
  const target = new URL(url);
  const held = { p, n, method, url: url.href, gone: () => goneOn(res) };
  if (holds(rule, 'request')) {
    // it goes on as a person or an agent let it go, or fails as they said
    const go = await holding({ ...held, rule, headers: sentHeaders }, request);
    // the app gave up while it was held: its line was written as it went
    if (held.gone()) return;
    if (go?.body !== undefined) sent = Buffer.from(go.body);
    sentHeaders = headersOf(wentWith(Object.entries(sentHeaders).flat(), go, sent?.length));
    Object.assign(request, { headers: sentHeaders, body: sent, size: sent?.length ?? length });
    if (go?.url) target.href = begun.url = go.url;
    method = begun.method = go?.method ?? method;
    fail = go?.fail ?? fail;
  }
  if (fail && fail !== 'stall' && fail !== 'cut')
    return failBefore({ p, res, fail, host: url.hostname, answerWith, end });
  if (rule?.status !== undefined) {
    const text = rule.bodyFile
      ? await readFile(rule.bodyFile).catch(() => undefined)
      : Buffer.from(rule.body ?? '');
    if (!text) {
      p.lose(res);
      end(`the rule's file is not there: ${String(rule.bodyFile)}`);
      return;
    }
    answerWith(rule.status, { ...rule.headers, 'Content-Length': String(text.length) });
    if (text.length > 0) await pass(text);
    return res.end(() => end());
  }
  if (rule?.to) {
    if (rule.to.scheme) target.protocol = `${rule.to.scheme}:`;
    target.hostname = rule.to.host;
    target.port = rule.to.port === undefined ? '' : String(rule.to.port);
    to = target.host;
  }
  const refused = p.refusal(target, !!rule?.to, socket);
  if (refused) {
    answerWith(502, { 'Content-Type': 'text/plain' });
    res.end(refused);
    end(refused);
    return;
  }
  const headers: Record<string, string> = { ...sentHeaders };
  if (rule?.to)
    headers[Object.keys(headers).find((k) => /^host$/i.test(k)) ?? 'Host'] = target.host;
  const answer = (up: ServerAnswer) => {
    const hold = holds(rule, 'answer') ? { ...held, rule, headers: sentHeaders } : undefined;
    const a = { res, fail, holdMs: p.holdMs, pass, answerWith, end, change: rule?.set, hold };
    answered(up, a).catch(() => closeOn(res));
  };
  // by HTTP/2 as the app asked, where the server speaks it; its trailers are asked for as the app asked for them
  const ask = h2 ? await p.h2.to(target) : undefined;
  // the app gave up as the server's connection opened
  if (goneOn(res)) return;
  if (ask && req.headers.te === 'trailers') headers.te = 'trailers';
  const asked = { method, path: `${target.pathname}${target.search}`, headers };
  const out: Writable = ask ? ask(asked, answer) : p.send(target, asked).on('response', answer);
  res.once('close', () => out.destroy());
  out.on('error', (e: Error) => {
    if (res.headersSent) closeOn(res);
    else {
      answerWith(502, { 'Content-Type': 'text/plain' });
      res.end(e.message);
    }
    end(e.message);
  });
  // a body that was not read first is kept as it goes, to the cap
  forward(req, out, request, c.bodies, length);
}
