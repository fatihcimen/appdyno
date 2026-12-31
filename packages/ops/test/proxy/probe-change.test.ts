import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { gzipSync } from 'node:zlib';
import {
  folderDetail,
  holdLonger,
  letGo,
  listHeld,
  onMac,
  probeEntries,
  readCaptured,
  sleep,
} from '@appdyno/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { lacking } from '../../src/network-kept.js';
import { ruleLine, rulesOf } from '../../src/network-rules.js';
import { log } from './proxy-net.js';

const root = join(import.meta.dirname, '../../../..');
const COMPILE_MS = 120_000;

/** An app's own fetch on this Mac: each URL by a session of the default configuration, its answer a JSON line. */
const CLIENT = String.raw`#import <Foundation/Foundation.h>
int main(int argc, const char *argv[]) {
  @autoreleasepool {
    NSURLSession *session = [NSURLSession sessionWithConfiguration:NSURLSessionConfiguration.defaultSessionConfiguration];
    for (int i = 1; i < argc; i++) {
      NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:[NSURL URLWithString:@(argv[i])]];
      [request setValue:@"mine" forHTTPHeaderField:@"X-Plan"];
      // an address that ends in ?file=<path> is posted with what the file holds, as gzip
      NSString *file = [@(argv[i]) containsString:@"?file="] ? [@(argv[i]) componentsSeparatedByString:@"?file="].lastObject : nil;
      if (file) {
        request.HTTPMethod = @"POST";
        request.HTTPBody = [NSData dataWithContentsOfFile:file];
        [request setValue:@"gzip" forHTTPHeaderField:@"Content-Encoding"];
        [request setValue:@"application/json" forHTTPHeaderField:@"Content-Type"];
      }
      // an address that ends in ?pad=<n> is posted, with as many bytes beside its user
      NSInteger pad = [[@(argv[i]) componentsSeparatedByString:@"?pad="].lastObject integerValue];
      if ([@(argv[i]) containsString:@"?pad="]) {
        request.HTTPMethod = @"POST";
        [request setValue:@"application/json" forHTTPHeaderField:@"Content-Type"];
        request.HTTPBody = [[NSString stringWithFormat:@"{\"pad\":\"%@\",\"user\":{\"id\":7}}", [@"" stringByPaddingToLength:pad withString:@"x" startingAtIndex:0]] dataUsingEncoding:NSUTF8StringEncoding];
      }
      // one that ends in ?stream=<text> is posted with that text by a stream, whose length nothing states
      if ([@(argv[i]) containsString:@"?stream="]) {
        request.HTTPMethod = @"POST";
        [request setValue:@"text/plain" forHTTPHeaderField:@"Content-Type"];
        request.HTTPBodyStream = [NSInputStream inputStreamWithData:[[@(argv[i]) componentsSeparatedByString:@"?stream="].lastObject dataUsingEncoding:NSUTF8StringEncoding]];
      }
      dispatch_semaphore_t done = dispatch_semaphore_create(0);
      [[session dataTaskWithRequest:request completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        NSHTTPURLResponse *answer = (NSHTTPURLResponse *)response;
        NSDictionary *line = @{@"status": @(answer.statusCode), @"headers": answer.allHeaderFields ?: @{},
          @"body": [[NSString alloc] initWithData:data ?: [NSData data] encoding:NSUTF8StringEncoding] ?: @"",
          @"error": error.localizedDescription ?: @""};
        NSData *json = [NSJSONSerialization dataWithJSONObject:line options:0 error:nil];
        printf("%s\n", [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding].UTF8String);
        dispatch_semaphore_signal(done);
      }] resume];
      dispatch_semaphore_wait(done, DISPATCH_TIME_FOREVER);
    }
  }
  return 0;
}
`;

type Fetched = { status: number; headers: Record<string, string>; body: string; error: string };

/**
 * The simulator's probe, NetProbe.m, built into a client on this Mac with nothing else, as it goes into an app: what
 * it does to a request a rule takes is the same Foundation's on both. A simulator's run of it is a device test's.
 */
describe.runIf(onMac())("the simulator's probe, by a rule that changes what it takes", () => {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-probe-change-'));
  const client = join(dir, 'client');
  const server = createServer((req, res) => {
    if (req.url === '/text') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('plain');
      return;
    }
    if (req.url === '/long') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(`data: one\n\ndata: ${'x'.repeat(1_200_000)}`);
      setTimeout(() => res.end(' tail\n\ndata: three\n\n'), 200);
      return;
    }
    // U+2028 and U+0085, which end no line of a stream
    if (req.url === '/marks') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.end('data: {"said":"one\u2028two\u0085three"}\r\ndata: four\rdata: five\n\n');
      return;
    }
    if (req.url === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.end('data: {"plan":"free"}\n\n');
      return;
    }
    // over 4 MB, with no length stated: it grows past the cap as it comes
    if (req.url === '/huge') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: { plan: 'free' }, pad: 'x'.repeat(5 * 1024 * 1024) }));
      return;
    }
    const body = JSON.stringify({ data: { plan: 'free' }, asked: req.headers });
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Content-Length': String(body.length),
    });
    res.end(body);
  });
  let port = 0;
  beforeAll(async () => {
    writeFileSync(join(dir, 'client.m'), CLIENT);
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

  it('sends the request with its headers, and gives the app the real answer changed, or as it came and why', async () => {
    const lines = [
      '127.0.0.1/json set="data.plan=premium" set=data.trial=true set="request X-Plan: asked" status=203 header="X-Changed: yes"',
      '127.0.0.1/text set="data.plan=premium"',
      '127.0.0.1/missing set="data.team.name=x"',
      '127.0.0.1/events set="plan=premium"',
      '127.0.0.1/huge set="data.plan=premium"',
    ];
    writeFileSync(
      join(dir, 'control.json'),
      JSON.stringify({ bodies: false, rules: rulesOf(lines.map(ruleLine)) }),
    );
    const { stdout } = await promisify(execFile)(
      client,
      ['json', 'text', 'missing', 'events', 'huge'].map(
        (p) => `http://127.0.0.1:${String(port)}/${p}`,
      ),
      {
        env: { ...process.env, APPDYNO_NET_DIR: dir },
        timeout: 30_000,
        maxBuffer: 64 * 1024 * 1024,
      },
    );
    const [json, text, missing, events, huge] = stdout
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as Fetched);
    expect(json).toMatchObject({ status: 203, headers: { 'X-Changed': 'yes' }, error: '' });
    const body = JSON.parse(json?.body ?? '') as { data: unknown; asked: Record<string, string> };
    expect(body.data).toEqual({ plan: 'premium', trial: true });
    expect(body.asked['x-plan']).toBe('asked');
    expect(json?.headers['Content-Length']).toBe(String(Buffer.byteLength(json?.body ?? '')));
    expect(text).toMatchObject({ status: 200, body: 'plain' });
    expect(JSON.parse(missing?.body ?? '')).toMatchObject({ data: { plan: 'free' } });
    expect(events?.body).toBe('data: {"plan":"free"}\n\n');
    expect(JSON.parse(huge?.body ?? '')).toMatchObject({ data: { plan: 'free' } });
    // in the words appdyno's proxy says them
    expect(probeEntries(log(dir)).map((e) => [e.status, e.made, e.how, e.unset])).toEqual([
      [203, true, 'changed', undefined],
      [200, undefined, 'changed', 'its body is not JSON'],
      [200, undefined, 'changed', 'its body has no data.team.name'],
      [200, undefined, 'changed', 'a stream of events is not changed'],
      [200, undefined, 'changed', 'its body is over 4 MB'],
    ]);
  });

  it('names a rule that asks what a body holds, where that body could not be read', async () => {
    const lines = ['127.0.0.1/json has=user.id=7 status=203'];
    const [rule] = rulesOf(lines.map(ruleLine));
    const before = existsSync(join(dir, 'log.jsonl')) ? probeEntries(log(dir)).length : 0;
    writeFileSync(join(dir, 'control.json'), JSON.stringify({ bodies: true, rules: [rule] }));
    mkdirSync(join(dir, 'bodies'), { recursive: true });
    const pad = 'x'.repeat(1024 * 1024);
    const json = JSON.stringify({ pad, user: { id: 7 } });
    const [zipped, broken] = [join(dir, 'zipped'), join(dir, 'broken')];
    writeFileSync(zipped, gzipSync(json));
    writeFileSync(broken, json);
    await promisify(execFile)(
      client,
      [
        'json?pad=10',
        `json?pad=${String(3 * 1024 * 1024)}`,
        `json?file=${zipped}`,
        `json?pad=${String(5 * 1024 * 1024)}`,
        `json?file=${broken}`,
        'text?pad=70000',
      ].map((p) => `http://127.0.0.1:${String(port)}/${p}`),
      { env: { ...process.env, APPDYNO_NET_DIR: dir }, timeout: 30_000 },
    );
    const seen = probeEntries(log(dir)).slice(before);
    expect(seen.map((e) => [e.status, e.how, e.rule, e.unasked])).toEqual([
      [203, 'mocked', rule?.id, undefined],
      [203, 'mocked', rule?.id, undefined],
      [203, 'mocked', rule?.id, undefined],
      [200, undefined, undefined, rule?.id],
      [200, undefined, undefined, rule?.id],
      [200, undefined, undefined, undefined],
    ]);
    // and each to 4 MB is kept whole, a compressed one as its text; of a longer one its size is known
    const h = { via: 'probe' as const, dir, log: join(dir, 'log.jsonl') };
    const [, long, opened, over, odd] = await Promise.all(
      seen.map((_, i) => folderDetail(h, before + i)),
    );
    expect(long?.requestBody).toHaveLength(long?.requestBodySize ?? 0);
    expect(opened).toMatchObject({ requestBody: json, requestOpened: true });
    expect(over?.requestBodySize).toBeGreaterThan(5 * 1024 * 1024);
    expect(odd).toMatchObject({ requestBodySize: json.length });
    for (const d of [over, odd]) expect(d).not.toHaveProperty('requestBody');
  });

  it('says of a body sent by a stream of no stated length that it was not kept', async () => {
    rmSync(join(dir, 'log.jsonl'), { force: true });
    writeFileSync(join(dir, 'control.json'), JSON.stringify({ bodies: true, rules: [] }));
    mkdirSync(join(dir, 'bodies'), { recursive: true });
    await promisify(execFile)(client, [`http://127.0.0.1:${String(port)}/text?stream=hello`], {
      env: { ...process.env, APPDYNO_NET_DIR: dir },
      timeout: 30_000,
    });
    const h = { via: 'probe' as const, dir, log: join(dir, 'log.jsonl') };
    const { entries } = await readCaptured(h);
    const [sent] = entries;
    if (!sent) throw new Error('no request');
    expect(lacking(sent, await folderDetail(h, 0), 'request')).toBe(
      'its request body was not kept',
    );
  });

  it('says an event longer than it holds by its start, and that it was kept in part', async () => {
    rmSync(join(dir, 'log.jsonl'), { force: true });
    writeFileSync(join(dir, 'control.json'), JSON.stringify({ bodies: true, rules: [] }));
    await promisify(execFile)(client, [`http://127.0.0.1:${String(port)}/long`], {
      env: { ...process.env, APPDYNO_NET_DIR: dir },
      timeout: 30_000,
      maxBuffer: 16 * 1024 * 1024,
    });
    const h = { via: 'probe' as const, dir, log: join(dir, 'log.jsonl') };
    const { entries } = await readCaptured(h);
    const [stream] = entries;
    if (!stream) throw new Error('no request');
    const detail = await folderDetail(h, 0);
    expect(detail?.messages?.map((m) => m.text?.slice(0, 5))).toEqual(['one', 'xxxxx', 'three']);
    expect(lacking(stream, detail, 'response')).toBe('1 of its 3 messages were kept in part');
  });

  it("keeps all of an event's line, whatever its text holds that is a line's end elsewhere", async () => {
    rmSync(join(dir, 'log.jsonl'), { force: true });
    writeFileSync(join(dir, 'control.json'), JSON.stringify({ bodies: true, rules: [] }));
    await promisify(execFile)(client, [`http://127.0.0.1:${String(port)}/marks`], {
      env: { ...process.env, APPDYNO_NET_DIR: dir },
      timeout: 30_000,
    });
    const h = { via: 'probe' as const, dir, log: join(dir, 'log.jsonl') };
    const detail = await folderDetail(h, 0);
    expect(detail?.messages?.map((m) => m.text)).toEqual([
      '{"said":"one\u2028two\u0085three"}\nfour\nfive',
    ]);
  });

  it('holds a request longer where a person asks, and lets it go at its new time, no sooner', async () => {
    writeFileSync(
      join(dir, 'control.json'),
      JSON.stringify({
        bodies: false,
        rules: rulesOf(['127.0.0.1/held hold holdMs=1000'].map(ruleLine)),
      }),
    );
    const started = Date.now();
    const fetched = promisify(execFile)(client, [`http://127.0.0.1:${String(port)}/held`], {
      env: { ...process.env, APPDYNO_NET_DIR: dir },
      timeout: 30_000,
    });
    let [h] = listHeld(dir);
    for (let i = 0; i < 300 && !h; i++) {
      await sleep(10);
      [h] = listHeld(dir);
    }
    if (!h) throw new Error('nothing was held');
    expect(await holdLonger(dir, h.key, h.until + 2_000)).toEqual({
      done: 'taken',
      until: h.until + 2_000,
    });
    // its file and its line say the new time, in the words appdyno's proxy says them
    expect(listHeld(dir)[0]?.until).toBe(h.until + 2_000);
    expect(probeEntries(log(dir)).at(-1)?.holding).toMatchObject({
      until: new Date(h.until + 2_000).toISOString(),
    });
    const { stdout } = await fetched;
    expect(JSON.parse(stdout.trim()) as Fetched).toMatchObject({ status: 200, error: '' });
    expect(Date.now() - started).toBeGreaterThanOrEqual(3_000);
    expect(probeEntries(log(dir)).at(-1)?.held).toBe(
      'let go as it was after 3 s: no one let it go',
    );
  });

  it('says whose the end of a held one is: a status or a failure given it is not the server’s', async () => {
    writeFileSync(
      join(dir, 'control.json'),
      JSON.stringify({ bodies: false, rules: rulesOf(['127.0.0.1/* hold=answer'].map(ruleLine)) }),
    );
    const ends = [{ status: 503 }, { fail: 'dns' as const }, {}];
    for (const go of ends) {
      const fetched = promisify(execFile)(client, [`http://127.0.0.1:${String(port)}/given`], {
        env: { ...process.env, APPDYNO_NET_DIR: dir },
        timeout: 30_000,
      });
      let [h] = listHeld(dir);
      for (let i = 0; i < 300 && !h; i++) {
        await sleep(10);
        [h] = listHeld(dir);
      }
      if (!h) throw new Error('nothing was held');
      await letGo(dir, h.key, { ...go, said: 'let go' });
      await fetched;
    }
    const last = probeEntries(log(dir)).slice(-ends.length);
    expect(last.map((e) => [e.how, e.made, !!e.error])).toEqual([
      ['held', true, false],
      ['held', true, true],
      ['held', undefined, false],
    ]);
  });

  it('counts a rule that runs out over each start of the app, from when it was set', async () => {
    const lines = ['status=401 times=1 turn=1', 'status=500 times=1 turn=2', 'status=201 turn=3'];
    const setAt = (since: number) => {
      const rules = rulesOf(lines.map((l) => ruleLine(`127.0.0.1/pay ${l}`)));
      writeFileSync(
        join(dir, 'control.json'),
        JSON.stringify({ bodies: false, rules: rules.map((r) => ({ ...r, since })) }),
      );
    };
    /** An app started anew, which asks that often. */
    const started = async (asks: number) => {
      const urls = Array.from({ length: asks }, () => `http://127.0.0.1:${String(port)}/pay`);
      const env = { ...process.env, APPDYNO_NET_DIR: dir };
      const { stdout } = await promisify(execFile)(client, urls, { env, timeout: 30_000 });
      const answers = stdout.trim().split('\n');
      return answers.map((l) => (JSON.parse(l) as Fetched).status);
    };
    setAt(1);
    expect(await started(1)).toEqual([401]);
    expect(await started(3)).toEqual([500, 201, 201]);
    // set again it begins again, and of apps that ask at once each answer goes to one
    setAt(2);
    const atOnce = await Promise.all([started(1), started(1), started(1), started(1)]);
    expect(atOnce.flat().sort()).toEqual([201, 201, 401, 500]);
  });
});
