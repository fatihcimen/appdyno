import { request } from 'node:http';
import { connect as tlsConnect } from 'node:tls';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { must, probeEntries, probeUnseen, sleep, type NetworkControl } from '@appdyno/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MOCK_VECTORS } from '@appdyno/testing/mock-vectors.js';
import { controlLines } from '../../src/network-answer.js';
import { howOf } from '../../src/network-line.js';
import { ruleLine, rulesOf } from '../../src/network-rules.js';
import { FAILED } from '../../src/proxy/wire.js';
import type { RunningProxy } from '../../src/proxy/server.js';
import { NOT_TRUSTED, PINNED } from '../../src/proxy/tunnel.js';
import {
  curl,
  folder,
  log,
  origin,
  proxyFor,
  raw,
  tell,
  viaProxy,
  viaTunnel,
} from './proxy-net.js';

const entries = (dir: string) => probeEntries(log(dir));
const last = (dir: string) => must(entries(dir).at(-1), 'an entry');
/** The last request once every one has ended: a connection's line is written as its two sides close. */
const ended = async (dir: string) => {
  for (let i = 0; i < 100 && entries(dir).some((e) => e.inFlight); i++) await sleep(20);
  return last(dir);
};
const detailOf = (dir: string) => {
  const line = JSON.parse(log(dir).trim().split('\n').at(-1) ?? '{}') as { detail?: string };
  const name = String(line.detail);
  return JSON.parse(readFileSync(join(dir, 'bodies', `${name}.json`), 'utf8')) as Record<
    string,
    unknown
  >;
};
const control = (rules: string[], more: Partial<NetworkControl> = {}): NetworkControl => ({
  bodies: true,
  rules: rulesOf(rules.map(ruleLine)),
  ...more,
});

describe("appdyno's proxy", () => {
  let web: Awaited<ReturnType<typeof origin>>;
  let dir: string;
  let proxy: RunningProxy;
  const http = (path: string, host = 'api.test') => `http://${host}:${web.http}${path}`;
  const https = (path: string, host = 'secure.test') => `https://${host}:${web.https}${path}`;
  const set = (rules: string[], more?: Partial<NetworkControl>) => tell(dir, control(rules, more));
  beforeAll(async () => {
    web = await origin();
    dir = folder();
    proxy = await proxyFor(dir, { ca: web.ca });
  });
  afterAll(() => {
    proxy.close();
    web.close();
  });

  it("reads plain HTTP whole, and writes it as the probe's log and bodies", async () => {
    set([]);
    const r = await viaProxy(proxy.port, http('/v1/items?page=2'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer abc' },
      body: '{"a":1}',
    });
    expect(r).toMatchObject({ status: 200 });
    expect(await ended(dir)).toMatchObject({
      method: 'POST',
      url: http('/v1/items?page=2'),
      status: 200,
    });
    const d = detailOf(dir);
    expect(d.requestBody).toBe('{"a":1}');
    expect(d.requestHeaders).toMatchObject({ Authorization: 'Bearer abc' });
    expect(JSON.parse(String(d.responseBody))).toMatchObject({
      path: '/v1/items?page=2',
      body: '{"a":1}',
    });
  });

  it('passes a header given twice as it came, twice', async () => {
    set([]);
    const r = await viaProxy(proxy.port, http('/cookies'));
    expect('headers' in r && r.headers['set-cookie']).toEqual(['a=1; Path=/', 'b=2; Path=/']);
  });

  it('keeps the whole of a long body that it passes on', async () => {
    set([]);
    const r = await viaProxy(proxy.port, http('/big'));
    expect('body' in r && r.body.length).toBe(100_000);
    expect(await ended(dir)).toMatchObject({ bytes: 100_000 });
    expect(String(detailOf(dir).responseBody)).toHaveLength(100_000);
    expect(detailOf(dir).responseBodySize).toBe(100_000);
  });

  it('reads HTTPS whole for a client that trusts the capture’s CA', async () => {
    set([]);
    const r = await viaTunnel(
      proxy.port,
      https('/secret?x=1'),
      readFileSync(proxy.ca.certFile, 'utf8'),
      {
        method: 'POST',
        body: 'hello',
      },
    );
    expect(r).toMatchObject({ status: 200 });
    expect(await ended(dir)).toMatchObject({
      method: 'POST',
      url: https('/secret?x=1'),
      status: 200,
    });
    expect(JSON.parse(String(detailOf(dir).responseBody))).toMatchObject({ body: 'hello' });
  });

  it('takes a host whose client refuses its certificate by its host from then on, and passes it through', async () => {
    set([]);
    const host = 'refusing.test';
    // the first fails in its handshake, as the app did not take the capture's certificate
    expect(await curl(proxy.port, https('/', host), web.ca)).toMatch(/^error/);
    expect(await ended(dir)).toMatchObject({
      method: 'CONNECT',
      url: `https://${host}:${web.https}`,
      error: NOT_TRUSTED,
    });
    // the next goes to the server untouched, and the app's own trust takes the server's certificate
    expect(await curl(proxy.port, https('/', host), web.ca)).toBe('200');
    expect(await ended(dir)).toMatchObject({ method: 'CONNECT', status: 200, how: 'passed' });
    expect(last(dir).bytes).toBeGreaterThan(0);
  });

  it("checks a server's certificate, and fails a client that refuses the capture's with no alert each time", async () => {
    set([]);
    // a proxy that trusts no CA of the test's server
    const checking = await proxyFor(folder());
    const r = await viaTunnel(
      checking.port,
      https('/'),
      readFileSync(checking.ca.certFile, 'utf8'),
    );
    expect(r).toMatchObject({ status: 502 });
    checking.close();
    // Node checks a certificate after its handshake and sends no alert: the proxy cannot tell it refused
    for (let i = 0; i < 2; i++)
      expect(await viaTunnel(proxy.port, https('/', 'silent.test'), web.ca)).toHaveProperty(
        'error',
      );
    expect(
      entries(dir).some(
        (e) =>
          !!e.url &&
          URL.canParse(e.url) &&
          new URL(e.url).hostname === 'silent.test' &&
          e.how === 'passed',
      ),
    ).toBe(false);
  });

  it('says a connection the app ended after its handshake with no request, as a pin of its own ends it', async () => {
    set([]);
    const ca = readFileSync(proxy.ca.certFile, 'utf8');
    // with no protocol asked, and as OkHttp asks, HTTP/2 first, which the proxy takes
    for (const [host, ALPNProtocols] of [
      ['pinned.test', undefined],
      ['pinned-h2.test', ['h2', 'http/1.1']],
    ] as const) {
      await new Promise<void>((resolve) => {
        const c = request({
          host: '127.0.0.1',
          port: proxy.port,
          method: 'CONNECT',
          path: `${host}:443`,
          agent: false,
        });
        c.on('connect', (_, socket) => {
          // the handshake taken, then nothing asked, as OkHttp's CertificatePinner does
          const secure = tlsConnect(
            {
              socket,
              servername: host,
              ca,
              ...(ALPNProtocols && { ALPNProtocols: [...ALPNProtocols] }),
            },
            () => {
              expect(secure.alpnProtocol).toBe(ALPNProtocols ? 'h2' : false);
              secure.end();
              resolve();
            },
          );
        });
        c.end();
      });
      // its line is written as the proxy's side closes, and the log may hold none yet
      const seen = () =>
        existsSync(join(dir, 'log.jsonl')) && entries(dir).some((e) => e.url === `https://${host}`);
      for (let i = 0; i < 50 && !seen(); i++) await sleep(20);
      expect(last(dir)).toMatchObject({ method: 'CONNECT', url: `https://${host}`, error: PINNED });
    }
    // a connection that asked is no such one
    expect(await viaTunnel(proxy.port, https('/'), ca)).toMatchObject({ status: 200 });
    await sleep(200);
    expect(entries(dir).filter((e) => e.error === PINNED)).toHaveLength(2);
  });

  it('names a rule that asks what a body holds, where that body could not be read', async () => {
    const lines = [
      'api.test/taken status=202',
      'api.test/x method=post has=user.id=7 status=203',
      'api.test/x method=post when="X-Other: yes" status=204',
      'api.test/taken has=user.id=7 status=205',
    ];
    set(lines);
    const small = '{"user":{"id":7}}';
    const large = JSON.stringify({ user: { id: 7 }, pad: 'x'.repeat(4 * 1024 * 1024) });
    const post = async (path: string, body: string, headers: Record<string, string> = {}) => {
      const r = await viaProxy(proxy.port, http(path), { method: 'POST', body, headers });
      const { how, rule, unasked } = await ended(dir);
      return { status: 'status' in r ? r.status : 0, how, rule, unasked };
    };
    const [, asks, other] = rulesOf(lines.map(ruleLine)).map((r) => r.id);
    expect(await post('/x', small)).toEqual({ status: 203, how: 'mocked', rule: asks });
    // over what is kept, said to be gzip that is none, and by an encoding not opened: each goes on, and its line says
    // which rule did not look
    expect(await post('/x', large)).toEqual({ status: 200, unasked: asks });
    expect(await post('/x', small, { 'Content-Encoding': 'gzip' })).toEqual({
      status: 200,
      unasked: asks,
    });
    expect(await post('/x', small, { 'Content-Encoding': 'zstd' })).toEqual({
      status: 200,
      unasked: asks,
    });
    // a later one takes it, and what the first did not look in is said all the same
    expect(await post('/x', large, { 'X-Other': 'yes' })).toEqual({
      status: 204,
      how: 'mocked',
      rule: other,
      unasked: asks,
    });
    // an agent reads both, and how often the rule was passed over
    const said =
      'a body over 4 MB is not read, nor one compressed or sent in parts that could not be read whole';
    expect(howOf(await ended(dir))).toBe(
      ` [mocked] [rule ${String(asks)} did not look in its body: ${said}]`,
    );
    const ruled = controlLines({ rules: lines.map(ruleLine) } as never, entries(dir));
    expect(ruled[1]).toContain(`(1 taken; 4 not looked in: ${said})`);
    // one before it takes the request, or it asks for another: it was not its turn
    expect((await post('/taken', large)).unasked).toBeUndefined();
    expect((await post('/other', large)).unasked).toBeUndefined();
  });

  it('answers, fails, delays and sends elsewhere by the rules, the first that takes a request winning', async () => {
    set([
      'api.test/answer status=201 body="{\\"ok\\":true}" header="X-One: 1"',
      'api.test/once times=1 status=202',
      'api.test/slow delayMs=300',
      'api.test/x method=post has=user.id=7 status=203',
      'api.test/x query="a=1" when="X-Key: k*" status=204',
      `elsewhere.test to=127.0.0.1:${web.http}`,
      'api.test/dns fail=dns',
      'api.test/plain status=500 off',
    ]);
    const answered = await viaProxy(proxy.port, http('/answer'));
    expect(answered).toMatchObject({ status: 201, body: '{"ok":true}' });
    expect('headers' in answered && answered.headers['x-one']).toBe('1');
    expect(await ended(dir)).toMatchObject({ status: 201, how: 'mocked' });
    expect(await viaProxy(proxy.port, http('/once'))).toMatchObject({ status: 202 });
    // run out: the server answers
    expect(await viaProxy(proxy.port, http('/once'))).toMatchObject({ status: 200 });
    const before = Date.now();
    expect(await viaProxy(proxy.port, http('/slow'))).toMatchObject({ status: 200 });
    expect(Date.now() - before).toBeGreaterThanOrEqual(290);
    expect(await ended(dir)).toMatchObject({ how: 'delayed' });
    const post = (body: string) =>
      viaProxy(proxy.port, http('/x'), {
        method: 'POST',
        body,
        headers: { 'Content-Type': 'application/json' },
      });
    expect(await post('{"user":{"id":7}}')).toMatchObject({ status: 203 });
    expect(await post('{"user":{"id":8}}')).toMatchObject({ status: 200 });
    expect(
      await viaProxy(proxy.port, http('/x?a=1'), { headers: { 'X-Key': 'key' } }),
    ).toMatchObject({
      status: 204,
    });
    expect(
      await viaProxy(proxy.port, http('/x?a=1'), { headers: { 'X-Key': 'nope' } }),
    ).toMatchObject({
      status: 200,
    });
    expect(await viaProxy(proxy.port, http('/moved', 'elsewhere.test'))).toMatchObject({
      status: 200,
    });
    expect(await ended(dir)).toMatchObject({ how: 'sent', to: `127.0.0.1:${web.http}` });
    expect(await viaProxy(proxy.port, http('/dns'))).toMatchObject({ status: 502 });
    expect(await ended(dir)).toMatchObject({ how: 'failed', error: FAILED.dns });
    // a rule turned off takes nothing: the server answers
    expect(await viaProxy(proxy.port, http('/plain'))).toMatchObject({ status: 200 });
  });

  it('fails a request each way a rule names, on its own connection', async () => {
    set([
      '*/offline fail=offline',
      '*/reset fail=reset',
      '*/timeout fail=timeout',
      '*/stall fail=stall',
      '*/cut fail=cut',
      '*/tls fail=tls',
    ]);
    for (const fail of ['offline', 'reset', 'tls'] as const) {
      expect(await viaProxy(proxy.port, http(`/${fail}`))).toHaveProperty('error');
      expect(await ended(dir)).toMatchObject({ how: 'failed', error: FAILED[fail] });
    }
    // held until the app gives up, here the test's hold
    expect(await viaProxy(proxy.port, http('/timeout'))).toHaveProperty('error');
    expect(await ended(dir)).toMatchObject({ error: FAILED.timeout });
    // the server's headers come, then nothing
    const stalled = await raw(proxy.port, http('/stall'));
    expect(stalled).toMatch(/^HTTP\/1\.1 200 /);
    expect(stalled).not.toContain('"path"');
    expect(await ended(dir)).toMatchObject({ status: 200, error: FAILED.stall });
    const cut = await viaProxy(proxy.port, http('/big?cut').replace('/big?cut', '/cut'));
    expect(cut).toHaveProperty('error');
    expect(await ended(dir)).toMatchObject({ error: FAILED.cut });
    expect(last(dir).bytes).toBeGreaterThan(0);
  });

  it('fails the TLS of a host a rule names, judged by the host as its connection opens', async () => {
    set(['tlsfail.test fail=tls']);
    const r = await viaTunnel(
      proxy.port,
      https('/', 'tlsfail.test'),
      readFileSync(proxy.ca.certFile, 'utf8'),
    );
    expect(r).toHaveProperty('error');
    expect(await ended(dir)).toMatchObject({ method: 'CONNECT', how: 'failed', error: FAILED.tls });
  });

  it('takes what the probe takes, by the same rules', async () => {
    for (const [word, host, path, taken] of MOCK_VECTORS) {
      // nothing leaves the Mac: a request no rule takes fails
      set([`${word} status=299`], { unmatched: 'fail' });
      const r = await viaProxy(proxy.port, `http://${host}${path}`);
      expect('status' in r && r.status === 299, `${word} on ${host}${path}`).toBe(taken);
    }
  });

  it('slows and loses requests by the throttle', async () => {
    set([], { throttle: { delayMs: [200, 200], down: 100_000, up: 0, loss: 0 } });
    const before = Date.now();
    expect(await viaProxy(proxy.port, http('/big'))).toMatchObject({ status: 200 });
    // a wait of 200 ms, then 100 kB at 100 kB a second
    expect(Date.now() - before).toBeGreaterThanOrEqual(1_100);
    set([], { throttle: { delayMs: [0, 0], down: 0, up: 0, loss: 100 } });
    expect(await viaProxy(proxy.port, http('/x'))).toHaveProperty('error');
    expect(await ended(dir)).toMatchObject({ how: 'lost', error: FAILED.reset });
  });

  it("refuses the device's own address, sends a rule's way there, and passes a WebSocket on, listed as it is", async () => {
    set([`ruled.test to=127.0.0.1:${web.http}`]);
    expect(await viaProxy(proxy.port, `http://127.0.0.1:${web.http}/`)).toMatchObject({
      status: 502,
    });
    expect(last(dir).error).toMatch(/127\.0\.0\.1 is the device's own address/);
    expect(await viaProxy(proxy.port, `http://localhost:${proxy.port}/`)).toMatchObject({
      status: 502,
    });
    // however the address is written
    for (const host of ['[::ffff:127.0.0.1]', '[::1]', '0.0.0.0', '2130706433'])
      expect(await viaProxy(proxy.port, `http://${host}:${web.http}/`), host).toMatchObject({
        status: 502,
      });
    expect(await viaProxy(proxy.port, http('/', 'ruled.test'))).toMatchObject({ status: 200 });
    // an emulator reaches this Mac's loopback by itself: by its own name for it, and by its own loopback's
    const emulator = await proxyFor(folder(), { emulator: true });
    for (const host of ['10.0.2.2', '127.0.0.1', 'localhost'])
      expect(await viaProxy(emulator.port, `http://${host}:${web.http}/`), host).toMatchObject({
        status: 200,
      });
    expect(await viaProxy(emulator.port, `http://localhost:${emulator.port}/`)).toMatchObject({
      status: 502,
    });
    emulator.close();
    // and over HTTPS, read whole: a server's address is no name a TLS connection may ask it for
    const secure = await proxyFor(folder(), { emulator: true, ca: web.ca });
    const caught = readFileSync(secure.ca.certFile, 'utf8');
    expect(await viaTunnel(secure.port, `https://10.0.2.2:${web.https}/mac`, caught)).toMatchObject(
      { status: 200, body: expect.stringContaining('"path":"/mac"') as unknown },
    );
    secure.close();
    const upgraded = await raw(proxy.port, http('/socket', 'ws.test'), {
      Upgrade: 'websocket',
      Connection: 'Upgrade',
    });
    expect(upgraded).toMatch(/^HTTP\/1\.1 101 [\s\S]*echo$/);
    // what follows its answer is no frame: it passes, unread
    expect(await ended(dir)).toMatchObject({
      kind: 'ws',
      status: 101,
      url: `ws://ws.test:${web.http}/socket`,
    });
    expect(probeUnseen(log(dir))).toEqual({});
    // a WebSocket is taken by the rules as a request is: answered, or refused where no rule takes it
    set(['ws.test/answered status=403'], { unmatched: 'fail' });
    expect(
      await raw(proxy.port, http('/answered', 'ws.test'), {
        Upgrade: 'websocket',
        Connection: 'Upgrade',
      }),
    ).toMatch(/^HTTP\/1\.1 403 Forbidden\r\n/);
    expect(
      await raw(proxy.port, http('/socket', 'ws.test'), {
        Upgrade: 'websocket',
        Connection: 'Upgrade',
      }),
    ).toBe('');
  });

  it('starts on no address of a flag that this Mac has not, and leaves nothing listening', async () => {
    await expect(proxyFor(folder(), { address: '192.0.2.1' })).rejects.toThrow(
      "appdyno's proxy cannot listen on 192.0.2.1",
    );
  });

  it('ends by itself once its folder has gone', async () => {
    const other = folder();
    const p = await proxyFor(other);
    tell(other, { bodies: false, rules: [] });
    const { rmSync } = await import('node:fs');
    rmSync(other, { recursive: true, force: true });
    await p.closed;
    expect(await viaProxy(p.port, http('/x'))).toHaveProperty('error');
  });
});
