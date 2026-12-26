import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  folderDetail,
  readCaptured,
  type NetworkDetail,
  type NetworkEntry,
  type NetworkHandle,
} from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import { checked, checkedIn } from '../src/network-check.js';
import { captures, readCapture, type Capture } from '../src/network-capture.js';
import { hasOf, searched } from '../src/network-has.js';
import { ownProxy } from '../src/network-own.js';
import type { Session } from '../src/session.js';

/** Each file opened, by its path, as a capture's log is read once for many requests. */
const opened = vi.hoisted(() => [] as string[]);
vi.mock('node:fs/promises', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs/promises')>();
  const open = ((path: string, ...rest: unknown[]) => {
    opened.push(path);
    return (fs.open as (...a: unknown[]) => Promise<unknown>)(path, ...rest);
  }) as typeof fs.open;
  return { ...fs, open };
});

const lines = (...l: object[]) => l.map((x) => JSON.stringify(x)).join('\n');

/** A capture's folder as the proxy keeps it: `n` POSTs ended, each with its detail kept in a file of its own. */
function folder(n: number) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-folder-'));
  mkdirSync(join(dir, 'bodies'));
  const h: NetworkHandle = { via: 'proxy', dir, log: join(dir, 'log.jsonl') };
  const log = Array.from({ length: n }, (_, i) =>
    lines(
      { begin: i + 1, at: 1_000 + i, method: 'POST', url: `https://api.test/pay/${i}` },
      {
        at: 1_100 + i,
        method: 'POST',
        url: `https://api.test/pay/${i}`,
        status: 200,
        n: i + 1,
        detail: `7-${i + 1}`,
      },
    ),
  );
  writeFileSync(String(h.log), log.join('\n'));
  for (let i = 0; i < n; i++)
    writeFileSync(
      join(dir, 'bodies', `7-${i + 1}.json`),
      JSON.stringify({ requestHeaders: {}, responseHeaders: {}, requestBody: `amount=${i}` }),
    );
  const read = () => readCaptured(h);
  return { h, dir, read };
}

const same = (text: string) => text;
const told = { clean: same, shownOf: (e: NetworkEntry) => e };

describe('a check of a capture kept in a folder', () => {
  it('fails where a body it looks in cannot be read, rather than passing on none found', async () => {
    const { h, dir, read } = folder(1);
    // a folder where the file should be: one that cannot be read, as root too
    const body = join(dir, 'bodies', '7-1.json');
    rmSync(body);
    mkdirSync(body);
    const detail = (id: number) => folderDetail(h, id);
    await expect(
      checkedIn(
        { read, detail, source: 'proxy' },
        { has: 'token=s3cr3t', timeoutMs: 1 },
        { absent: true },
        told,
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('reads its log once for many requests, not once for each', async () => {
    const { h, read } = folder(5);
    const { entries } = await read();
    // as `capture_network` reads appdyno's proxy's capture: many at once where the way reads many so
    const detail = Object.assign((id: number) => ownProxy.detail(h, id), {
      many: (ids: number[]) => ownProxy.detailMany(h, ids),
    });
    opened.length = 0;
    const { asked } = await searched({ entries }, detail, {}, hasOf('amount=3', same, true));
    expect([...asked.among.keys()]).toEqual([3]);
    expect(opened.filter((p) => p === h.log)).toHaveLength(1);
  });
});

describe('a check that waits', () => {
  it('reads a request that has ended once, not again at each look', async () => {
    const entries: NetworkEntry[] = [0, 1].map((id) => ({
      id,
      method: 'POST',
      url: `https://api.test/pay/${id}`,
      status: 200,
      ms: 10,
    }));
    const asked: number[] = [];
    const detail = (id: number) => {
      asked.push(id);
      return Promise.resolve<NetworkDetail>({
        requestHeaders: {},
        responseHeaders: {},
        requestBody: 'amount=1',
      });
    };
    await checkedIn(
      { read: () => Promise.resolve({ entries }), detail, source: 'probe' },
      { has: 'token=s3cr3t', timeoutMs: 600 },
      { absent: true },
      told,
    );
    // the newest first, as of several that fit it is the one meant
    expect(asked).toEqual([1, 0]);
  });

  it('gives the newest of several that fit, and all of a count in their order', async () => {
    const entries: NetworkEntry[] = [0, 1, 2].map((id) => ({
      id,
      method: 'POST',
      url: 'https://api.test/pay',
      status: id === 2 ? 500 : 200,
    }));
    const ids = async (many: { count?: number }) => {
      const r = await checkedIn(
        {
          read: () => Promise.resolve({ entries }),
          detail: () => Promise.resolve(undefined),
          source: 'probe',
        },
        { status: '200', timeoutMs: 0 },
        many,
        told,
      );
      return (r.data as { entries: NetworkEntry[] }).entries.map((e) => e.id);
    };
    expect(await ids({})).toEqual([1]);
    expect(await ids({ count: 2 })).toEqual([0, 1]);
  });
});

describe('a check of a body kept only in part', () => {
  const headers = (type = 'application/json') => ({
    requestHeaders: { 'Content-Type': type },
    responseHeaders: { 'Content-Type': type },
  });
  const entry: NetworkEntry = {
    id: 1,
    method: 'POST',
    url: 'https://api.test/v1/pay',
    status: 201,
    ms: 10,
  };
  const check = (
    detail: NetworkDetail | undefined,
    many: { absent?: boolean; count?: number },
    has = 'attempt=3',
    of: Partial<NetworkEntry> = {},
  ) =>
    checkedIn(
      {
        read: () => Promise.resolve({ entries: [{ ...entry, ...of }] }),
        detail: () => Promise.resolve(detail),
        source: 'probe',
      },
      { contains: '/v1/pay', has, timeoutMs: 1 },
      many,
      told,
    );
  const whole = JSON.stringify({ pad: 'x'.repeat(66_000), attempt: 3 });
  const cut = { ...headers(), requestBody: whole.slice(0, 65_536), requestBodySize: 66_022 };

  it('fails, as the rest may hold what must not be there', async () => {
    await expect(check({ ...cut, requestBody: whole }, { absent: true })).rejects.toThrow(
      /^1 request .* came, where none may/,
    );
    await expect(check(cut, { absent: true })).rejects.toMatchObject({
      code: 'CHECK_FAILED',
      message:
        "1 request /v1/pay could not be looked in whole, and may have attempt=3: POST api.test/v1/pay 201 (id 1): the first 65536 B of its request body's 66022 were kept",
      hint: 'contains, method, status or after leaves such requests out; a body is kept to 4 MB',
    });
    await expect(check(cut, { count: 0 })).rejects.toThrow(/could not be looked in whole/);
    await expect(check(cut, { count: 1 })).rejects.toThrow(/could not be looked in whole/);
  });

  it.each([
    [
      'is no text',
      { ...headers('application/zip'), requestBodySize: 900 },
      'attempt=3',
      /its request body \(900 B\) was not kept, or is no text$/,
    ],
    [
      'came after the capture was full',
      { ...headers(), requestBodySize: 40 },
      'attempt=3',
      /its request body \(40 B\) was not kept/,
    ],
    [
      'is of an answer',
      { ...headers('application/pdf'), responseBodySize: 900 },
      'response: attempt=3',
      /its response body \(900 B\) was not kept/,
    ],
    [
      'was sent compressed',
      {
        ...headers(),
        requestHeaders: { 'content-type': 'application/json', 'content-encoding': 'gzip' },
        requestBody: '\u001f�',
        requestBodySize: 2,
      },
      'attempt=3',
      /its request body was sent as gzip$/,
    ],
    [
      'is of a request with nothing kept',
      undefined,
      'attempt=3',
      /its headers and bodies were not kept$/,
    ],
  ])('fails for a body that %s', async (_, detail, has, why) => {
    await expect(check(detail, { absent: true }, has)).rejects.toThrow(why);
  });

  it('fails for a socket some of whose messages were not kept, or are no text', async () => {
    const at = '2026-01-01T00:00:01.000Z';
    const said = { at, dir: 'out' as const, type: 'text' as const, bytes: 2, text: 'hi' };
    const socket = (inside: number) => ({ kind: 'ws' as const, messages: { in: 0, out: inside } });
    const of = (messages: NetworkDetail['messages']) => ({ ...headers(), messages });
    await expect(check(of([said]), { absent: true }, 'x', socket(3))).rejects.toThrow(
      /1 of its 3 messages were kept$/,
    );
    await expect(
      check(
        of([said, { at, dir: 'in', type: 'binary', bytes: 9 }]),
        { absent: true },
        'x',
        socket(2),
      ),
    ).rejects.toThrow(/1 of its 2 messages is no text$/);
    await expect(check(of([said]), { absent: true }, 'x', socket(1))).resolves.toBeDefined();
  });

  it('passes for a body kept whole, one that was empty, and a picture', async () => {
    for (const d of [
      { ...headers(), requestBody: '{"attempt":2}', requestBodySize: 13 },
      { ...headers(), requestBodySize: 0 },
      { ...headers('image/png'), requestBodySize: 90_000 },
    ])
      await expect(check(d, { absent: true })).resolves.toBeDefined();
  });

  it('says of a miss that what was kept lacks it, not the body', async () => {
    await expect(check(cut, {})).rejects.toThrow(
      /the first 65536 B of its request body's 66022 were kept, with no attempt=3$/,
    );
  });

  // the value is told by its path alone, and a body cut has no paths: its words elsewhere in it are no value of it
  it.each([
    ['cut', (text: string) => ({ requestBody: text.slice(0, 65_536), requestBodySize: 66_100 })],
    [
      'cut by what wrote the file, which says no size',
      (text: string) => ({ requestBody: text.slice(0, 900) }),
    ],
  ])('never takes words of a JSON body %s for the value asked of it', async (_, kept) => {
    const noted = JSON.stringify({
      note: 'last try: attempt=3',
      pad: 'x'.repeat(66_000),
      attempt: 2,
    });
    const said = { ...headers(), requestBody: noted, requestBodySize: noted.length };
    await expect(check(said, { absent: true })).resolves.toBeDefined();
    await expect(check(said, { count: 1 })).rejects.toThrow(/its request body has \{"attempt":2\}/);
    const part = { ...headers(), ...kept(noted) };
    for (const many of [{}, { count: 1 }, { count: 0 }, { absent: true }])
      await expect(check(part, many), JSON.stringify(many)).rejects.toThrow(
        /the first 65536 B of its request body's 66100 were kept|its request body begins as JSON and does not read as it/,
      );
    // words that name no path are looked for as they are written, and found where they stand
    await expect(check(part, { count: 1 }, 'last try')).resolves.toBeDefined();
  });

  it('never takes words of a message cut for a value of it', async () => {
    const at = '2026-01-01T00:00:01.000Z';
    const text = `{"note":"attempt=3","pad":"${'x'.repeat(65_000)}`;
    const d = {
      ...headers(),
      messages: [{ at, dir: 'out' as const, type: 'text' as const, bytes: 70_000, text }],
    };
    const of = { kind: 'ws' as const, messages: { in: 0, out: 1 } };
    await expect(check(d, { count: 1 }, 'attempt=3', of)).rejects.toThrow(
      /1 of its 1 messages were kept in part/,
    );
  });

  it('is said of a search too, which cannot tell that such a request lacks it', async () => {
    const detail = () => Promise.resolve(cut);
    const { read } = await searched(
      { entries: [entry] },
      detail,
      {},
      hasOf('attempt=3', same, true),
    );
    expect(read.note).toBe(
      '1 of the 1 looked in was kept only in part or not at all, and may have it: id 1',
    );
  });
});

describe("a read of a capture by appdyno's own proxy", () => {
  it('has the device find the proxy again where it lost its way there, and says it, but for a bare read', async () => {
    const { h } = folder(2);
    const asked: string[] = [];
    let lost: string | undefined = 'the device lost its way';
    const settings = {
      proxyAgain: (proxy: string) => {
        asked.push(proxy);
        return Promise.resolve(lost);
      },
    };
    const s = { device: { serial: 'R58M', settings } } as unknown as Session;
    const c: Capture = {
      via: 'proxy',
      since: 1,
      handle: { ...h, port: 8080 },
      proxy: '127.0.0.1:8080',
    };
    const read = await readCapture(s, c);
    expect(read?.entries).toHaveLength(2);
    expect(read?.note).toBe('the device lost its way');
    expect(asked).toEqual(['127.0.0.1:8080']);
    expect((await readCapture(s, c, true))?.note).toBeUndefined();
    expect(asked).toHaveLength(1);
    lost = undefined;
    expect((await readCapture(s, c))?.note).toBeUndefined();
  });

  it('passes no check for none once the way to the proxy was lost, whoever read of it first, but for one that asks past it', async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-lost-')));
    try {
      const { h } = folder(2);
      let lost: string | undefined;
      const settings = { proxyAgain: () => Promise.resolve(lost) };
      const s = { device: { serial: 'R58M', settings } } as unknown as Session;
      const c: Capture = {
        via: 'proxy',
        since: 1,
        handle: { ...h, port: 8080 },
        proxy: '127.0.0.1:8080',
      };
      captures.write('R58M', c);
      const answers = { ...told, detailOf: () => () => Promise.resolve(undefined) };
      const none = (after?: number) =>
        checked(
          s,
          c,
          { entries: [] },
          { contains: '/refund', timeoutMs: 1, ...(after !== undefined && { after }) },
          { absent: true },
          answers as unknown as Parameters<typeof checked>[5],
        );
      await expect(none()).resolves.toBeDefined();
      // the cable out and in again, which a list of the requests found first and said
      lost = 'the device lost its way';
      expect((await readCapture(s, c))?.note).toBe('the device lost its way');
      lost = undefined;
      const later = await readCapture(s, c);
      expect(later?.lacks).toMatch(/lost its way to appdyno's proxy/);
      expect(later?.note).toBe(later?.lacks);
      await expect(none()).rejects.toMatchObject({
        code: 'CHECK_FAILED',
        message: expect.stringMatching(
          /lost its way to appdyno's proxy .*: none cannot be told$/,
        ) as string,
      });
      // a request that came through once the way stood again: past it nothing is missing
      const at = Date.now() + 5;
      const url = 'https://api.test/cart';
      appendFileSync(
        String(h.log),
        `\n${lines({ begin: 3, at, method: 'GET', url }, { at, method: 'GET', url, status: 200, n: 3 })}`,
      );
      const newest = (await readCapture(s, c, true))?.entries.at(-1)?.id ?? 0;
      await expect(none(newest)).resolves.toBeDefined();
      await expect(none(newest - 1)).rejects.toMatchObject({ code: 'CHECK_FAILED' });
      // one that began before the way was lost and ended after: what is missing came after it too
      appendFileSync(
        String(h.log),
        `\n${lines({ begin: 4, at: at - 60_000, method: 'GET', url }, { at, method: 'GET', url, status: 200, ms: 60_000, n: 4 })}`,
      );
      await expect(none(newest + 1)).rejects.toMatchObject({ code: 'CHECK_FAILED' });
      // a capture begun anew has lost nothing
      captures.write('R58M', { ...c, since: 2 });
      expect((await readCapture(s, { ...c, since: 2 }))?.lacks).toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
