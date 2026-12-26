import { mkdtempSync, readFileSync } from 'node:fs';
import { request } from 'node:http';
import {
  connect,
  createSecureServer,
  type IncomingHttpHeaders,
  type ServerHttp2Session,
  type Settings,
} from 'node:http2';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect as tlsConnect, type TLSSocket } from 'node:tls';
import { sessionCa } from '../../src/proxy/tls.js';

/** What a test's own session may hold unsent, in MB: the proxy's are Node's own. */
const SESSION_MB = 128;

/**
 * A server for every host that speaks HTTP/2 alone, with certificates of a CA of its own: a request said back as JSON,
 * its body whole on `/echo`, 100 kB on `/big`, two events on `/events`, and on `/trailers` a body with trailers after
 * it, as gRPC answers.
 */
export async function h2Origin() {
  const ca = await sessionCa(mkdtempSync(join(tmpdir(), 'appdyno-h2-origin-')));
  /** The headers of each request it was asked, the last one last. */
  const asked: IncomingHttpHeaders[] = [];
  const sessions = new Set<ServerHttp2Session>();
  const server = createSecureServer({
    // it answers long bodies whole, many at once: more than the 10 MB a session may hold unsent by default
    maxSessionMemory: SESSION_MB,
    SNICallback: (name, cb) =>
      void ca.leaf(name).then(
        (c) => cb(null, c),
        (e: unknown) => cb(e as Error),
      ),
  });
  server.on('session', (s) => {
    sessions.add(s);
    s.once('close', () => sessions.delete(s));
  });
  server.on('stream', (stream, headers) => {
    asked.push(headers);
    stream.on('error', () => undefined);
    const path = String(headers[':path']);
    const parts: Buffer[] = [];
    stream.on('data', (c: Buffer) => parts.push(c));
    stream.on('end', () => {
      if (stream.destroyed) return;
      if (path === '/trailers') {
        stream.respond(
          { ':status': 200, 'content-type': 'application/grpc' },
          { waitForTrailers: true },
        );
        stream.on('wantTrailers', () =>
          stream.sendTrailers({ 'grpc-status': '0', 'grpc-message': 'fine' }),
        );
        stream.end('said');
        return;
      }
      if (path === '/big') {
        stream.respond({
          ':status': 200,
          'content-type': 'text/plain',
          'content-length': '100000',
        });
        stream.end('x'.repeat(100_000));
        return;
      }
      if (path === '/events') {
        stream.respond({ ':status': 200, 'content-type': 'text/event-stream' });
        stream.write('event: tick\ndata: one\n\n');
        setTimeout(() => stream.end('data: two\n\n'), 30);
        return;
      }
      const body = Buffer.concat(parts);
      if (path === '/echo') {
        stream.respond({ ':status': 200, 'content-type': 'application/octet-stream' });
        stream.end(body);
        return;
      }
      const said = JSON.stringify({
        path,
        method: headers[':method'],
        body: body.length > 1_000 ? `${body.length} bytes` : body.toString(),
        by: 'h2',
      });
      stream.respond({
        ':status': 200,
        'content-type': 'application/json',
        'content-length': String(Buffer.byteLength(said)),
      });
      stream.end(said);
    });
  });
  const port = await new Promise<number>((r) =>
    server.listen(0, '127.0.0.1', () => r((server.address() as AddressInfo).port)),
  );
  return {
    port,
    ca: readFileSync(ca.certFile, 'utf8'),
    asked,
    close: () => {
      for (const s of sessions) s.destroy();
      server.close();
    },
  };
}

/**
 * What one stream brought an app, and the code its stream closed with: 0 where it ended as it should, else the reset's,
 * and one cancelled still ends for its reader, with what came before.
 */
export type H2Answer = {
  status: number | undefined;
  headers: IncomingHttpHeaders;
  trailers: IncomingHttpHeaders | undefined;
  body: string;
  /** Its body's length in bytes. */
  bytes: number;
  ended: boolean;
  rst: number | undefined;
};

/** The TLS of an app's connection to `origin` through the proxy's tunnel, opened by a client that trusts `ca`. */
function tunnelled(port: number, origin: string, ca: string, alpn: string[]) {
  const u = new URL(origin);
  return new Promise<TLSSocket>((resolve, reject) => {
    const c = request({
      host: '127.0.0.1',
      port,
      method: 'CONNECT',
      path: `${u.hostname}:${u.port || 443}`,
      agent: false,
    });
    c.on('error', reject);
    c.on('connect', (res, socket) => {
      if (res.statusCode !== 200) {
        reject(new Error(`CONNECT ${res.statusCode ?? 0}`));
        return;
      }
      const secure = tlsConnect({ socket, servername: u.hostname, ca, ALPNProtocols: alpn });
      secure.on('error', reject);
      secure.once('secureConnect', () => resolve(secure));
    });
    c.end();
  });
}

/**
 * An app's connection to `origin` through the proxy's tunnel, by a client that offers `alpn` as its TLS opens: what
 * was taken of it, and with HTTP/2 each request as a stream of that one connection, with a `weight` where it says how
 * it ranks; and the settings the proxy told it. Its session alone writes to its socket.
 */
export async function h2Through(
  port: number,
  origin: string,
  ca: string,
  alpn = ['h2', 'http/1.1'],
) {
  const secure = await tunnelled(port, origin, ca, alpn);
  // as the server: its long bodies are written whole, many at once
  const session = connect(origin, { createConnection: () => secure, maxSessionMemory: SESSION_MB });
  session.on('error', () => undefined);
  return {
    proto: secure.alpnProtocol,
    close: () => session.destroy(),
    settings: (): Settings => session.remoteSettings,
    ask: (
      path: string,
      o: {
        method?: string;
        headers?: Record<string, string | string[]>;
        body?: string | Buffer;
        weight?: number;
      } = {},
    ) =>
      new Promise<H2Answer>((done) => {
        const stream = session.request(
          { ':method': o.method ?? 'GET', ':path': path, ...o.headers },
          {
            endStream: false,
            ...(o.weight !== undefined && { weight: o.weight, exclusive: true }),
          },
        );
        // said again once it is open, as a client that ranks its requests anew does
        if (o.weight !== undefined)
          stream.once('ready', () => stream.priority({ weight: 1, silent: false }));
        let headers: IncomingHttpHeaders = {};
        let trailers: IncomingHttpHeaders | undefined;
        let ended = false;
        const parts: Buffer[] = [];
        stream.on('response', (h: IncomingHttpHeaders) => (headers = h));
        stream.on('trailers', (t: IncomingHttpHeaders) => (trailers = t));
        stream.on('data', (d: Buffer) => parts.push(d));
        stream.on('end', () => (ended = true));
        stream.on('error', () => undefined);
        stream.on('close', () =>
          done({
            status: Number(headers[':status'] ?? 0) || undefined,
            headers,
            trailers,
            body: Buffer.concat(parts).toString(),
            bytes: parts.reduce((n, p) => n + p.length, 0),
            ended,
            rst: stream.rstCode,
          }),
        );
        stream.end(o.body);
      }),
  };
}

/** One HTTP/2 frame as a connection carries it. */
export type Frame = { type: number; flags: number; stream: number; payload: Buffer };

/** A frame's bytes: its payload's length, its type, its flags and its stream, then its payload. */
export function frameOf(type: number, flags: number, stream: number, payload = Buffer.alloc(0)) {
  const head = Buffer.alloc(9);
  head.writeUIntBE(payload.length, 0, 3);
  head.writeUInt8(type, 3);
  head.writeUInt8(flags, 4);
  head.writeUInt32BE(stream, 5);
  return Buffer.concat([head, payload]);
}

/**
 * An app's connection through the proxy's tunnel that speaks HTTP/2 by hand, with no session of Node's on its socket:
 * frames a session would not write are written as they are, and each frame that comes back is kept. It says its
 * preface and takes the proxy's settings by itself.
 */
export async function h2ByHand(port: number, origin: string, ca: string) {
  const secure = await tunnelled(port, origin, ca, ['h2']);
  const got: Frame[] = [];
  const waiting: { type: number; stream: number; done: (f: Frame) => void }[] = [];
  let held = Buffer.alloc(0);
  secure.on('error', () => undefined);
  secure.on('data', (d: Buffer) => {
    held = Buffer.concat([held, d]);
    while (held.length >= 9 && held.length >= 9 + held.readUIntBE(0, 3)) {
      const length = held.readUIntBE(0, 3);
      const f: Frame = {
        type: held.readUInt8(3),
        flags: held.readUInt8(4),
        stream: held.readUInt32BE(5) & 0x7fffffff,
        payload: held.subarray(9, 9 + length),
      };
      held = held.subarray(9 + length);
      got.push(f);
      // the proxy's settings, taken
      if (f.type === 4 && (f.flags & 1) === 0) secure.write(frameOf(4, 1, 0));
      const at = waiting.findIndex((w) => w.type === f.type && w.stream === f.stream);
      if (at >= 0) waiting.splice(at, 1)[0]?.done(f);
    }
  });
  secure.write(Buffer.concat([Buffer.from('PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n'), frameOf(4, 0, 0)]));
  return {
    got,
    write: (...frames: Buffer[]) => secure.write(Buffer.concat(frames)),
    /** The next frame of that type on that stream, or one that came already. */
    until: (type: number, stream: number) =>
      new Promise<Frame>((done, failed) => {
        const had = got.find((f) => f.type === type && f.stream === stream);
        if (had) {
          done(had);
          return;
        }
        waiting.push({ type, stream, done });
        secure.once('close', () => failed(new Error('the connection closed first')));
      }),
    close: () => secure.destroy(),
  };
}
