import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { zstdCompressSync } from 'node:zlib';
import { onMac, probeEntries, type NetworkDetail } from '@appdyno/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { log } from './proxy-net.js';

const root = join(import.meta.dirname, '../../../..');
const COMPILE_MS = 120_000;

/** An app's own fetch on this Mac: each URL in turn by a session of the default configuration. */
const CLIENT = String.raw`#import <Foundation/Foundation.h>
int main(int argc, const char *argv[]) {
  @autoreleasepool {
    NSURLSession *session = [NSURLSession sessionWithConfiguration:NSURLSessionConfiguration.defaultSessionConfiguration];
    for (int i = 1; i < argc; i++) {
      dispatch_semaphore_t done = dispatch_semaphore_create(0);
      [[session dataTaskWithURL:[NSURL URLWithString:@(argv[i])] completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        printf("%ld %lu\n", (long)((NSHTTPURLResponse *)response).statusCode, (unsigned long)data.length);
        dispatch_semaphore_signal(done);
      }] resume];
      dispatch_semaphore_wait(done, DISPATCH_TIME_FOREVER);
    }
  }
  return 0;
}
`;

/** A picture of one pixel, one of a photo's size, and one past what a body keeps. */
const DOT = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const PHOTO = Buffer.alloc(300_000, 7);
const LARGE = Buffer.alloc(4 * 1024 * 1024 + 1, 7);
const JSON_TYPE = 'application/json';
const LIST = Buffer.from(JSON.stringify({ pad: 'x'.repeat(200_000), last: 'é' }));
const LONGER = Buffer.from(JSON.stringify({ pad: 'y'.repeat(5 * 1024 * 1024) }));

/** What the server answers by its path: a type, a body and the encoding it says that is in. */
const ANSWERS: Record<string, [string, Buffer, string?]> = {
  '/dot.png': ['image/png', DOT],
  '/photo.jpg': ['image/jpeg', PHOTO],
  '/large.jpg': ['image/jpeg', LARGE],
  '/icon.svg': ['image/svg+xml', Buffer.from('<svg/>')],
  '/list': [JSON_TYPE, LIST],
  '/longer': [JSON_TYPE, LONGER],
  '/zstd': [JSON_TYPE, zstdCompressSync('{"name":"Ada"}'), 'zstd'],
  '/utf-8': [JSON_TYPE, Buffer.from('{"name":"Ada"}'), 'utf-8'],
};

/**
 * The simulator's probe, NetProbe.m, built into a client on this Mac with nothing else, keeping a capture's bodies: what
 * it keeps of a picture is Foundation's alike on both. A simulator's run of it is a device test's.
 */
describe.runIf(onMac())("the simulator's probe, keeping what came back", () => {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-probe-image-'));
  const client = join(dir, 'client');
  const server = createServer((req, res) => {
    const [type, body, by] = ANSWERS[req.url ?? ''] ?? ['text/plain', Buffer.from('none')];
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': String(body.length),
      ...(by && { 'Content-Encoding': by }),
    });
    res.end(body);
  });
  let port = 0;
  beforeAll(async () => {
    writeFileSync(join(dir, 'client.m'), CLIENT);
    mkdirSync(join(dir, 'bodies'));
    await promisify(execFile)('xcrun', [
      'clang',
      '-fobjc-arc',
      '-mmacosx-version-min=13.5',
      '-framework',
      'Foundation',
      '-framework',
      'Network',
      '-framework',
      'Security',
      join(dir, 'client.m'),
      join(root, 'ios/SimHelper/NetProbe.m'),
      '-o',
      client,
    ]);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as AddressInfo).port;
  }, COMPILE_MS);
  afterAll(() => {
    server.close();
  });

  /** What was kept of each path an app fetched in turn, once the app had each whole, as it would without the probe. */
  const kept = async (paths: string[]) => {
    rmSync(join(dir, 'log.jsonl'), { force: true });
    writeFileSync(join(dir, 'control.json'), JSON.stringify({ bodies: true, rules: [] }));
    const { stdout } = await promisify(execFile)(
      client,
      paths.map((p) => `http://127.0.0.1:${String(port)}${p}`),
      { env: { ...process.env, APPDYNO_NET_DIR: dir }, timeout: 30_000 },
    );
    expect(stdout.trim().split('\n')).toEqual(
      paths.map((p) => `200 ${String(ANSWERS[p]?.[1].length)}`),
    );
    return probeEntries(log(dir)).map(
      (e) =>
        JSON.parse(
          readFileSync(join(dir, 'bodies', `${String(e.detail)}.json`), 'utf8'),
        ) as NetworkDetail,
    );
  };

  it('keeps a picture whole to 4 MB for a window, one past it by its size, and one written as text as text', async () => {
    const [dot, photo, large, svg] = await kept([
      '/dot.png',
      '/photo.jpg',
      '/large.jpg',
      '/icon.svg',
    ]);
    expect(dot).toMatchObject({
      responseImage: DOT.toString('base64'),
      responseBodySize: DOT.length,
    });
    expect(dot).not.toHaveProperty('responseBody');
    expect(photo?.responseImage).toBe(PHOTO.toString('base64'));
    expect(large).toMatchObject({ responseBodySize: LARGE.length });
    expect(large).not.toHaveProperty('responseImage');
    expect(large).not.toHaveProperty('note');
    expect(svg).toMatchObject({ responseBody: '<svg/>' });
    expect(svg).not.toHaveProperty('responseImage');
  });

  it('keeps no text of an answer in an encoding nothing here opened, unless it reads as text', async () => {
    const [zstd, plain] = await kept(['/zstd', '/utf-8']);
    expect(zstd).toMatchObject({ responseBodySize: ANSWERS['/zstd']?.[1].length });
    expect(zstd).not.toHaveProperty('responseBody');
    expect(plain).toMatchObject({ responseBody: '{"name":"Ada"}' });
  });

  it('keeps a text to 4 MB with its size, and to 64 kB once the long ones of a capture fill their room', async () => {
    const [list, longer] = await kept(['/list', '/longer']);
    expect(list).toMatchObject({ responseBody: String(LIST), responseBodySize: LIST.length });
    expect(longer?.responseBody).toBe(String(LONGER.subarray(0, 4 * 1024 * 1024)));
    expect(longer?.responseBodySize).toBe(LONGER.length);
    const all = await kept([...Array<string>(11).fill('/longer'), '/list']);
    expect(all.map((d) => d.responseBody?.length)).toEqual([
      ...Array<number>(10).fill(4 * 1024 * 1024),
      64 * 1024,
      64 * 1024,
    ]);
  });
});
