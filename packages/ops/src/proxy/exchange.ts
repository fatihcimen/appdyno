import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import type { Writable } from 'node:stream';
import {
  BODY_CAP,
  isImage,
  isText,
  LONG_CAP,
  sleep,
  type NetworkControl,
  type NetworkEntry,
  type NetworkFail,
  type NetworkRule,
  type Side,
} from '@appdyno/core';
import { answered, failBefore } from './answer.js';
import { requestSet, setHeaders } from './change.js';
import { holding, holds, wentWith } from './hold.js';
import { DOWN, Link } from './link.js';
import { comesInParts, forward, lengthOf, letGo, readSent, textSent } from './sent.js';
import { EventReader } from './sse.js';
import type { ProxyState } from './server.js';
import {
  closeOn,
  drained,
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

/** How a request ended, as its last line in the log has it. */
type Ended = {
  status: number;
  bytes: number;
  error?: string | undefined;
  how?: string | undefined;
  rule?: NetworkRule | undefined;
  to?: string | undefined;
  detail?: string | undefined;
  /** Its status, or its failure, is what a rule or a person gave it, not the server's. */
  made?: boolean | undefined;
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
  { rule, error, how, to, detail, made, unset, unasked, ...e }: Ended,
) => ({
  at: Date.now(),
  method,
  url,
  ...e,
  ms: Date.now() - started,
  n,
  ...(error && { error }),
  ...(how && { how }),
  ...(made && { made }),
  ...(rule && { rule: rule.id }),
  ...(to && { to }),
  ...(detail && { detail }),
  ...(unset && { unset }),
  ...(unasked && { unasked }),
});

/** The words of a failure a rule or a person gave, which no server and no network has. */
const GIVEN: ReadonlySet<string> = new Set(Object.values(FAILED));

/** Whether one that a rule changed or held ended by a failure given it, or with a status that is not its server's. */
const madeHere = (how?: string, error?: string, status?: number, served?: number) =>
  (how === 'changed' || how === 'held') &&
  (error ? GIVEN.has(error) : served !== undefined && status !== served);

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
 * What of a request's body is read before it goes, and the rule that takes it: `sent` where all of it came, else `head`,
 * a part whose rest is still to come, which goes on before it and which no rule changes or holds. None where the app
 * went before its body had all come, which its last line then says.
 */
async function ruled(
  p: ProxyState,
  c: NetworkControl,
  q: {
    req: IncomingMessage;
    res: ServerResponse;
    begun: Begun;
    requestHeaders: Record<string, string>;
    url: URL;
  },
) {
  const { req, res, begun, url } = q;
  const book = p.book(c);
  const asks = {
    method: begun.method,
    url,
    header: (name: string) => valueOf(q.requestHeaders, name),
  };
  try {
    const first = await readSent(req, res, { asked: book.looksIn(asks), keeps: c.bodies });
    const read = { ...asks, body: textSent(req, res, first) };
    const unasked = read.body === undefined ? book.unasked(read) : undefined;
    const rule = book.take(read);
    const [sent, head] = first?.ended ? [first.body, undefined] : [undefined, first?.body];
    return { rule, unasked, sent, head };
  } catch {
    const error = 'the app closed the connection before the end';
    p.folder.line(lastLine(begun, { status: 0, bytes: 0, error }));
    return undefined;
  }
}

/** The most that is kept of an answer: of a text or a picture all that a long one may have, where bodies are kept. */
const capOf = (type: string | undefined, bodies: boolean) =>
  bodies && (isText(type) || isImage(type)) ? LONG_CAP : BODY_CAP;

/** What a request is sent with, which its kept detail says: an answer held is asked for plain, to be changed. */
function sentWith(
  raw: ReturnType<typeof requestPairs>,
  own: ReturnType<typeof headersOf>,
  rule: NetworkRule | undefined,
) {
  if (rule?.set) return headersOf(requestSet(wireOf(raw), rule.set));
  if (holds(rule, 'answer'))
    return headersOf(setHeaders(wireOf(raw), { 'Accept-Encoding': 'identity' }));
  return own;
}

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
  const length = lengthOf(req);
  const first = await ruled(p, c, { req, res, begun, requestHeaders, url });
  if (!first) return;
  const { rule, unasked, head } = first;
  let { sent } = first;
  const passed: Buffer[] = [];
  const lost = Link.lost(c.throttle);
  const unruled = !rule && c.unmatched === 'fail';
  let fail: NetworkFail | undefined = lost ? 'reset' : unruled ? 'offline' : rule?.fail;
  const how = howOf(lost, unruled, rule);
  let ended = false;
  let status: number | undefined;
  /** The status the server answered with, where one did. */
  let served: number | undefined;
  let to: string | undefined;
  let received = 0;
  const kept: Buffer[] = [];
  let keptBytes = 0;
  let response: Side & { encoding?: string | undefined } = { headers: {}, size: 0 };
  let sentHeaders = sentWith(raw, requestHeaders, rule);
  const request: Side = {
    headers: sentHeaders,
    type: valueOf(requestHeaders, 'content-type'),
    body: sent,
    size: sent?.length ?? length,
    part: !sent && comesInParts(req, res),
  };
  /** `unset`: what of a rule's change could not be made, and why. */
  const end = (error?: string, unset?: string) => {
    if (ended) return;
    ended = true;
    const detail = c.bodies
      ? p.folder.keep(
          { ...request, body: request.body ?? Buffer.concat(passed) },
          { ...response, body: Buffer.concat(kept), size: received },
        )
      : undefined;
    const made = madeHere(how, error, status, served);
    const said = { error, how, made, rule, to, detail, unset, unasked };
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
  /** Bytes to the app at the throttle's pace down, kept to the most of its kind that is. */
  const pass = async (chunk: Buffer) => {
    const cap = capOf(response.type, c.bodies);
    received += chunk.length;
    events?.push(chunk);
    if (keptBytes < cap) {
      kept.push(chunk.subarray(0, cap - keptBytes));
      keptBytes += Math.min(chunk.length, cap - keptBytes);
    }
    await sleep(p.link.passed(DOWN, c.throttle?.down ?? 0, chunk.length) - Date.now());
    if (!res.write(chunk)) await drained(res);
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
    if (sent) request.part = false;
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
    await letGo(req);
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
    served = up.statusCode ?? 502;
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
  if (request.body) return void out.end(request.body);
  // a body that was not read first is kept as it goes, to the cap
  forward(req, out, head, {
    passed: c.bodies ? passed : undefined,
    sized: (bytes) => (request.size = Math.max(bytes, length)),
    ended: () => (request.part = false),
  });
}
