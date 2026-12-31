import { rmSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { request } from 'node:http';
import { join } from 'node:path';
import {
  HOLD_MOST_MS,
  holdLonger,
  letGo,
  listHeld,
  must,
  probeEntries,
  sleep,
  type NetworkHeld,
} from '@appdyno/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_POLICY } from '../../src/policy.js';
import { editsOf } from '../../src/network-edit.js';
import { goWith } from '../../src/network-hold.js';
import { ruleHits, ruleLine, rulesOf } from '../../src/network-rules.js';
import type { RunningProxy } from '../../src/proxy/server.js';
import { folder, log, origin, proxyFor, tell, viaProxy, type Answer } from './proxy-net.js';

const entries = (dir: string) => probeEntries(log(dir));

/** The first request held in the folder, once one is. */
async function heldNow(dir: string): Promise<NetworkHeld> {
  for (let i = 0; i < 200; i++) {
    const [h] = listHeld(dir);
    if (h) return h;
    await sleep(10);
  }
  throw new Error('nothing was held');
}

/** How a held request goes on, as the server makes it of an agent's edits. */
const goOf = (h: NetworkHeld, words: string[], said = 'let go') => ({
  ...goWith(h, editsOf(DEFAULT_POLICY, words)),
  said,
});

const body = (a: Answer) => {
  if (!('body' in a)) throw new Error(a.error);
  return a;
};

describe("appdyno's proxy, by a rule that holds what it takes", () => {
  let web: Awaited<ReturnType<typeof origin>>;
  let dir: string;
  let proxy: RunningProxy;
  const http = (path: string) => `http://api.test:${String(web.http)}${path}`;
  const lines = [
    'api.test/zipped hold',
    'api.test/echo* method=POST hold',
    'api.test/answer* hold=answer',
    'api.test/cookies hold=answer',
    'api.test/events hold=answer',
    'api.test/late* hold holdMs=1000',
  ];
  beforeAll(async () => {
    web = await origin();
    dir = folder();
    proxy = await proxyFor(dir, { ca: web.ca });
    tell(dir, { bodies: true, rules: rulesOf(lines.map(ruleLine)) });
  });
  afterAll(() => {
    proxy.close();
    web.close();
    rmSync(dir, { recursive: true, force: true });
  });

  /** The last request once it has ended. */
  const last = async () => {
    for (let i = 0; i < 100 && entries(dir).at(-1)?.inFlight; i++) await sleep(10);
    return must(entries(dir).at(-1), 'an entry');
  };

  it('holds a request with its real values, lists it held, and sends it on as it was let go, edited', async () => {
    const sent = viaProxy(proxy.port, http('/zipped?page=1'), {
      headers: { Authorization: 'Bearer real-token-123', 'X-Mine': 'old' },
    });
    const h = await heldNow(dir);
    expect(h).toMatchObject({ phase: 'request', request: { method: 'GET' } });
    // the file holds what was sent, for the server alone: an agent is told it cleaned
    expect(h.request.headers.Authorization).toBe('Bearer real-token-123');
    const open = must(entries(dir).at(-1), 'its entry');
    expect(open).toMatchObject({ inFlight: true, holding: { at: 'request', key: h.key } });
    // taken by its rule while it is held, not only once it goes on
    const [zipped] = ruleHits(lines.map(ruleLine), entries(dir));
    expect(zipped).toMatchObject({ rule: ruleLine('api.test/zipped hold'), hits: 1 });
    expect(
      await letGo(dir, h.key, goOf(h, ['path=/zipped', 'X-Mine: new', 'X-Extra: 1'], 'edited')),
    ).toBe('taken');
    const got = body(await sent);
    const asked = (JSON.parse(got.body) as { asked: Record<string, string> }).asked;
    // the credential the agent never saw went as it was; what it changed went changed
    expect(asked).toMatchObject({
      authorization: 'Bearer real-token-123',
      'x-mine': 'new',
      'x-extra': '1',
    });
    for (let i = 0; i < 100 && entries(dir).at(-1)?.inFlight; i++) await sleep(10);
    // listed as it was sent, as its held line says how
    expect(entries(dir).at(-1)).toMatchObject({
      method: 'GET',
      url: http('/zipped'),
      status: 200,
      how: 'held',
      held: 'edited',
    });
    expect(entries(dir).at(-1)?.holding).toBeUndefined();
    expect(listHeld(dir)).toEqual([]);
  });

  it("changes a held request's method and body, and keeps its length right", async () => {
    const sent = viaProxy(proxy.port, http('/echo'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"user":"ada","plan":"free"}',
    });
    const h = await heldNow(dir);
    expect(h.request.body).toBe('{"user":"ada","plan":"free"}');
    await letGo(dir, h.key, goOf(h, ['method=PUT', 'plan=pro']));
    const said = JSON.parse(body(await sent).body) as { method: string; body: string };
    expect(said).toEqual({ path: '/echo', method: 'PUT', body: '{"user":"ada","plan":"pro"}' });
    for (let i = 0; i < 100 && entries(dir).at(-1)?.inFlight; i++) await sleep(10);
    expect(entries(dir).at(-1)).toMatchObject({ method: 'PUT', url: http('/echo') });
  });

  it('holds an answer whole, and gives the app the one it was let go with', async () => {
    const sent = viaProxy(proxy.port, http('/answer'));
    const h = await heldNow(dir);
    expect(h).toMatchObject({ phase: 'answer', answer: { status: 200 } });
    expect(JSON.parse(must(h.answer?.body, 'its body'))).toEqual({
      path: '/answer',
      method: 'GET',
      body: '',
    });
    await letGo(dir, h.key, goOf(h, ['status=503', 'body={"path":"/changed"}', 'Retry-After: 5']));
    const got = body(await sent);
    expect(got.status).toBe(503);
    expect(got.headers).toMatchObject({
      'retry-after': '5',
      'content-length': String(Buffer.byteLength(got.body)),
    });
    expect(JSON.parse(got.body)).toEqual({ path: '/changed' });
    // that status is the person's, not the server's
    expect(await last()).toMatchObject({ how: 'held', status: 503, made: true });
    const [again, k] = [viaProxy(proxy.port, http('/answer')), await heldNow(dir)];
    await letGo(dir, k.key, goOf(k, ['body={"path":"/changed"}']));
    await again;
    expect((await last()).made).toBeUndefined();
  });

  it('gives no text of a body sent compressed, and sends the one given in its place as it is', async () => {
    const packed = gzipSync('{"user":"ada"}');
    const ask = () =>
      viaProxy(proxy.port, http('/zipped'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' },
        body: packed,
      });
    const asked = async (sent: ReturnType<typeof ask>) =>
      (JSON.parse(body(await sent).body) as { asked: Record<string, string> }).asked;
    const [first, h] = [ask(), await heldNow(dir)];
    expect(h.request).toMatchObject({ size: packed.length });
    expect(h.request.body).toBeUndefined();
    await letGo(dir, h.key, goOf(h, ['body={"user":"eve"}']));
    const plain = await asked(first);
    expect(plain).toMatchObject({ 'content-length': '14', 'content-type': 'application/json' });
    expect(plain['content-encoding']).toBeUndefined();
    // let go as it was, or with another part of it changed, it goes with its own bytes under its own header
    const [second, k] = [ask(), await heldNow(dir)];
    await letGo(dir, k.key, goOf(k, ['X-Mine: 1']));
    expect(await asked(second)).toMatchObject({
      'content-encoding': 'gzip',
      'content-length': String(packed.length),
      'x-mine': '1',
    });
  });

  it('gives the app each cookie of a held answer on a line of its own, though another header changed', async () => {
    const [sent, h] = [viaProxy(proxy.port, http('/cookies')), await heldNow(dir)];
    await letGo(dir, h.key, goOf(h, ['X-Mine: 1']));
    const got = body(await sent);
    expect(got.headers).toMatchObject({
      'set-cookie': ['a=1; Path=/', 'b=2; Path=/'],
      'x-mine': '1',
    });
  });

  it('fails a held request as it is told, before it goes', async () => {
    const sent = viaProxy(proxy.port, http('/zipped'));
    const h = await heldNow(dir);
    await letGo(dir, h.key, goOf(h, ['fail=dns'], 'failed'));
    const got = body(await sent);
    expect(got.status).toBe(502);
    expect(await last()).toMatchObject({ how: 'held', held: 'failed', status: 502, made: true });
  });

  it('lets a request go as it was at its time, and says so', async () => {
    const started = Date.now();
    const got = body(await viaProxy(proxy.port, http('/late')));
    expect(got.status).toBe(200);
    expect(Date.now() - started).toBeGreaterThanOrEqual(1_000);
    expect((await last()).held).toBe('let go as it was after 1 s: no one let it go');
  });

  it('holds one longer where a person asks, to its new time and no sooner, never past the longest', async () => {
    const sent = viaProxy(proxy.port, http('/late?longer=1'));
    const h = await heldNow(dir);
    const longer = await holdLonger(dir, h.key, h.until + 1_500);
    expect(longer).toEqual({ done: 'taken', until: h.until + 1_500 });
    // its file and its line say the new time, which the list and an agent read
    expect(listHeld(dir)[0]?.until).toBe(h.until + 1_500);
    expect(entries(dir).at(-1)?.holding?.until).toBe(new Date(h.until + 1_500).toISOString());
    // never past the longest a hold is, from when it began
    expect(await holdLonger(dir, h.key, h.at + HOLD_MOST_MS + 60_000)).toEqual({
      done: 'taken',
      until: h.at + HOLD_MOST_MS,
    });
    await letGo(dir, h.key, goOf(h, [], 'let go'));
    expect(body(await sent).status).toBe(200);
    // one held longer by a moment goes at its new time, not its first
    const at = Date.now();
    const late = viaProxy(proxy.port, http('/late?longer=2'));
    const k = await heldNow(dir);
    await holdLonger(dir, k.key, k.until + 1_000);
    expect(body(await late).status).toBe(200);
    expect(Date.now() - at).toBeGreaterThanOrEqual(2_000);
    for (let i = 0; i < 100 && entries(dir).at(-1)?.inFlight; i++) await sleep(10);
    expect(entries(dir).at(-1)?.held).toBe('let go as it was after 2 s: no one let it go');
    // one gone is late
    expect(await holdLonger(dir, k.key, Date.now() + 1_000)).toEqual({ done: 'late' });
  });

  it('takes one release of two at once, and the other is late', async () => {
    const sent = viaProxy(proxy.port, http('/zipped'));
    const h = await heldNow(dir);
    const both = await Promise.all([
      letGo(dir, h.key, goOf(h, [], 'one')),
      letGo(dir, h.key, goOf(h, [], 'two')),
    ]);
    expect([...both].sort()).toEqual(['late', 'taken']);
    expect(body(await sent).status).toBe(200);
  });

  it('says what it cannot hold, and passes it as it came', async () => {
    const got = body(await viaProxy(proxy.port, http('/events')));
    expect(got.body).toContain('data: three');
    for (let i = 0; i < 100 && entries(dir).at(-1)?.inFlight; i++) await sleep(10);
    expect(entries(dir).at(-1)?.held).toBe('not held: a stream of events is not held');
  });

  it('ends a hold the app gave up on, and says so though the request ended first', async () => {
    const r = request({
      host: '127.0.0.1',
      port: proxy.port,
      path: http('/zipped?gave=up'),
      headers: { Host: `api.test:${String(web.http)}` },
      agent: false,
    });
    r.on('error', () => undefined);
    r.end();
    await heldNow(dir);
    r.destroy();
    for (let i = 0; i < 100 && entries(dir).at(-1)?.held === undefined; i++) await sleep(20);
    expect(entries(dir).at(-1)).toMatchObject({
      how: 'held',
      held: 'the app gave up on it while it was held',
      error: 'the app closed the connection before the end',
    });
    expect(listHeld(dir)).toEqual([]);
  });

  it('lets a held request go on as it was where the capture stops', async () => {
    const sent = viaProxy(proxy.port, http('/zipped'));
    await heldNow(dir);
    rmSync(join(dir, 'control.json'));
    expect(body(await sent).status).toBe(200);
    tell(dir, { bodies: true, rules: rulesOf(lines.map(ruleLine)) });
  });
});

describe('a proxy closed as its capture stops', () => {
  it('lets a held request go on as it was, and ends once it has', async () => {
    const web = await origin();
    const dir = folder();
    const proxy = await proxyFor(dir, { ca: web.ca });
    try {
      tell(dir, { bodies: true, rules: rulesOf(['api.test/zipped hold'].map(ruleLine)) });
      const sent = viaProxy(proxy.port, `http://api.test:${String(web.http)}/zipped`);
      await heldNow(dir);
      // as a stop does it: the folder goes, and the proxy is closed at once, before the hold has looked again
      rmSync(dir, { recursive: true, force: true });
      proxy.close();
      expect(body(await sent).status).toBe(200);
      await proxy.closed;
      expect(
        await viaProxy(proxy.port, `http://api.test:${String(web.http)}/zipped`),
      ).toHaveProperty('error');
    } finally {
      proxy.close();
      web.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
