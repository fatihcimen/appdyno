import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import {
  createServer,
  request,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { connect, type AddressInfo, type LookupFunction, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect as tlsConnect } from 'node:tls';
import { promisify } from 'node:util';
import { gzipSync } from 'node:zlib';
import type { NetworkControl } from '@appdyno/core';
import { startProxy, type ProxyOptions, type RunningProxy } from '../../src/proxy/server.js';
import { serverName } from '../../src/proxy/reach.js';
import { sessionCa } from '../../src/proxy/tls.js';

/** Every name is this Mac, where the test's servers listen. */
export const testLookup: LookupFunction = (_host, options, done) => {
  if ((options as { all?: boolean }).all)
    (done as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, [
      { address: '127.0.0.1', family: 4 },
    ]);
  else done(null, '127.0.0.1', 4);
};

export function tell(dir: string, control: NetworkControl) {
  writeFileSync(join(dir, 'control.json.new'), JSON.stringify(control));
  renameSync(join(dir, 'control.json.new'), join(dir, 'control.json'));
}

/** A folder for a capture, as `captureFolder` makes one, told what the test says. */
export function folder(control: NetworkControl = { bodies: true, rules: [] }) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-proxy-'));
  mkdirSync(join(dir, 'bodies'));
  tell(dir, control);
  return dir;
}

export const log = (dir: string) => readFileSync(join(dir, 'log.jsonl'), 'utf8');

const listen = (s: Server) =>
  new Promise<number>((r) => s.listen(0, '127.0.0.1', () => r((s.address() as AddressInfo).port)));

/**
 * What a test's server answers: a big text, a request said back as JSON, its headers too, or zipped where the request
 * takes that or whatever it takes; a WebSocket's upgrade, then an echo.
 */
function respond(req: IncomingMessage, res: ServerResponse) {
  const parts: Buffer[] = [];
  req.on('data', (c: Buffer) => parts.push(c));
  req.on('end', () => {
    const body = Buffer.concat(parts).toString();
    if (req.url === '/cookies') {
      res.setHeader('Set-Cookie', ['a=1; Path=/', 'b=2; Path=/']);
      res.end('two');
      return;
    }
    // a stream of events, in writes that split them anywhere
    if (req.url === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write('event: tick\ndata: one\n');
      setTimeout(() => res.write('\ndata: two\ndata: lines\n\n: a comment\n\n'), 20);
      setTimeout(() => res.end('data: three\r\n\r\n'), 40);
      return;
    }
    // a stream whose server says what it is only with its first event, as a session tells an app only then
    if (req.url === '/events-quiet') {
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.end('data: late\n\n');
      }, 400);
      return;
    }
    // a stream that says what it is at once and sends its first event only later
    if (req.url === '/events-late') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.flushHeaders();
      setTimeout(() => res.end('data: late\n\n'), 400);
      return;
    }
    if (req.url === '/big') {
      res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Length': '100000' });
      res.end('x'.repeat(100_000));
      return;
    }
    // JSON over 4 MB, with its length stated or none
    if (req.url === '/huge' || req.url === '/huge-chunked') {
      const json = JSON.stringify({ data: { plan: 'free' }, pad: 'x'.repeat(5 * 1024 * 1024) });
      res.writeHead(200, {
        'Content-Type': 'application/json',
        ...(req.url === '/huge' && { 'Content-Length': String(json.length) }),
      });
      res.end(json);
      return;
    }
    if (req.url === '/zipped' || req.url === '/always-zipped') {
      const zipped =
        req.url === '/always-zipped' || (req.headers['accept-encoding'] ?? '').includes('gzip');
      const json = Buffer.from(JSON.stringify({ data: { plan: 'free' }, asked: req.headers }));
      const sent = zipped ? gzipSync(json) : json;
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Content-Length': String(sent.length),
        ...(zipped && { 'Content-Encoding': 'gzip' }),
      });
      res.end(sent);
      return;
    }
    const said = JSON.stringify({ path: req.url, method: req.method, body });
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Content-Length': String(said.length),
    });
    res.end(said);
  });
}

/** A WebSocket frame as a server sends one, or masked as a client does. */
export function frame(
  opcode: number,
  payload: Buffer | string,
  o: { fin?: boolean; mask?: boolean } = {},
) {
  const body = Buffer.from(payload);
  const n = body.length;
  const size = n > 0xffff ? 127 : n > 125 ? 126 : n;
  const length = Buffer.alloc(size === 127 ? 8 : size === 126 ? 2 : 0);
  if (size === 127) length.writeBigUInt64BE(BigInt(n));
  else if (size === 126) length.writeUInt16BE(n);
  const mask = o.mask ? Buffer.from([0x37, 0xfa, 0x21, 0x3d]) : Buffer.alloc(0);
  const head = Buffer.from([(o.fin === false ? 0 : 0x80) | opcode, (o.mask ? 0x80 : 0) | size]);
  return Buffer.concat([
    head,
    length,
    mask,
    o.mask ? body.map((b, i) => b ^ (mask[i % 4] ?? 0)) : body,
  ]);
}

/** The headers of each WebSocket upgrade the test server was asked for. */
export const upgradesAsked: IncomingMessage['headers'][] = [];

function upgraded(req: IncomingMessage, socket: Socket) {
  upgradesAsked.push(req.headers);
  // a socket that talks: a text, three bytes, a text in two parts with a ping between, then a close when the app ends
  if (req.url === '/talk') {
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n',
    );
    socket.write(
      Buffer.concat([
        frame(1, 'hello'),
        frame(2, Buffer.from([1, 2, 3])),
        frame(1, 'par', { fin: false }),
        frame(9, ''),
        frame(0, 'ts'),
      ]),
    );
    socket.on('data', () => undefined);
    socket.on('end', () => socket.end(frame(8, Buffer.from([0x03, 0xe8]))));
    return;
  }
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\necho',
  );
  socket.end();
}

/**
 * A server for every host: plain on one port, TLS on another, with a certificate of a CA of its own; to a client that
 * names no server, as one that asks for an address names none, a certificate for this Mac's of its own.
 */
export async function origin() {
  const caDir = mkdtempSync(join(tmpdir(), 'appdyno-origin-'));
  const ca = await sessionCa(caDir);
  const [key, cert] = [join(caDir, 'own.key'), join(caDir, 'own.pem')];
  // prettier-ignore
  await run('/usr/bin/openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1', '-days', '1']);
  const plain = createServer(respond).on('upgrade', upgraded);
  const secure = createHttpsServer(
    {
      key: readFileSync(key),
      cert: readFileSync(cert),
      SNICallback: (name, cb) =>
        void ca.leaf(name).then(
          (c) => cb(null, c),
          (e: unknown) => cb(e as Error),
        ),
    },
    respond,
  ).on('upgrade', upgraded);
  const [http, https] = await Promise.all([listen(plain), listen(secure)]);
  return {
    http,
    https,
    ca: `${readFileSync(ca.certFile, 'utf8')}${readFileSync(cert, 'utf8')}`,
    close: () => {
      for (const s of [plain, secure]) {
        s.closeAllConnections();
        s.close();
      }
    },
  };
}

export type Answer =
  | { status: number; headers: Record<string, string | string[] | undefined>; body: string }
  | { error: string };

const collect = (res: IncomingMessage, done: (a: Answer) => void) => {
  const parts: Buffer[] = [];
  res.on('data', (c: Buffer) => parts.push(c));
  res.on('end', () =>
    done({
      status: res.statusCode ?? 0,
      headers: res.headers,
      body: Buffer.concat(parts).toString(),
    }),
  );
  res.on('error', (e) => done({ error: e.message }));
};

/** A plain request through the proxy, as an app that keeps the system's proxy sends one. */
export function viaProxy(
  port: number,
  url: string,
  o: { method?: string; headers?: Record<string, string>; body?: string | Buffer } = {},
): Promise<Answer> {
  return new Promise((resolve) => {
    const r = request({
      host: '127.0.0.1',
      port,
      method: o.method ?? 'GET',
      path: url,
      headers: { Host: new URL(url).host, ...o.headers },
      agent: false,
    });
    r.on('response', (res) => collect(res, resolve));
    r.on('error', (e) => resolve({ error: e.message }));
    r.end(o.body);
  });
}

/** An HTTPS request through the proxy's tunnel, by a client that trusts `ca`. */
export function viaTunnel(
  port: number,
  url: string,
  ca: string,
  o: { method?: string; body?: string; headers?: Record<string, string> } = {},
): Promise<Answer> {
  const u = new URL(url);
  return new Promise((resolve) => {
    const c = request({
      host: '127.0.0.1',
      port,
      method: 'CONNECT',
      path: `${u.hostname}:${u.port || 443}`,
      agent: false,
    });
    c.on('error', (e) => resolve({ error: e.message }));
    c.on('connect', (res, socket) => {
      if (res.statusCode !== 200) {
        resolve({ status: res.statusCode ?? 0, headers: res.headers, body: '' });
        return;
      }
      // an address is no server's name: the certificate is checked for it all the same
      const secure = tlsConnect({
        socket,
        host: u.hostname,
        servername: serverName(u.hostname),
        ca,
      });
      secure.on('error', (e: Error) => resolve({ error: e.message }));
      const r = request({
        createConnection: () => secure,
        method: o.method ?? 'GET',
        path: `${u.pathname}${u.search}`,
        headers: { Host: u.host, ...o.headers },
      });
      r.on('response', (out) =>
        collect(out, (a) => {
          resolve(a);
          secure.destroy();
        }),
      );
      r.on('error', (e) => resolve({ error: e.message }));
      r.end(o.body);
    });
    c.end();
  });
}

/** A request written by hand to the proxy, and all that comes back until it closes or a second has passed. */
export function raw(port: number, url: string, headers: Record<string, string> = {}) {
  return new Promise<string>((resolve) => {
    const s = connect(port, '127.0.0.1');
    let got = '';
    s.on('data', (d: Buffer) => (got += d.toString()));
    s.on('error', () => undefined);
    s.on('close', () => resolve(got));
    setTimeout(() => s.destroy(), 1_000);
    const lines = [
      `GET ${url} HTTP/1.1`,
      `Host: ${new URL(url).host}`,
      ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`),
    ];
    s.write(`${lines.join('\r\n')}\r\n\r\n`);
  });
}

const run = promisify(execFile);

/** curl through the proxy, trusting only `ca`: it refuses the capture's certificate in its handshake. */
export const curl = (port: number, url: string, ca: string) => {
  const file = join(mkdtempSync(join(tmpdir(), 'appdyno-ca-')), 'ca.pem');
  writeFileSync(file, ca);
  return run('/usr/bin/curl', [
    '-sS',
    '--max-time',
    '10',
    '-o',
    '/dev/null',
    '-w',
    '%{http_code}',
    '--cacert',
    file,
    '--proxy',
    `http://127.0.0.1:${port}`,
    url,
  ]).then(
    (r) => r.stdout,
    (e: unknown) => `error: ${(e as { stderr?: string }).stderr ?? ''}`,
  );
};

/** A proxy on a folder for a test, every name this Mac, a failure that holds held a short while. */
export const proxyFor = (dir: string, o: Partial<ProxyOptions> = {}): Promise<RunningProxy> =>
  startProxy({ dir, lookup: testLookup, holdMs: 1_000, ...o });
