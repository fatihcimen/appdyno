import { createServer, request } from 'node:http';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { folderDetail, must, probeEntries, sleep, type NetworkControl } from '@appdyno/core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { checkedIn } from '../../src/network-check.js';
import { controlLines } from '../../src/network-answer.js';
import { howOf } from '../../src/network-line.js';
import { harOf, wholeOf } from '../../src/network-har.js';
import { lacking } from '../../src/network-kept.js';
import { ruleLine, rulesOf } from '../../src/network-rules.js';
import type { RunningProxy } from '../../src/proxy/server.js';
import { folder, log, proxyFor, tell, viaProxy } from './proxy-net.js';

const MB = 1024 * 1024;
const JSON_TYPE = { 'Content-Type': 'application/json' };
/** An order whose last key is past `size` bytes of it, where a body cut on its way holds none of it. */
const order = (size: number, attempt = 2) =>
  JSON.stringify({ note: 'last try: attempt=9', pad: 'x'.repeat(size), attempt });

/** What an app sends is read whole for what a rule or a check asks of it, however it is sent, and its server gets each byte of it. */
describe('a request body asked for by its value', () => {
  /** What the server got, whole, by its address. */
  const got = new Map<string, Buffer>();
  const server = createServer((req, res) => {
    if (req.url === '/early') {
      req.once('data', () => res.end('enough'));
      return;
    }
    const parts: Buffer[] = [];
    req.on('data', (c: Buffer) => parts.push(c));
    req.on('end', () => {
      got.set(String(req.url), Buffer.concat(parts));
      res.end('taken');
    });
  });
  let port = 0;
  let dir: string;
  let proxy: RunningProxy;
  let asks: string;

  const set = (rules: string[], more: Partial<NetworkControl> = {}) => {
    const made = rulesOf(rules.map(ruleLine));
    asks = must(made[0]?.id, 'a rule');
    tell(dir, { bodies: true, rules: made, ...more });
  };
  /** Posted by the proxy in parts of 100 kB, with its length or none, and ended or left open for `hangs` ms. */
  const post = async (
    path: string,
    body: Buffer | string,
    o: { headers?: Record<string, string>; chunked?: boolean; hangs?: number } = {},
  ) => {
    const bytes = Buffer.from(body);
    const url = `http://api.test:${port}${path}`;
    const status = await new Promise<number>((resolve, reject) => {
      const r = request({
        host: '127.0.0.1',
        port: proxy.port,
        method: 'POST',
        path: url,
        agent: false,
        headers: {
          Host: `api.test:${port}`,
          ...JSON_TYPE,
          ...o.headers,
          ...(o.chunked ? { 'Transfer-Encoding': 'chunked' } : { 'Content-Length': bytes.length }),
        },
      });
      r.on('response', (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode ?? 0));
      });
      r.on('error', reject);
      for (let i = 0; i < bytes.length; i += 100_000) r.write(bytes.subarray(i, i + 100_000));
      if (o.hangs) setTimeout(() => r.end(), o.hangs);
      else r.end();
    });
    const entries = () => probeEntries(log(dir));
    for (let i = 0; i < 100 && entries().some((e) => e.inFlight); i++) await sleep(20);
    const { how, rule, unasked } = must(entries().at(-1), 'an entry');
    return { status, how, rule, unasked };
  };
  const kept = () => {
    const line = JSON.parse(log(dir).trim().split('\n').at(-1) ?? '{}') as { detail?: string };
    const file = join(dir, 'bodies', `${String(line.detail)}.json`);
    return JSON.parse(readFileSync(file, 'utf8')) as {
      requestBody?: string;
      requestBodySize?: number;
      note?: string;
    };
  };

  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    ({ port } = server.address() as AddressInfo);
  });
  afterAll(() => server.close());
  // a capture for each, as the long bodies of one share a room
  beforeEach(async () => {
    dir = folder();
    proxy = await proxyFor(dir);
  });
  afterEach(() => proxy.close());

  it.each([
    ['long', '/long', order(3 * MB), {}],
    ['sent in parts of no stated length', '/parts', order(MB), { chunked: true }],
    ['sent as gzip', '/gzip', gzipSync(order(MB)), { headers: { 'Content-Encoding': 'gzip' } }],
    [
      'sent as br',
      '/br',
      brotliCompressSync(order(100)),
      { headers: { 'Content-Encoding': 'br' } },
    ],
  ])('is found past 64 kB by a rule, in one %s', async (_, path, body, how) => {
    set([`api.test${path} has=attempt=2 delayMs=1`]);
    expect(await post(path, body, how)).toEqual({ status: 200, how: 'delayed', rule: asks });
    expect(got.get(path)?.equals(Buffer.from(body))).toBe(true);
    // and one with another value is not taken, though a note in it has the words
    set([`api.test${path} has=attempt=9 status=500`]);
    expect(await post(path, body, how)).toEqual({ status: 200 });
    expect(got.get(path)?.equals(Buffer.from(body))).toBe(true);
  });

  it.each([
    ['over 4 MB', '/over', order(5 * MB), {}],
    ['over 4 MB in parts', '/over-parts', order(5 * MB), { chunked: true }],
    [
      'sent by an encoding it does not open',
      '/zstd',
      order(9),
      { headers: { 'Content-Encoding': 'zstd' } },
    ],
    [
      'said to be gzip that is none',
      '/broken',
      order(9),
      { headers: { 'Content-Encoding': 'gzip' } },
    ],
  ])(
    'goes on untouched where it is %s, and its line names the rule that did not look',
    async (_, path, body, how) => {
      set([`api.test${path} has=attempt=2 status=500`]);
      expect(await post(path, body, how)).toEqual({ status: 200, unasked: asks });
      expect(got.get(path)?.equals(Buffer.from(body))).toBe(true);
    },
  );

  it('is waited for no longer than an app may wait for its answer', async () => {
    set(['api.test/open has=attempt=2 status=500']);
    const began = Date.now();
    expect(await post('/open', order(9), { chunked: true, hangs: 4_000 })).toMatchObject({
      status: 200,
      unasked: asks,
    });
    expect(got.get('/open')?.toString()).toBe(order(9));
    expect(Date.now() - began).toBeGreaterThanOrEqual(3_900);
    expect(howOf(must(probeEntries(log(dir)).at(-1), 'an entry'))).toContain(
      `[rule ${asks} did not look in its body: `,
    );
    expect(
      controlLines(
        { rules: ['api.test/open has=attempt=2 status=500'].map(ruleLine) } as never,
        probeEntries(log(dir)),
      )[0],
    ).toContain('1 not looked in: ');
  });

  it('is taken to its end where a rule answers in place of the server, so that the app hears the answer', async () => {
    set(['api.test/mocked status=201']);
    const heard = [];
    for (let i = 0; i < 10; i++) heard.push((await post('/mocked', order(8 * MB))).status);
    expect(heard).toEqual(Array.from({ length: 10 }, () => 201));
    // one that waits for its answer before it sends the rest has it all the same
    expect(await post('/mocked', order(9), { chunked: true, hangs: 4_000 })).toMatchObject({
      status: 201,
      rule: asks,
    });
  });

  it('is read first for no request that a rule would not take whatever it held', async () => {
    set(['api.test/pay method=PUT has=attempt=2 status=500']);
    expect(await post('/pay', order(MB), { chunked: true })).toEqual({ status: 200 });
    expect(got.get('/pay')?.length).toBe(order(MB).length);
  });

  /** What `check` says of the capture's requests whose address has `contains`. */
  const check = (contains: string, has: string, many = {}) => {
    const h = { via: 'proxy' as const, dir, log: join(dir, 'log.jsonl') };
    return checkedIn(
      {
        read: () => Promise.resolve({ entries: probeEntries(log(dir)) }),
        detail: (id) => folderDetail(h, id),
        source: 'proxy',
      },
      { contains, has, timeoutMs: 1 },
      many,
      { clean: (t) => t, shownOf: (e) => e },
    );
  };

  it('is kept whole to 4 MB, and a check tells its value', async () => {
    set(['api.test/none has=a=1 status=500']);
    const whole = order(MB);
    await post('/kept', whole);
    expect(kept()).toMatchObject({ requestBody: whole, requestBodySize: whole.length });
    await post('/kept-parts', whole, { chunked: true });
    expect(kept().requestBody).toBe(whole);
    await expect(check('/kept', 'attempt=2', { count: 2 })).resolves.toBeDefined();
    await expect(check('/kept', 'attempt=9', { absent: true })).resolves.toBeDefined();
    const long = order(5 * MB);
    await post('/longer', long);
    expect(kept().requestBody).toBe(long.slice(0, 4 * MB));
    expect(kept().requestBodySize).toBe(long.length);
    await expect(check('/longer', 'attempt=2', { count: 1 })).rejects.toThrow(
      /the first 4194304 B of its request body's 5242\d+ were kept/,
    );
  });

  it.each([
    ['answered by a rule', 'status=201'],
    ['failed by a rule', 'fail=offline'],
  ])('is not said to be none where it is %s and stated no length', async (_, does) => {
    set([`api.test/unread ${does}`]);
    await post('/unread', order(9), { chunked: true }).catch(() => undefined);
    await expect(check('/unread', 'attempt=2', { absent: true })).rejects.toThrow(
      /its request body was not kept$/,
    );
    // one that states none and has none, as most do, is known to have had none
    tell(dir, { bodies: true, rules: rulesOf([ruleLine(`api.test/none ${does}`)]) });
    await viaProxy(proxy.port, `http://api.test:${port}/none`, { method: 'POST' });
    await expect(check('/none', 'attempt=2', { absent: true })).resolves.toBeDefined();
    const h = { via: 'proxy' as const, dir, log: join(dir, 'log.jsonl') };
    const { log: har } = await harOf(
      probeEntries(log(dir)),
      (id) => folderDetail(h, id),
      (t) => t,
    );
    const back = har.entries.map((e) => wholeOf(e as never, 0, Infinity));
    expect(back.map(({ entry, detail }) => lacking(entry, detail, 'request'))).toEqual([
      'its request body was not kept',
      undefined,
    ]);
  });

  it('is said to be a part where its server answered before it had all come', async () => {
    set(['api.test/none has=a=1 status=500']);
    const parts = new Promise<void>((resolve) => {
      const r = request({
        host: '127.0.0.1',
        port: proxy.port,
        method: 'POST',
        path: `http://api.test:${port}/early`,
        agent: false,
        headers: { Host: `api.test:${port}`, ...JSON_TYPE, 'Transfer-Encoding': 'chunked' },
      });
      r.on('error', () => resolve());
      r.on('response', (res) => {
        res.resume();
        res.on('end', () => {
          r.destroy();
          resolve();
        });
      });
      r.write('{"attempt":2,');
    });
    await parts;
    await sleep(50);
    await expect(check('/early', 'amount', { absent: true })).rejects.toThrow(
      /its request body was kept in part$/,
    );
    await expect(check('/early', 'attempt', { count: 1 })).resolves.toBeDefined();
  });

  it('is kept as its text where it was sent compressed, in a capture as in its HAR', async () => {
    set(['api.test/none has=a=1 status=500']);
    const zipped = gzipSync(order(MB));
    await post('/zipped', zipped, { headers: { 'Content-Encoding': 'gzip' } });
    expect(kept()).toMatchObject({ requestBody: order(MB), requestBodySize: zipped.length });
    await expect(check('/zipped', 'attempt=2', { count: 1 })).resolves.toBeDefined();
    await expect(check('/zipped', 'attempt=9', { absent: true })).resolves.toBeDefined();
    // one that opens to more than is kept, or not at all, may hold what is asked
    await post('/zipped-long', gzipSync(order(5 * MB)), {
      headers: { 'Content-Encoding': 'gzip' },
    });
    await post('/zipped-odd', order(9), { headers: { 'Content-Encoding': 'zstd' } });
    for (const [path, by] of [
      ['/zipped-long', 'gzip'],
      ['/zipped-odd', 'zstd'],
    ] as const)
      await expect(check(path, 'attempt=9', { absent: true })).rejects.toThrow(
        `its request body was sent as ${by}`,
      );
    const h = { via: 'proxy' as const, dir, log: join(dir, 'log.jsonl') };
    const har = await harOf(
      probeEntries(log(dir)),
      (id) => folderDetail(h, id),
      (t) => t,
    );
    const back = har.log.entries.map((e) => wholeOf(e as never, 0, Infinity));
    expect(back.map(({ entry, detail }) => lacking(entry, detail, 'request'))).toEqual([
      undefined,
      'its request body was sent as gzip',
      'its request body was sent as zstd',
    ]);
  });

  it('is cut to 64 kB once the long ones fill their room, and leaves the short ones theirs', async () => {
    set(['api.test/none has=a=1 status=500']);
    const lengths: (number | undefined)[] = [];
    for (let i = 0; i < 6; i++) {
      await post('/many', order(4 * MB - 100));
      lengths.push(kept().requestBody?.length);
    }
    const all = order(4 * MB - 100).length;
    expect(lengths).toEqual([all, all, all, all, all, 64 * 1024]);
    await post('/short', order(9));
    expect(kept()).toMatchObject({ requestBody: order(9) });
    expect(kept()).not.toHaveProperty('note');
  });
});
