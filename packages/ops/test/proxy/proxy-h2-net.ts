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
import { connect as tlsConnect } from 'node:tls';
import { sessionCa } from '../../src/proxy/tls.js';

/**
 * A server for every host that speaks HTTP/2 alone, with certificates of a CA of its own: a request said back as JSON,
 * 100 kB on `/big`, two events on `/events`, and on `/trailers` a body with trailers after it, as gRPC answers.
 */
export async function h2Origin() {
  const ca = await sessionCa(mkdtempSync(join(tmpdir(), 'appdyno-h2-origin-')));
  /** The headers of each request it was asked, the last one last. */
  const asked: IncomingHttpHeaders[] = [];
  const sessions = new Set<ServerHttp2Session>();
  const server = createSecureServer({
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

/** What one stream brought an app: all of it where `ended`, else what came before its stream was reset with `rst`. */
export type H2Answer = {
  status: number | undefined;
  headers: IncomingHttpHeaders;
  trailers: IncomingHttpHeaders | undefined;
  body: string;
  ended: boolean;
  rst: number | undefined;
};

/**
 * An app's connection to `origin` through the proxy's tunnel, by a client that trusts `ca` and offers `alpn` as its
 * TLS opens: what was taken of it, and with HTTP/2 each request as a stream of that one connection, with a `weight`
 * where it says how it ranks; the settings the proxy told it; and bytes written to the connection as they are.
 */
export function h2Through(port: number, origin: string, ca: string, alpn = ['h2', 'http/1.1']) {
  const u = new URL(origin);
  return new Promise<{
    proto: string | false | null;
    ask: (
      path: string,
      o?: {
        method?: string;
        headers?: Record<string, string | string[]>;
        body?: string | Buffer;
        weight?: number;
      },
    ) => Promise<H2Answer>;
    settings: () => Settings;
    write: (bytes: Buffer) => boolean;
    close: () => void;
  }>((resolve, reject) => {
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
      secure.once('secureConnect', () => {
        const session = connect(origin, { createConnection: () => secure });
        session.on('error', () => undefined);
        resolve({
          proto: secure.alpnProtocol,
          close: () => session.destroy(),
          settings: () => session.remoteSettings,
          write: (bytes) => secure.write(bytes),
          ask: (path, o = {}) =>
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
                  ended,
                  rst: stream.rstCode,
                }),
              );
              stream.end(o.body);
            }),
        });
      });
    });
    c.end();
  });
}
