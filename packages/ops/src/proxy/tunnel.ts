import type { IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import { TLSSocket } from 'node:tls';
import { sleep, type NetworkFail } from '@appdyno/core';
import { FAILED, heldUntil } from './wire.js';
import { DOWN, Link, UP } from './link.js';
import type { ProxyState } from './server.js';
import { WRONG_HOST } from './tls.js';

/** A host as a CONNECT may name it: a name or an address, and nothing that could be more. */
const HOST = /^(?:[a-z0-9_-]+(?:\.[a-z0-9_-]+)*\.?|\[[0-9a-f:.]+\])$/i;

/** A TLS alert the app sent as the handshake failed: it did not take the certificate it was given. */
const REFUSED_CERT =
  /ALERT_(BAD_CERTIFICATE|CERTIFICATE_UNKNOWN|UNKNOWN_CA|CERTIFICATE_EXPIRED|ACCESS_DENIED|DECRYPT_ERROR|HANDSHAKE_FAILURE)/;

export const NOT_TRUSTED =
  "the app did not accept appdyno's certificate for it: later connections to this host pass through, host only";

/** A connection the app ended after its handshake with no request: what a pin of its own does, the handshake taken. */
export const PINNED =
  "the app ended the connection after its TLS handshake, with no request: a pin of its own refused appdyno's certificate, as OkHttp's CertificatePinner does, or its trust did with no alert";

/** A connection the app opened through the proxy: `https://host[:port]`, as an entry names it. */
const addressOf = (url: URL) => `https://${url.host}`;

/**
 * A `CONNECT`: where the host has not been refused, the TLS inside is ended here with a certificate the capture's CA
 * signs for it, and its requests are read whole, as the app's plain ones are, by HTTP/2 where the app asks for it
 * there; where the app does not take that certificate, its handshake fails, and from then on the host's connections
 * pass through untouched, with their host, bytes and times alone. What is no TLS is read as plain HTTP. `fail=tls` is
 * judged here, by the host alone.
 */
export async function tunnel(p: ProxyState, req: IncomingMessage, client: Socket, head: Buffer) {
  client.on('error', () => undefined);
  const authority = req.url ?? '';
  const [host] = authority.split(/:(?=\d+$)/);
  if (!host || !HOST.test(host) || !/:\d{1,5}$/.test(authority)) {
    client.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    return;
  }
  const url = new URL(`https://${authority}`);
  const c = p.folder.control();
  if (!c) return void client.destroy();
  if (p.passing.has(url.host)) return passThrough(p, url, client, head);
  const wrong = p.book(c).takeHost(url, (r) => r.fail === 'tls');
  client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
  if (head.length > 0) client.unshift(head);
  const first = await new Promise<Buffer | undefined>((resolve) => {
    client.once('data', resolve);
    client.once('close', () => resolve(undefined));
  });
  if (!first) return;
  client.pause();
  client.unshift(first);
  // what is no TLS handshake is plain HTTP through the tunnel
  if (first[0] !== 0x16) {
    p.serve(client, `http://${url.host}`);
    // the HTTP server reads the socket's own stream from here: what was put back waits in it until it flows again
    client.resume();
    return;
  }
  const context = await p.ca
    .leaf(wrong ? WRONG_HOST : url.hostname.replace(/^\[(.*)\]$/, '$1'))
    .catch(() => undefined);
  if (!context) return void client.destroy();
  const secure = new TLSSocket(client, {
    isServer: true,
    secureContext: context,
    ALPNProtocols: ['h2', 'http/1.1'],
  });
  if (wrong) {
    // the rule's failure, whatever the app makes of a certificate for no host it asked for
    unopened(p, url, FAILED.tls, wrong.id);
    secure.on('error', () => undefined);
    secure.once('secure', () => p.reset(secure));
    p.raw.set(secure, client);
    return;
  }
  let secured = false;
  // its requests are read from the handshake's end on, as Node's own TLS server hands a connection on: what the app
  // asked to speak is known only then
  secure.once('secure', () => {
    secured = true;
    try {
      p.serve(secure, `https://${url.host}`);
    } catch {
      // thrown inside the handshake's own callback, where no promise of this tunnel's would take it
      secure.destroy();
    }
  });
  secure.once('close', () => {
    if (secured && !p.asked.has(secure)) unopened(p, url, PINNED);
  });
  secure.on('error', (e: NodeJS.ErrnoException) => {
    if (secured) return;
    const refused = REFUSED_CERT.test(String(e.code));
    if (refused) p.passing.add(url.host);
    unopened(p, url, refused ? NOT_TRUSTED : `TLS: ${e.message}`);
  });
  p.raw.set(secure, client);
}

/** A tunnel whose TLS never opened, as its one line. */
function unopened(p: ProxyState, url: URL, error: string, rule?: string) {
  p.folder.line({
    at: Date.now(),
    method: 'CONNECT',
    url: addressOf(url),
    status: 0,
    ms: 0,
    bytes: 0,
    n: p.next(),
    error,
    ...(rule && { how: 'failed', rule }),
  });
}

/**
 * A connection to a host whose app took no certificate of the capture's: passed through as it is, with its host, how
 * long it lasted and its bytes logged. A rule takes it by its host alone, and does anything but answer for the host:
 * a failure on the connection, a wait, or another host; the throttle slows it and loses it as it does a request.
 */
async function passThrough(p: ProxyState, url: URL, client: Socket, head: Buffer) {
  const c = p.folder.control();
  if (!c) return void client.destroy();
  const n = p.next();
  const started = Date.now();
  p.folder.line({ begin: n, at: started, method: 'CONNECT', url: addressOf(url) });
  const rule = p.book(c).takeHost(url, (r) => r.status === undefined);
  const lost = Link.lost(c.throttle);
  const unruled = !rule && c.unmatched === 'fail';
  const fail: NetworkFail | undefined = lost ? 'reset' : unruled ? 'offline' : rule?.fail;
  let down = 0;
  let ended = false;
  const end = (error?: string) => {
    if (ended) return;
    ended = true;
    p.folder.line({
      at: Date.now(),
      method: 'CONNECT',
      url: addressOf(url),
      status: fail || error ? 0 : 200,
      ms: Date.now() - started,
      bytes: down,
      n,
      ...(error && { error }),
      how: lost ? 'lost' : unruled ? 'unmatched' : fail ? 'failed' : rule?.to ? 'sent' : 'passed',
      ...(rule && { rule: rule.id }),
      ...(rule?.to && { to: rule.to.host }),
    });
  };
  client.once('close', () => end());
  await sleep((rule?.delayMs ?? 0) + p.link.waitMs(c.throttle, head.length));
  if (client.destroyed) return;
  if (fail === 'dns') {
    client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
    end(FAILED.dns);
    return;
  }
  if (fail === 'offline' || fail === 'reset' || fail === 'tls') {
    if (fail === 'offline') client.destroy();
    else p.reset(client);
    end(FAILED[fail]);
    return;
  }
  const target = new URL(url);
  if (rule?.to) {
    target.hostname = rule.to.host;
    if (rule.to.port !== undefined) target.port = String(rule.to.port);
  }
  const refused = p.refusal(target, !!rule?.to, client);
  if (refused) {
    client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
    end(refused);
    return;
  }
  const server = p.dial(target);
  server.once('error', (e) => {
    client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
    end(e.message);
  });
  server.once('connect', () => {
    client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    if (fail === 'timeout' || fail === 'stall')
      return void heldUntil(client, p.holdMs).then(() => {
        client.destroy();
        server.destroy();
        end(FAILED[fail]);
      });
    if (head.length > 0) server.write(head);
    void flow(p, client, server, UP, c.throttle?.up ?? 0, () => undefined);
    void flow(p, server, client, DOWN, c.throttle?.down ?? 0, (b) => {
      down += b;
      // where a rule cuts it, the server's first part reaches the app and nothing after it
      if (fail === 'cut') {
        client.destroy();
        server.destroy();
        end(FAILED.cut);
      }
    });
    server.once('close', () => {
      client.end();
      end();
    });
  });
  client.once('close', () => server.destroy());
}

/** Bytes one way at the throttle's pace, each part counted as it passes. */
async function flow(
  p: ProxyState,
  from: Socket,
  to: Socket,
  way: typeof UP | typeof DOWN,
  rate: number,
  counted: (bytes: number) => void,
) {
  try {
    for await (const chunk of from as AsyncIterable<Buffer>) {
      await sleep(p.link.passed(way, rate, chunk.length) - Date.now());
      if (to.destroyed) return;
      const room = to.write(chunk);
      counted(chunk.length);
      if (!room)
        await new Promise((r) => {
          to.once('drain', r);
          to.once('close', r);
        });
    }
  } catch {
    // one side reset: the close that follows ends it
  }
}
