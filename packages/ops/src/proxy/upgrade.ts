import { readFile } from 'node:fs/promises';
import { STATUS_CODES, type IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import { sleep, type NetworkFail } from '@appdyno/core';
import { howOf, lastLine } from './exchange.js';
import { FAILED, headersOf, wireOf } from './wire.js';
import { Link } from './link.js';
import type { ProxyState } from './server.js';
import { FrameReader, type SocketMessage } from './ws-frames.js';

/** A server's answer head past this, with no end yet, is no answer: its connection passes unread. */
const MAX_HEAD = 64 * 1024;
/** A socket closed so is closed as it should be: by either side, going away, or with no code. */
const CLEAN = [1000, 1001, 1005];

/** The status and headers that start a server's answer, and what came after them; nothing until they are whole. */
function answerHead(seen: Buffer) {
  const end = seen.indexOf('\r\n\r\n');
  if (end < 0) return undefined;
  const [first = '', ...rest] = seen.subarray(0, end).toString('latin1').split('\r\n');
  const raw = rest.flatMap((l) => {
    const colon = l.indexOf(':');
    return colon > 0 ? [l.slice(0, colon).trim(), l.slice(colon + 1).trim()] : [];
  });
  return {
    status: Number(/^HTTP\/\d(?:\.\d)? (\d{3})/.exec(first)?.[1] ?? 0),
    headers: headersOf(raw),
    after: seen.subarray(end + 4),
  };
}

/**
 * A WebSocket, or any other upgrade: listed as a request is, from its upgrade to its close; taken by the capture's
 * rules as a request is, a failure, the rule's own answer, a wait or another host; and then passed on whole to its
 * server, with its messages read each way as they pass and written as the probe writes them: counted in the log, their
 * text kept beside it where bodies are. Its compression is not asked for, so that its frames are plain to read.
 */
export async function upgrade(
  p: ProxyState,
  req: IncomingMessage,
  client: Socket,
  head: Buffer,
  url: URL | undefined,
) {
  client.on('error', () => undefined);
  const c = p.folder.control();
  if (!url || !c) return void client.destroy();
  const method = req.method ?? 'GET';
  const href = url.href.replace(/^http/, 'ws');
  const started = Date.now();
  const n = p.next();
  const begun = { n, started, method, url: href };
  p.folder.line({ begin: n, at: started, method, url: href, kind: 'ws', proto: 'h1' });
  const rule = p.book(c).take({
    method,
    url,
    header: (name) => {
      const v = req.headers[name.toLowerCase()];
      return Array.isArray(v) ? v.join(', ') : v;
    },
  });
  // a socket's frames are no request to hold: it goes on, and its line says so
  if (rule?.hold) p.folder.line({ hold: n, at: started, let: 'not held: a WebSocket is not held' });
  const lost = Link.lost(c.throttle);
  const unruled = !rule && c.unmatched === 'fail';
  const fail: NetworkFail | undefined = lost ? 'reset' : unruled ? 'offline' : rule?.fail;
  let status = 0;
  let received = 0;
  let to: string | undefined;
  let answer: Record<string, string> = {};
  let ended = false;
  const end = (error?: string) => {
    if (ended) return;
    ended = true;
    const how = howOf(lost, unruled, rule);
    const detail = c.bodies
      ? p.folder.keep({ headers: headersOf(req.rawHeaders), size: 0 }, { headers: answer, size: 0 })
      : undefined;
    // a rule's change is of a request and its answer, which a socket's frames are not
    const unset = rule?.set && 'a WebSocket is not changed';
    p.folder.line(
      lastLine(begun, { status, bytes: received, error, how, rule, to, detail, unset }),
    );
  };
  await sleep((rule?.delayMs ?? 0) + p.link.waitMs(c.throttle, 0));
  if (client.destroyed) {
    end('the app closed the connection before the end');
    return;
  }
  if (fail === 'dns') {
    status = 502;
    client.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n');
    end(FAILED.dns);
    return;
  }
  if (fail === 'offline') client.destroy();
  else if (fail) p.reset(client);
  if (fail) {
    end(FAILED[fail]);
    return;
  }
  if (rule?.status !== undefined) {
    const body = rule.bodyFile
      ? await readFile(rule.bodyFile).catch(() => Buffer.alloc(0))
      : Buffer.from(rule.body ?? '');
    const headers = Object.entries({ ...rule.headers, 'Content-Length': String(body.length) });
    status = rule.status;
    client.end(
      Buffer.concat([
        Buffer.from(
          `HTTP/1.1 ${rule.status} ${STATUS_CODES[rule.status] ?? ''}\r\n${headers.map(([k, v]) => `${k}: ${v}\r\n`).join('')}\r\n`,
        ),
        body,
      ]),
    );
    end();
    return;
  }
  if (rule?.to) {
    if (rule.to.scheme) url.protocol = `${rule.to.scheme}:`;
    url.hostname = rule.to.host;
    url.port = rule.to.port === undefined ? '' : String(rule.to.port);
    to = url.host;
  }
  const refused = p.refusal(url, !!rule?.to, client);
  if (refused) {
    status = 502;
    client.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n');
    end(refused);
    return;
  }
  const server = p.dial(url, url.protocol === 'https:' || url.protocol === 'wss:');
  const said = (dir: 'in' | 'out') => (m: SocketMessage) =>
    p.folder.said(n, { dir, type: m.type, bytes: m.bytes, text: m.payload }, c.bodies);
  const out = new FrameReader(said('out'));
  const inward = new FrameReader(said('in'));
  let seen: Buffer | undefined = Buffer.alloc(0);
  server.on('data', (chunk: Buffer) => {
    received += chunk.length;
    if (!seen) {
      inward.push(chunk);
      return;
    }
    seen = Buffer.concat([seen, chunk]);
    const answered = answerHead(seen);
    if (answered) ({ status, headers: answer } = answered);
    if (answered?.status === 101) inward.push(answered.after);
    // an answer that upgrades nothing, or none at all, is the server's: what follows passes unread
    if (answered || seen.length > MAX_HEAD) seen = undefined;
  });
  client.on('data', (chunk: Buffer) => out.push(chunk));
  const closed = () => {
    const code = [inward.closed, out.closed].find((x) => x !== undefined && !CLEAN.includes(x));
    end(
      status === 0
        ? 'closed before the server answered'
        : code === undefined
          ? undefined
          : `closed with ${code}`,
    );
  };
  server.once('error', (e) => {
    client.destroy();
    end(e.message);
  });
  client.once('close', () => {
    server.destroy();
    closed();
  });
  server.once('close', () => {
    // what the server said last goes to the app first
    client.destroySoon();
    closed();
  });
  const lines = [`${method} ${url.pathname}${url.search} HTTP/1.1`];
  const sent = wireOf(req.rawHeaders);
  for (let i = 0; i + 1 < sent.length; i += 2)
    // what compresses its frames is not asked for: the server then sends them plain
    if (!/^sec-websocket-extensions$/i.test(String(sent[i])))
      lines.push(`${String(sent[i])}: ${String(sent[i + 1])}`);
  // wireOf leaves out what speaks of one hop, which an upgrade is made of
  lines.push('Connection: Upgrade', `Upgrade: ${req.headers.upgrade ?? 'websocket'}`);
  server.write(`${lines.join('\r\n')}\r\n\r\n`);
  if (head.length > 0) {
    out.push(head);
    server.write(head);
  }
  server.pipe(client);
  client.pipe(server);
}
