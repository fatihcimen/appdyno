import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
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

/** A picture of one pixel, and one past what a body keeps. */
const DOT = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const LARGE = Buffer.alloc(70 * 1024, 7);

/**
 * The simulator's probe, NetProbe.m, built into a client on this Mac with nothing else, keeping a capture's bodies: what
 * it keeps of a picture is Foundation's alike on both. A simulator's run of it is a device test's.
 */
describe.runIf(onMac())("the simulator's probe, keeping a picture's bytes", () => {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-probe-image-'));
  const client = join(dir, 'client');
  const server = createServer((req, res) => {
    const [type, body] =
      req.url === '/dot.png'
        ? ['image/png', DOT]
        : req.url === '/large.jpg'
          ? ['image/jpeg', LARGE]
          : ['image/svg+xml', Buffer.from('<svg/>')];
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': String(body.length) });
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

  it('keeps a picture whole within the cap for a window, one past it by its size, and one written as text as text', async () => {
    writeFileSync(join(dir, 'control.json'), JSON.stringify({ bodies: true, rules: [] }));
    const { stdout } = await promisify(execFile)(
      client,
      ['dot.png', 'large.jpg', 'icon.svg'].map((p) => `http://127.0.0.1:${String(port)}/${p}`),
      { env: { ...process.env, APPDYNO_NET_DIR: dir }, timeout: 30_000 },
    );
    // the app has each whole, as it would without the probe
    expect(stdout.trim().split('\n')).toEqual([
      `200 ${DOT.length}`,
      `200 ${LARGE.length}`,
      '200 6',
    ]);
    const [dot, large, svg] = probeEntries(log(dir)).map(
      (e) =>
        JSON.parse(
          readFileSync(join(dir, 'bodies', `${String(e.detail)}.json`), 'utf8'),
        ) as NetworkDetail,
    );
    expect(dot).toMatchObject({
      responseImage: DOT.toString('base64'),
      responseBodySize: DOT.length,
    });
    expect(dot).not.toHaveProperty('responseBody');
    expect(large).toMatchObject({ responseBodySize: LARGE.length });
    expect(large).not.toHaveProperty('responseImage');
    expect(large).not.toHaveProperty('note');
    expect(svg).toMatchObject({ responseBody: '<svg/>' });
    expect(svg).not.toHaveProperty('responseImage');
  });
});
