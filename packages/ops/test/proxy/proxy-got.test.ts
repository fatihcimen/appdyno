import { createServer, request } from 'node:http';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { folderDetail, must, probeEntries, sleep, type NetworkDetail } from '@appdyno/core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { harOf, wholeOf } from '../../src/network-har.js';
import { lacking } from '../../src/network-kept.js';
import type { RunningProxy } from '../../src/proxy/server.js';
import { folder, log, proxyFor, tell } from './proxy-net.js';

const MB = 1024 * 1024;
/** A feed whose last key is past `size` bytes of it, where an answer cut on its way holds none of it. */
const feed = (size: number) => JSON.stringify({ pad: 'x'.repeat(size), last: 'trace-09' });

type Answer = { type?: string; coding?: string; body: Buffer | string };

/** What a server answers is kept whole for a person and an agent to read, as what an app sends is. */
describe('an answer a capture keeps', () => {
  const answers = new Map<string, Answer>();
  const server = createServer((req, res) => {
    const { type = 'application/json', coding, body } = must(answers.get(String(req.url)), 'one');
    res.writeHead(200, { 'Content-Type': type, ...(coding && { 'Content-Encoding': coding }) });
    res.end(body);
  });
  let port = 0;
  let dir: string;
  let proxy: RunningProxy;

  /** Got through the proxy: what the app read, and what the capture kept of it. */
  const get = async (path: string, answer: Answer) => {
    answers.set(path, answer);
    const read = await new Promise<Buffer>((resolve, reject) => {
      const url = `http://api.test:${port}${path}`;
      const r = request({ host: '127.0.0.1', port: proxy.port, path: url, agent: false });
      r.on('response', (res) => {
        const parts: Buffer[] = [];
        res.on('data', (c: Buffer) => parts.push(c));
        res.on('end', () => resolve(Buffer.concat(parts)));
      });
      r.on('error', reject);
      r.end();
    });
    expect(read.equals(Buffer.from(answer.body))).toBe(true);
    const entries = () => probeEntries(log(dir));
    for (let i = 0; i < 100 && entries().some((e) => e.inFlight); i++) await sleep(20);
    const line = JSON.parse(log(dir).trim().split('\n').at(-1) ?? '{}') as { detail?: string };
    const kept = readFileSync(join(dir, 'bodies', `${String(line.detail)}.json`), 'utf8');
    return { entry: must(entries().at(-1), 'an entry'), kept: JSON.parse(kept) as NetworkDetail };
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
    tell(dir, { bodies: true, rules: [] });
  });
  afterEach(() => proxy.close());

  it.each([
    ['as it is', undefined, (s: string) => Buffer.from(s)],
    ['as gzip', 'gzip', (s: string) => gzipSync(s)],
    ['as br', 'br', (s: string) => brotliCompressSync(s)],
  ])('is whole past 64 kB, sent %s', async (_, coding, packed) => {
    const { entry, kept } = await get('/feed', {
      body: packed(feed(MB)),
      ...(coding && { coding }),
    });
    expect(kept.responseBody).toBe(feed(MB));
    expect(lacking(entry, kept, 'response')).toBeUndefined();
  });

  it.each([
    ['as it is', undefined, (s: string) => Buffer.from(s)],
    ['as gzip, which opens to far more', 'gzip', (s: string) => gzipSync(s)],
  ])('is kept to 4 MB, and said to be a part, sent %s', async (_, coding, packed) => {
    const long = feed(9 * MB);
    const { entry, kept } = await get('/long', {
      body: packed(long),
      ...(coding && { coding }),
    });
    expect(kept.responseBody).toBe(long.slice(0, 4 * MB));
    expect(lacking(entry, kept, 'response')).toMatch(
      /^the first 4194304 B of its response body('s 9437\d+)? were kept$/,
    );
    const h = { via: 'proxy' as const, dir, log: join(dir, 'log.jsonl') };
    const har = await harOf(
      probeEntries(log(dir)),
      (id) => folderDetail(h, id),
      (t) => t,
    );
    const back = wholeOf(must(har.log.entries[0], 'a request') as never, 0, Infinity);
    expect(lacking(back.entry, back.detail, 'response')).toContain('the first 4194304 B');
  });

  it('is cut to 64 kB once the long ones fill their 40 MB, and leaves the short ones theirs', async () => {
    const all = feed(4 * MB - 100);
    const lengths: (number | undefined)[] = [];
    for (let i = 0; i < 11; i++)
      lengths.push((await get(`/many/${String(i)}`, { body: all })).kept.responseBody?.length);
    expect(lengths).toEqual([...Array<number>(10).fill(all.length), 64 * 1024]);
    const { kept } = await get('/short', { body: feed(9) });
    expect(kept.responseBody).toBe(feed(9));
    expect(kept).not.toHaveProperty('note');
  });

  it('is no text a capture keeps, and is counted by its size alone', async () => {
    const film = Buffer.alloc(3 * MB, 1);
    const { kept } = await get('/film', { type: 'video/mp4', body: film });
    expect(kept.responseBodySize).toBe(film.length);
    expect(kept).not.toHaveProperty('responseBody');
    expect(kept).not.toHaveProperty('responseImage');
  });

  it('is a picture whole to 4 MB, and none past it', async () => {
    const picture = Buffer.alloc(300_000, 7);
    const { kept } = await get('/photo', { type: 'image/webp', body: picture });
    expect(kept.responseImage).toBe(picture.toString('base64'));
    const large = await get('/large', { type: 'image/webp', body: Buffer.alloc(5 * MB, 7) });
    expect(large.kept).not.toHaveProperty('responseImage');
    expect(large.kept.responseBodySize).toBe(5 * MB);
  });
});
