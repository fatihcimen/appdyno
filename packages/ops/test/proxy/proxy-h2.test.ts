import { mkdtempSync, readFileSync } from 'node:fs';
import { request } from 'node:http';
import { connect, constants, createSecureServer } from 'node:http2';
import { createServer as createNetServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect as tlsConnect } from 'node:tls';
import { letGo, listHeld, must, probeEntries, sleep, type NetworkControl } from '@appdyno/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ruleLine, rulesOf } from '../../src/network-rules.js';
import type { RunningProxy } from '../../src/proxy/server.js';
import { sessionCa } from '../../src/proxy/tls.js';
import { FAILED } from '../../src/proxy/wire.js';
import { frameOf, h2ByHand, h2Origin, h2Through } from './proxy-h2-net.js';
import { folder, log, origin, proxyFor, tell, viaTunnel } from './proxy-net.js';

const entries = (dir: string) => probeEntries(log(dir));
const last = (dir: string) => must(entries(dir).at(-1), 'an entry');
/** The last request once every one has ended. */
const ended = async (dir: string) => {
  for (let i = 0; i < 100 && entries(dir).some((e) => e.inFlight); i++) await sleep(20);
  return last(dir);
};
const detailOf = (dir: string) => {
  const line = JSON.parse(log(dir).trim().split('\n').at(-1) ?? '{}') as { detail?: string };
  return JSON.parse(
    readFileSync(join(dir, 'bodies', `${String(line.detail)}.json`), 'utf8'),
  ) as Record<string, unknown>;
};
const control = (rules: string[], more: Partial<NetworkControl> = {}): NetworkControl => ({
  bodies: true,
  rules: rulesOf(rules.map(ruleLine)),
  ...more,
});

describe("a secure HTTP/2 server of Node's that never listens, given a connection as it came", () => {
  it('ends its TLS, and answers by HTTP/2 or HTTP/1.1 as the client asked there', async () => {
    const ca = await sessionCa(mkdtempSync(join(tmpdir(), 'appdyno-h2-bare-')));
    const leaf = await ca.pem('bare.test');
    const tcp = createNetServer((raw) => {
      raw.on('error', () => undefined);
      const h2 = createSecureServer({ ...leaf, allowHTTP1: true }, (req, res) =>
        res.end(`${req.method} ${req.url} ${req.httpVersion}`),
      );
      h2.emit('connection', raw);
    });
    const port = await new Promise<number>((r) =>
      tcp.listen(0, '127.0.0.1', () => r((tcp.address() as AddressInfo).port)),
    );
    const opened = (alpn: string[]) =>
      tlsConnect({
        port,
        host: '127.0.0.1',
        servername: 'bare.test',
        ca: readFileSync(ca.certFile),
        ALPNProtocols: alpn,
      });
    const secure = opened(['h2', 'http/1.1']);
    const session = connect('https://bare.test', { createConnection: () => secure });
    try {
      const body = await new Promise<string>((resolve, reject) => {
        const stream = session.request({ ':path': '/x' });
        let got = '';
        stream.setEncoding('utf8');
        stream.on('data', (d: string) => (got += d));
        stream.on('end', () => resolve(got));
        stream.on('error', reject);
      });
      expect(secure.alpnProtocol).toBe('h2');
      expect(body).toBe('GET /x 2.0');
      const plain = opened(['http/1.1']);
      const said = await new Promise<string>((resolve, reject) => {
        const r = request({
          createConnection: () => plain,
          path: '/y',
          headers: { host: 'bare.test' },
        });
        r.on('error', reject);
        r.on('response', (res) => {
          let got = '';
          res.setEncoding('utf8');
          res.on('data', (d: string) => (got += d));
          res.on('end', () => resolve(got));
        });
        r.end();
      });
      plain.destroy();
      expect(said).toBe('GET /y 1.1');
    } finally {
      session.destroy();
      tcp.close();
    }
  });
});

describe("appdyno's proxy, for an app that asks for HTTP/2", () => {
  let web: Awaited<ReturnType<typeof origin>>;
  let two: Awaited<ReturnType<typeof h2Origin>>;
  let dir: string;
  let proxy: RunningProxy;
  let ca: string;
  /** A server that speaks HTTP/2, and one that speaks HTTP/1.1 alone. */
  const h2 = (host = 'two.test') => `https://${host}:${two.port}`;
  const h1 = () => `https://one.test:${web.https}`;
  const set = (rules: string[], more?: Partial<NetworkControl>) => tell(dir, control(rules, more));
  const app = (to = h2(), alpn?: string[]) => h2Through(proxy.port, to, ca, alpn);
  beforeAll(async () => {
    [web, two] = await Promise.all([origin(), h2Origin()]);
    dir = folder();
    proxy = await proxyFor(dir, { ca: `${web.ca}${two.ca}` });
    ca = readFileSync(proxy.ca.certFile, 'utf8');
  });
  afterAll(() => {
    proxy.close();
    web.close();
    two.close();
  });

  it('reads its requests whole, each a stream of one connection, sends them on by HTTP/2, and says what the app spoke', async () => {
    set([]);
    const a = await app();
    expect(a.proto).toBe('h2');
    const [post, get] = await Promise.all([
      a.ask('/v1/items?page=2', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer abc' },
        body: '{"a":1}',
      }),
      a.ask('/other'),
    ]);
    a.close();
    expect(post).toMatchObject({ status: 200, ended: true });
    expect(JSON.parse(post.body)).toEqual({
      path: '/v1/items?page=2',
      method: 'POST',
      body: '{"a":1}',
      by: 'h2',
    });
    expect(get).toMatchObject({ status: 200, ended: true });
    await ended(dir);
    const read = must(
      entries(dir).find((e) => e.method === 'POST'),
      'the POST',
    );
    expect(read).toMatchObject({ url: `${h2()}/v1/items?page=2`, status: 200, proto: 'h2' });
    // the server was asked with what the app sent, its host as HTTP/2 names one
    expect(two.asked.find((h) => h[':method'] === 'POST')).toMatchObject({
      ':authority': `two.test:${two.port}`,
      ':path': '/v1/items?page=2',
      authorization: 'Bearer abc',
    });
  });

  it("keeps a request's headers as HTTP/1.1 names them, its host among them", async () => {
    set([]);
    const a = await app();
    await a.ask('/kept', { headers: { 'x-mine': 'yes' } });
    a.close();
    await ended(dir);
    const d = detailOf(dir);
    expect(d.requestHeaders).toMatchObject({ host: `two.test:${two.port}`, 'x-mine': 'yes' });
    expect(Object.keys(d.requestHeaders as object).filter((k) => k.startsWith(':'))).toEqual([]);
    expect(JSON.parse(String(d.responseBody))).toMatchObject({ path: '/kept' });
  });

  it('says HTTP/1.1 of a client that asks for no other', async () => {
    set([]);
    const r = await viaTunnel(proxy.port, `${h1()}/plain`, ca);
    expect(r).toMatchObject({ status: 200 });
    expect(await ended(dir)).toMatchObject({ url: `${h1()}/plain`, status: 200, proto: 'h1' });
  });

  it('sends on as HTTP/1.1 to a server that speaks that alone, its cookies in one header', async () => {
    set([]);
    const a = await app(h1());
    expect(a.proto).toBe('h2');
    // twice: the second finds the host known for what it speaks
    await a.ask('/zipped');
    const got = await a.ask('/zipped', { headers: { cookie: ['a=1', 'b=2'] } });
    a.close();
    expect(got).toMatchObject({ status: 200, ended: true });
    const said = JSON.parse(got.body) as { asked: Record<string, string> };
    expect(said.asked).toMatchObject({ host: `one.test:${web.https}`, cookie: 'a=1; b=2' });
    expect(await ended(dir)).toMatchObject({ status: 200, proto: 'h2' });
  });

  it('answers, delays, changes and sends elsewhere by the rules, as it does a request of HTTP/1.1', async () => {
    set([
      'two.test/answer status=201 body="{\\"ok\\":true}" header="X-One: 1"',
      'two.test/slow delayMs=300',
      'two.test/set set="by=changed" set="request X-Asked: yes" set="X-Changed: yes"',
      `elsewhere.test to=two.test:${two.port}`,
      'two.test/dns fail=dns',
    ]);
    const a = await app();
    const mocked = await a.ask('/answer');
    expect(mocked).toMatchObject({ status: 201, body: '{"ok":true}', ended: true });
    expect(mocked.headers['x-one']).toBe('1');
    expect(await ended(dir)).toMatchObject({ status: 201, how: 'mocked', proto: 'h2' });
    const before = Date.now();
    expect(await a.ask('/slow')).toMatchObject({ status: 200 });
    expect(Date.now() - before).toBeGreaterThanOrEqual(290);
    expect(await ended(dir)).toMatchObject({ how: 'delayed' });
    const changed = await a.ask('/set');
    expect(changed).toMatchObject({ status: 200, ended: true });
    expect(JSON.parse(changed.body)).toMatchObject({ path: '/set', by: 'changed' });
    expect(changed.headers).toMatchObject({
      'x-changed': 'yes',
      'content-length': String(Buffer.byteLength(changed.body)),
    });
    expect(two.asked.at(-1)).toMatchObject({ 'x-asked': 'yes' });
    expect(await ended(dir)).toMatchObject({ how: 'changed' });
    expect(await a.ask('/dns')).toMatchObject({ status: 502, ended: true });
    expect(await ended(dir)).toMatchObject({ how: 'failed', error: FAILED.dns });
    a.close();
    const b = await app(h2('elsewhere.test'));
    expect(await b.ask('/moved')).toMatchObject({ status: 200 });
    b.close();
    expect(await ended(dir)).toMatchObject({ how: 'sent', to: `two.test:${two.port}` });
    expect(two.asked.at(-1)).toMatchObject({ ':authority': `two.test:${two.port}` });
  });

  it('fails a request each way a rule names on its stream alone, and the connection goes on', async () => {
    set([
      '*/offline fail=offline',
      '*/reset fail=reset',
      '*/tls fail=tls',
      '*/timeout fail=timeout',
      '*/stall fail=stall',
    ]);
    const a = await app();
    for (const [fail, code] of [
      ['offline', constants.NGHTTP2_CANCEL],
      ['reset', constants.NGHTTP2_INTERNAL_ERROR],
      ['tls', constants.NGHTTP2_INTERNAL_ERROR],
      // held until the app gives up, here the test's hold
      ['timeout', constants.NGHTTP2_CANCEL],
    ] as const) {
      expect(await a.ask(`/${fail}`), fail).toMatchObject({ status: undefined, rst: code });
      expect(await ended(dir)).toMatchObject({ how: 'failed', error: FAILED[fail] });
      // the same connection takes the next
      expect(await a.ask('/fine'), fail).toMatchObject({ status: 200, ended: true });
    }
    // the server's headers come, then nothing
    const stalled = await a.ask('/stall');
    expect(stalled).toMatchObject({ status: 200, body: '', rst: constants.NGHTTP2_CANCEL });
    expect(await ended(dir)).toMatchObject({ status: 200, error: FAILED.stall });
    expect(await a.ask('/fine')).toMatchObject({ status: 200, ended: true });
    a.close();
  });

  it('cuts an answer half way: what was passed reaches the app before its stream is reset', async () => {
    set(['*/big fail=cut']);
    const a = await app();
    const cut = await a.ask('/big');
    expect(cut).toMatchObject({ status: 200, rst: constants.NGHTTP2_CANCEL });
    expect(cut.body).toHaveLength(50_000);
    expect(await ended(dir)).toMatchObject({ error: FAILED.cut, bytes: 50_000 });
    expect(await a.ask('/fine')).toMatchObject({ status: 200, ended: true });
    a.close();
  });

  it("loses a request by the throttle on its stream alone, and paces an answer's body", async () => {
    set([], { throttle: { delayMs: [200, 200], down: 100_000, up: 0, loss: 0 } });
    const a = await app();
    const before = Date.now();
    const big = await a.ask('/big');
    expect(big).toMatchObject({ status: 200, ended: true });
    expect(big.body).toHaveLength(100_000);
    // a wait of 200 ms, then 100 kB at 100 kB a second
    expect(Date.now() - before).toBeGreaterThanOrEqual(1_100);
    set([], { throttle: { delayMs: [0, 0], down: 0, up: 0, loss: 100 } });
    const lost = await a.ask('/x');
    expect(lost).toMatchObject({ status: undefined, rst: constants.NGHTTP2_INTERNAL_ERROR });
    expect(await ended(dir)).toMatchObject({ how: 'lost', error: FAILED.reset });
    set([]);
    expect(await a.ask('/fine')).toMatchObject({ status: 200, ended: true });
    a.close();
  });

  it('lets a small request through while a long upload of the same connection waits unread', async () => {
    set(['two.test/up delayMs=1500']);
    const a = await app();
    // more than a stream's own 64 kB may hold unread: Node gives a connection's window back as bytes come, so one
    // stream that waits holds its own alone
    const up = a.ask('/up', { method: 'POST', body: Buffer.alloc(200_000, 7) });
    await sleep(200);
    const before = Date.now();
    expect(await a.ask('/echo', { method: 'POST', body: 'hi' })).toMatchObject({ status: 200 });
    expect(Date.now() - before).toBeLessThan(1_000);
    const sent = await up;
    expect(sent).toMatchObject({ status: 200, ended: true });
    expect(JSON.parse(sent.body)).toMatchObject({ body: '200000 bytes' });
    a.close();
  });

  it('carries many requests at once with long bodies each way, on one connection, and goes on', async () => {
    set([]);
    const a = await app();
    const body = Buffer.alloc(1024 * 1024, 7);
    for (let round = 0; round < 3; round++) {
      const got = await Promise.all(
        Array.from({ length: 24 }, () => a.ask('/echo', { method: 'POST', body })),
      );
      expect(got.map((g) => [g.status, g.bytes])).toEqual(got.map(() => [200, body.length]));
    }
    // and with its answers kept to the throttle's pace, each stream waiting on the link
    set([], { throttle: { delayMs: [0, 0], down: 20_000_000, up: 0, loss: 0 } });
    const paced = await Promise.all(
      Array.from({ length: 12 }, () => a.ask('/echo', { method: 'POST', body })),
    );
    expect(paced.map((g) => g.bytes)).toEqual(paced.map(() => body.length));
    set([]);
    expect(await a.ask('/fine')).toMatchObject({ status: 200, ended: true });
    a.close();
    await ended(dir);
  }, 60_000);

  it("gives a rule's long answers, several at once on one connection, whole", async () => {
    // 36 MB in all, each written to its stream whole: more than Node lets a connection hold unsent by default
    const body = 'x'.repeat(6 * 1024 * 1024);
    const rules = rulesOf([ruleLine('two.test/long status=200 body=x')]).map((r) => ({
      ...r,
      body,
    }));
    tell(dir, { bodies: false, rules });
    const a = await app();
    const got = await Promise.all(Array.from({ length: 6 }, () => a.ask('/long')));
    expect(got.map((g) => [g.status, g.bytes, g.rst])).toEqual(
      got.map(() => [200, body.length, 0]),
    );
    expect(await a.ask('/long')).toMatchObject({ status: 200, bytes: body.length });
    a.close();
    await ended(dir);
  }, 60_000);

  it("hands the app the server's trailers after its body, as gRPC says its status", async () => {
    set([]);
    const a = await app();
    const asked = { method: 'POST', headers: { te: 'trailers' }, body: 'x' };
    const got = await a.ask('/trailers', asked);
    a.close();
    expect(got).toMatchObject({ status: 200, body: 'said', ended: true });
    expect(got.trailers).toMatchObject({ 'grpc-status': '0', 'grpc-message': 'fine' });
    // asked for as the app asked for them
    expect(two.asked.at(-1)).toMatchObject({ ':path': '/trailers', te: 'trailers' });
    expect(await ended(dir)).toMatchObject({ status: 200, bytes: 4 });
  });

  it('offers no WebSocket over HTTP/2: a client is told so, and opens its socket by HTTP/1.1', async () => {
    set([]);
    const a = await app();
    expect(await a.ask('/x')).toMatchObject({ status: 200 });
    // the extended CONNECT of RFC 8441, which a client may use only where the proxy's settings turn it on
    expect(a.settings().enableConnectProtocol ?? false).toBe(false);
    a.close();
  });

  it('takes a request that says how it ranks, in its headers and after, and answers it as any other', async () => {
    set([]);
    const a = await app();
    const [ranked, other] = await Promise.all([
      a.ask('/ranked', { method: 'POST', body: 'first', weight: 200 }),
      a.ask('/other'),
    ]);
    a.close();
    expect(ranked).toMatchObject({ status: 200, ended: true });
    expect(JSON.parse(ranked.body)).toMatchObject({ path: '/ranked', body: 'first' });
    expect(other).toMatchObject({ status: 200, ended: true });
    await ended(dir);
    expect(entries(dir).at(-1)?.error).toBeUndefined();
  });

  it('takes PRIORITY frames and headers that say how a request ranks, written by hand, and the connection goes on', async () => {
    set([]);
    const a = await h2ByHand(proxy.port, h2(), ca);
    const authority = `two.test:${two.port}`;
    // GET, https, then the path and the authority as they are, by their names' places in HPACK's table
    const asks = (path: string) =>
      Buffer.concat([
        Buffer.from([0x82, 0x87, 0x04, path.length]),
        Buffer.from(path),
        Buffer.from([0x01, authority.length]),
        Buffer.from(authority),
      ]);
    // it depends on stream 0, with weight 16
    const rank = Buffer.from([0, 0, 0, 0, 15]);
    a.write(
      // HEADERS that end the stream and the headers, with a priority before them
      frameOf(1, 0x25, 1, Buffer.concat([rank, asks('/ranked')])),
      // PRIORITY of that stream, and of one not yet opened
      frameOf(2, 0, 1, rank),
      frameOf(2, 0, 99, rank),
    );
    // its answer's headers start with status 200, as HPACK's table has it
    expect((await a.until(1, 1)).payload[0]).toBe(0x88);
    a.write(frameOf(1, 0x05, 3, asks('/after')));
    expect((await a.until(1, 3)).payload[0]).toBe(0x88);
    // no stream reset, and the connection not told to go away
    expect(a.got.filter((f) => f.type === 3 || f.type === 7)).toEqual([]);
    a.close();
    expect(await ended(dir)).toMatchObject({ url: `${h2()}/after`, status: 200, proto: 'h2' });
  });

  it('holds a request until it is let go, and reads a stream of events as it passes', async () => {
    set(['two.test/held hold']);
    const a = await app();
    const sent = a.ask('/held');
    let key: string | undefined;
    for (let i = 0; i < 200 && !key; i++) {
      key = listHeld(dir)[0]?.key;
      if (!key) await sleep(10);
    }
    expect(last(dir)).toMatchObject({ inFlight: true, holding: { at: 'request' }, proto: 'h2' });
    expect(await letGo(dir, must(key, 'a held request'), { said: 'let go' })).toBe('taken');
    expect(await sent).toMatchObject({ status: 200, ended: true });
    expect(await ended(dir)).toMatchObject({ status: 200, how: 'held', held: 'let go' });
    set([]);
    const events = await a.ask('/events');
    a.close();
    expect(events.body).toBe('event: tick\ndata: one\n\ndata: two\n\n');
    expect(await ended(dir)).toMatchObject({ kind: 'sse', messages: { in: 2, out: 0 } });
  });

  it('writes no line of its own for a connection that asked a request, as the app ends it', async () => {
    set([]);
    const before = entries(dir).length;
    const a = await app();
    await a.ask('/asked');
    a.close();
    await sleep(200);
    await ended(dir);
    expect(
      entries(dir)
        .slice(before)
        .map((e) => e.method),
    ).toEqual(['GET']);
  });

  it('ends as it is closed while an app keeps its connection open, with no wait to cut it', async () => {
    const own = await proxyFor(folder(), { ca: two.ca });
    const a = await h2Through(own.port, h2(), readFileSync(own.ca.certFile, 'utf8'));
    expect(await a.ask('/x')).toMatchObject({ status: 200 });
    const before = Date.now();
    own.close();
    await own.closed;
    expect(Date.now() - before).toBeLessThan(1_500);
  });
});
