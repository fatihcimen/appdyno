import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must, type NetworkSource } from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import { ServerContext } from '../src/context.js';
import { captures } from '../src/network-capture.js';
import { detailOf, harEntries } from '../src/network-har.js';
import { eachEntry } from '../src/network-har-walk.js';
import { DEFAULT_POLICY, redactLog, type Policy } from '../src/policy.js';
import { textOf } from '../src/tool.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { checkedOps } from '@appdyno/testing/calls.js';

const dir = mkdtempSync(join(tmpdir(), 'appdyno-har-'));
let files = 0;
const file = (text: string) => {
  const f = join(dir, `${files++}.har`);
  writeFileSync(f, text);
  return f;
};
const har = (entries: unknown[]) =>
  file(JSON.stringify({ log: { version: '1.2', pages: [], entries } }, null, 1));

describe('an address in a capture', () => {
  it('loses what signs it, as a link to a file in a store or behind a CDN has', () => {
    const clean = (url: string) => redactLog(DEFAULT_POLICY, url);
    expect(
      clean(
        'https://files.store.example/a.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20261116&X-Amz-Date=20261116T000000Z&X-Amz-Security-Token=FwoGZXIvYXdzEJr&X-Amz-Signature=5d672d79c15b13162d9279b0855cfba6',
      ),
    ).toBe(
      'https://files.store.example/a.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=•••&X-Amz-Date=20261116T000000Z&X-Amz-Security-Token=•••&X-Amz-Signature=•••',
    );
    expect(
      clean(
        'https://acct.store.example/c/a.jpg?sv=2026-01-01&se=2026-11-17T00%3A00Z&sig=Zm9vYmFyYmF6cXV4',
      ),
    ).toBe('https://acct.store.example/c/a.jpg?sv=2026-01-01&se=2026-11-17T00%3A00Z&sig=•••');
    expect(
      clean(
        'https://d111.cdn.example/a.mp4?Expires=1794787200&Signature=nitfHRCrtziwO2HwPfWw~yYDhUF5EwRunQA&Key-Pair-Id=K2JCJMDEHXQW5F',
      ),
    ).toBe(
      'https://d111.cdn.example/a.mp4?Expires=1794787200&Signature=•••&Key-Pair-Id=K2JCJMDEHXQW5F',
    );
  });
});

describe('a proxy export', () => {
  const entry = (at: string, text?: string) => ({
    startedDateTime: at,
    time: 12.4,
    request: { method: 'POST', url: 'https://api.example.com/v1?token=abc' },
    response: { status: 201, content: { size: 3, ...(text && { text }) } },
  });

  it('gives each request, whether its body is there, and only those since the capture began', async () => {
    const list = await harEntries(
      har([entry('2026-01-01T00:00:00Z'), entry('2026-01-01T00:00:10Z', 'hey')]),
      Date.parse('2026-01-01T00:00:05Z'),
    );
    expect(list).toEqual([
      {
        at: '2026-01-01T00:00:10Z',
        method: 'POST',
        url: 'https://api.example.com/v1?token=abc',
        status: 201,
        ms: 12,
        bytes: 3,
        body: true,
      },
    ]);
    expect((await harEntries(har([entry('2026-01-01T00:00:00Z')])))[0]?.body).toBe(false);
  });

  it('takes braces and quotes in a body for what they are, and entries across chunks', async () => {
    const big = 'x'.repeat(300_000); // over one read of the stream
    const list = await harEntries(
      har([
        entry('2026-01-01T00:00:00Z', `{"a":"}}}\\"{{`),
        entry('2026-01-01T00:00:01Z', big),
        entry('2026-01-01T00:00:02Z', '"entries": [{'),
      ]),
    );
    expect(list.map((e) => e.at)).toEqual([
      '2026-01-01T00:00:00Z',
      '2026-01-01T00:00:01Z',
      '2026-01-01T00:00:02Z',
    ]);
  });

  it('calls a file that is no export what it is', async () => {
    await expect(harEntries(file('not json'))).rejects.toThrow(/not a HAR file/);
    await expect(harEntries(file('{"log":{"entries":[{"a"'))).resolves.toEqual([]);
    await expect(harEntries(file('{"log":{"entries":[{"a";1}]}}'))).rejects.toThrow(
      /^not a HAR file: /,
    );
  });

  it('lets what failed in reading it, or in what was done with a request, say so itself', async () => {
    const missing = join(dir, 'gone.har');
    await expect(harEntries(missing)).rejects.toThrow(/gone\.har could not be read: ENOENT/);
    const one = har([entry('2026-01-01T00:00:00Z', 'hey')]);
    const broke = eachEntry(one, () => {
      throw new Error('the reader broke');
    });
    await expect(broke).rejects.toThrow(/^the reader broke$/);
  });

  it('decodes no body that is neither text nor a picture, as none of it is kept', () => {
    const bytes = Buffer.from([0, 1, 2, 250, 251, 252]).toString('base64');
    const answered = (mimeType: string, text = bytes) => ({
      request: { method: 'GET', url: 'https://a.test/b' },
      response: { status: 200, content: { mimeType, encoding: 'base64', text } },
    });
    const from = vi.spyOn(Buffer, 'from');
    try {
      expect(detailOf(answered('application/octet-stream'), Infinity)).not.toHaveProperty(
        'responseBody',
      );
      const decoded = (from.mock.calls as unknown[][]).filter(([, coded]) => coded === 'base64');
      expect(decoded).toEqual([]);
      // a picture and a text in base64 are still read
      expect(detailOf(answered('image/png'))).toMatchObject({ responseImage: bytes });
      const tea = Buffer.from('tea').toString('base64');
      expect(detailOf(answered('text/plain', tea)).responseBody).toBe('tea');
    } finally {
      from.mockRestore();
    }
  });

  it('is read on any device, bounded, with credentials hidden, from where a tool reads alone', async () => {
    const device = new FakeDevice();
    const capture = (policy: Policy) =>
      must(
        checkedOps(
          new ServerContext(
            policy,
            [
              {
                list: () =>
                  Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
                handles: () => true,
                open: () => device,
              },
            ],
            { app: 'dev.app' },
          ),
        ).capture_network,
        'capture_network',
      );
    // a HAR outside the folders a tool reads, as a person's own export in a folder of theirs, is not read
    const outside = capture(DEFAULT_POLICY);
    await expect(
      outside.handler(outside.input.parse({ action: 'read', har: har([]) })),
    ).rejects.toMatchObject({ code: 'POLICY_DENIED' });
    const op = capture({ ...DEFAULT_POLICY, writeDirs: [dir] });
    const list = Array.from({ length: 10 }, (_, i) => ({
      ...entry('2026-01-01T00:00:00Z'),
      request: { method: 'GET', url: `https://a.test/${i}?token=abc` },
    }));
    const r = await op.handler(op.input.parse({ action: 'read', har: har(list), limit: 3 }));
    const text = r.blocks.map((b) => (b.type === 'text' ? b.text : '')).join('\n');
    // the host's own line, then the first of its paths the limit has room for, each query by its names
    expect(text).toMatch(/^2 of 10 from .*: contains, method, status or after narrows it\n/);
    expect(text).toContain(
      '\na.test:\n  0 GET /0?token 201 12 ms 3 B\n  1 GET /1?token 201 12 ms 3 B',
    );
    expect(text).not.toContain('/2?token');
    expect(text).not.toContain('abc');
    const narrowed = await op.handler(
      op.input.parse({ action: 'read', har: har(list), contains: 'a.test', limit: 3 }),
    );
    const whole = narrowed.blocks.map((b) => (b.type === 'text' ? b.text : '')).join('\n');
    expect(whole).toMatch(/^3 of 10 from/);
    expect(whole).toContain('https://a.test/9?token=•••');
    expect(whole).not.toContain('https://a.test/6');
    expect(text).toMatch(
      /bodies: 0 of 10 in the file; read with har and id gives one request whole/,
    );
    // a start with no way names the ways this device has, and points to what each sees
    await expect(op.handler(op.input.parse({ action: 'start' }))).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
      message: expect.stringMatching(/^start needs via: this device has proxy/) as unknown,
      hint: 'capture_network paths says what each sees, and what it costs',
    });
  });
});

describe('a packet trace that has ended by itself', () => {
  /** A device whose trace runs until `ended` says when it ended, and holds one row. */
  const traced = (ended: () => number | undefined, probe = false) => {
    process.env.APPDYNO_STATE_DIR = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
    const device = new FakeDevice();
    const way = { starts: 0, stops: 0 };
    const network: NetworkSource = {
      paths: () =>
        Promise.resolve([
          { via: 'packets', sees: 'packets by port' },
          ...(probe ? [{ via: 'probe' as const, sees: "the app's own requests" }] : []),
        ]),
      start: (via) => Promise.resolve({ via, n: ++way.starts }),
      ...(probe && { control: () => undefined }),
      read: () => Promise.resolve({ entries: [] }),
      stop: () => {
        way.stops++;
        return Promise.resolve({
          entries: [{ direction: 'Received', host: 'TCP port 443', packets: 3, bytes: 900 }],
        });
      },
      endedAt: () => Promise.resolve(ended()),
    };
    Object.assign(device, { network });
    const ctx = new ServerContext(
      DEFAULT_POLICY,
      [
        {
          list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
          handles: () => true,
          open: () => device,
        },
      ],
      { app: 'dev.app' },
    );
    const op = must(checkedOps(ctx).capture_network, 'capture_network');
    const start = () => op.handler(op.input.parse({ action: 'start', via: 'packets' }));
    return { device, way, start, op };
  };

  it('is read and ended by a throttle, which goes on by the probe and says what it saw', async () => {
    const { device, way, start, op } = traced(() => Date.parse('2026-11-18T22:35:23.000Z'), true);
    await start();
    const r = await op.handler(op.input.parse({ action: 'throttle', throttle: '3g' }));
    const text = textOf(r.blocks);
    expect(text).toContain(
      `the last capture on ${device.serial}, by packets, ended on its own at 2026-11-18T22:35:23.000Z:\n`,
    );
    expect(text).toContain('TCP port 443');
    expect(way).toEqual({ starts: 2, stops: 1 });
    expect(captures.read(device.serial)).toMatchObject({ via: 'probe', throttle: '3g' });
  });

  it('is read and ended by the next start, which says what it saw', async () => {
    const { device, way, start } = traced(() => Date.parse('2026-11-18T22:35:23.000Z'));
    await start();
    const text = textOf((await start()).blocks);
    expect(text).toMatch(/^capturing by packets/);
    expect(text).toContain(
      `\nthe last capture on ${device.serial}, by packets, ended on its own at 2026-11-18T22:35:23.000Z:\n`,
    );
    expect(text).toContain('TCP port 443');
    expect(way).toEqual({ starts: 2, stops: 1 });
  });

  it('refuses while it runs, saying how it ends', async () => {
    const { way, start } = traced(() => undefined);
    await start();
    await expect(start()).rejects.toMatchObject({
      code: 'DEVICE_CLAIMED',
      message: expect.stringMatching(/^packets has been capturing on .* since /) as unknown,
      hint: 'capture_network read has what it saw so far; capture_network stop ends it',
    });
    expect(way).toEqual({ starts: 1, stops: 0 });
  });
});
