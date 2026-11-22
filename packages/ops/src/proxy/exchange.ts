import { readFile } from 'node:fs/promises';
import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http';
import { BODY_CAP, sleep, type NetworkFail, type NetworkRule, type Side } from '@appdyno/core';
import { changedAnswer, requestSet } from './change.js';
import { DOWN, Link } from './link.js';
import { EventReader } from './sse.js';
import type { ProxyState } from './server.js';

/** What the app is told and the log says of each way a rule fails a request here, on the proxy's own connection. */
export const FAILED: Record<NetworkFail, string> = {
  offline: 'closed with no answer, as with no network',
  timeout: 'held with no answer until the app gave up',
  reset: 'the connection was reset',
  dns: 'answered 502 by the proxy: no such host',
  tls: 'the connection was reset: its TLS was already past',
  stall: 'its headers, then nothing until the app gave up',
  cut: 'its body cut half way, then the connection closed',
};

/** A failure held open ends here at the latest, where the app never gives up. */
export const HOLD_MS = 600_000;

/** Headers that speak of one hop: neither passed on nor kept. */
const HOP =
  /^(connection|keep-alive|proxy-connection|proxy-authorization|proxy-authenticate|te|trailer|transfer-encoding|upgrade)$/i;

/** Headers as they came, in their own case, without those of one hop; a name given twice once, its values joined. */
export function headersOf(raw: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const [name, value] = [String(raw[i]), String(raw[i + 1])];
    if (HOP.test(name)) continue;
    const had = Object.keys(out).find((k) => k.toLowerCase() === name.toLowerCase()) ?? name;
    out[had] = out[had] === undefined ? value : `${out[had]}, ${value}`;
  }
  return out;
}

/** Headers as they came, in pairs in one list, without those of one hop: a name given twice stays twice. */
export function wireOf(raw: string[]) {
  const out: string[] = [];
  for (let i = 0; i + 1 < raw.length; i += 2)
    if (!HOP.test(String(raw[i]))) out.push(String(raw[i]), String(raw[i + 1]));
  return out;
}

export const valueOf = (h: Record<string, string>, name: string) =>
  Object.entries(h).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];

/** Waits until `ms` from now, or until the app's side has closed. */
export const heldUntil = (gone: { once(e: 'close', f: () => void): unknown }, ms: number) =>
  Promise.race([sleep(ms), new Promise<void>((r) => gone.once('close', () => r()))]);

/** A request's body whole: one no longer than the cap, as its length said. */
async function whole(req: IncomingMessage) {
  const parts: Buffer[] = [];
  for await (const chunk of req as AsyncIterable<Buffer>) parts.push(chunk);
  return Buffer.concat(parts);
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
};

/** A request as it began: its number, when, and what it asked for. */
type Begun = { n: number; started: number; method: string; url: string };

/** A request's last line, by its number: how it ended, what a rule did to it, and the name of what was kept of it. */
export const lastLine = (
  { n, started, method, url }: Begun,
  { rule, error, how, to, detail, unset, ...e }: Ended,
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
});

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
              : rule && 'delayed';

/**
 * One request of the app, as the probe takes one: a line as it starts; its body read first where it is kept or a rule
 * asks what it holds, within the cap; the first rule that takes it, the throttle's wait and the rule's; then a failure,
 * the rule's own answer, or the request sent on, to the host it names or the rule's; and a line as it ends, with its
 * headers and bodies kept where the capture keeps them. `url`: the request whole, as the app asked for it.
 */
export async function exchange(p: ProxyState, req: IncomingMessage, res: ServerResponse, url: URL) {
  const c = p.folder.control();
  const socket = req.socket;
  // its capture has stopped: the app finds no proxy here any more
  if (!c) return void socket.destroy();
  const method = req.method ?? 'GET';
  const started = Date.now();
  const n = p.next();
  const begun = { n, started, method, url: url.href };
  p.folder.line({ begin: n, at: started, method, url: url.href });
  const requestHeaders = headersOf(req.rawHeaders);
  const length = Number(req.headers['content-length'] ?? 0);
  const book = p.book(c);
  const read = (c.bodies || book.readsBody) && length > 0 && length <= BODY_CAP;
  const sent = read ? await whole(req).catch(() => undefined) : undefined;
  if (read && !sent) {
    // the app went before its body had all come
    p.folder.line(
      lastLine(begun, {
        status: 0,
        bytes: 0,
        error: 'the app closed the connection before the end',
      }),
    );
    return;
  }
  const rule = book.take({
    method,
    url,
    header: (name) => valueOf(requestHeaders, name),
    body: sent?.toString('utf8'),
  });
  const lost = Link.lost(c.throttle);
  const unruled = !rule && c.unmatched === 'fail';
  const fail: NetworkFail | undefined = lost ? 'reset' : unruled ? 'offline' : rule?.fail;
  const how = howOf(lost, unruled, rule);
  let ended = false;
  let status: number | undefined;
  let to: string | undefined;
  let received = 0;
  const kept: Buffer[] = [];
  let keptBytes = 0;
  let response: Side & { encoding?: string | undefined } = { headers: {}, size: 0 };
  // what the request is sent with, which its kept detail says
  const sentHeaders = rule?.set
    ? headersOf(requestSet(wireOf(req.rawHeaders), rule.set))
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
    const said = { error, how, rule, to, detail, unset };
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
    res.writeHead(code, wire ?? headers);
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
  if (socket.destroyed) return;
  if (fail && fail !== 'stall' && fail !== 'cut') {
    if (fail === 'dns') {
      answerWith(502, { 'Content-Type': 'text/plain' });
      res.end(`no such host: ${url.hostname}`);
    } else if (fail === 'offline') socket.destroy();
    else if (fail === 'timeout') await heldUntil(res, p.holdMs).then(() => socket.destroy());
    else p.reset(socket);
    end(FAILED[fail]);
    return;
  }
  if (rule?.status !== undefined) {
    const text = rule.bodyFile
      ? await readFile(rule.bodyFile).catch(() => undefined)
      : Buffer.from(rule.body ?? '');
    if (!text) {
      p.reset(socket);
      end(`the rule's file is not there: ${String(rule.bodyFile)}`);
      return;
    }
    answerWith(rule.status, { ...rule.headers, 'Content-Length': String(text.length) });
    if (text.length > 0) await pass(text);
    return res.end(() => end());
  }
  const target = new URL(url);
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
  const headers: OutgoingHttpHeaders = { ...sentHeaders };
  if (rule?.to)
    headers[Object.keys(headers).find((k) => /^host$/i.test(k)) ?? 'Host'] = target.host;
  const out = p.send(target, { method, path: `${target.pathname}${target.search}`, headers });
  res.once('close', () => out.destroy());
  out.on('error', (e) => {
    if (res.headersSent) socket.destroy();
    else {
      answerWith(502, { 'Content-Type': 'text/plain' });
      res.end(e.message);
    }
    end(e.message);
  });
  out.on('response', (up: IncomingMessage) => {
    const answering = { res, fail, holdMs: p.holdMs, pass, answerWith, end, change: rule?.set };
    answered(up, answering).catch(() => socket.destroy());
  });
  if (sent) out.end(sent);
  else {
    // a body that was not read is kept as it goes, to the cap
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      if (c.bodies && size < BODY_CAP)
        request.body = Buffer.concat([
          request.body ?? Buffer.alloc(0),
          chunk.subarray(0, BODY_CAP - size),
        ]);
      size += chunk.length;
      request.size = Math.max(size, length);
    });
    req.pipe(out);
  }
}

/** What a request's answer from its server is handed to the app with. */
type Answering = {
  res: ServerResponse;
  fail: NetworkFail | undefined;
  holdMs: number;
  pass: (chunk: Buffer) => Promise<void>;
  answerWith: (code: number, headers: Record<string, string>, wire?: string[]) => void;
  end: (error?: string, unset?: string) => void;
  /** What a rule changes of it, which `changedAnswer` makes. */
  change: NetworkRule['set'];
};

/**
 * The server's answer to the app: its status and headers as they came, then its body at the throttle's pace; under
 * `stall` nothing after the headers, under `cut` half the body, or its first part where it states no length.
 */
async function answered(
  up: IncomingMessage,
  { res, fail, holdMs, pass, answerWith, end, change }: Answering,
) {
  if (change)
    return changedAnswer(up, change, {
      wire: wireOf(up.rawHeaders),
      res,
      answerWith,
      headersOf,
      pass,
      end,
    });
  const socket = res.socket;
  answerWith(up.statusCode ?? 502, headersOf(up.rawHeaders), wireOf(up.rawHeaders));
  if (fail === 'stall') {
    res.flushHeaders();
    up.destroy();
    await heldUntil(res, holdMs);
    socket?.destroy();
    end(FAILED.stall);
    return;
  }
  const length = Number(up.headers['content-length'] ?? 0);
  let left = fail !== 'cut' ? Infinity : length > 1 ? Math.floor(length / 2) : undefined;
  try {
    for await (const chunk of up as AsyncIterable<Buffer>) {
      left ??= chunk.length;
      if (res.destroyed) break;
      await pass(chunk.subarray(0, left));
      left -= chunk.length;
      if (left <= 0) {
        up.destroy();
        socket?.destroy();
        end(FAILED.cut);
        return;
      }
    }
  } catch (e) {
    socket?.destroy();
    end(e instanceof Error ? e.message : String(e));
    return;
  }
  res.end(() => end());
}
