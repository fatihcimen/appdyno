import { brotliCompressSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { HTTP_ANSWERS, servedVm, type Answer } from '@appdyno/testing/dart-vm.js';
import { DartHttp, type DartVmReach } from '../src/index.js';

const closing: (() => Promise<void>)[] = [];
afterEach(async () => {
  await Promise.all(closing.splice(0).map((c) => c()));
});

/** The answer recorded for a call, with what it was asked. */
const recorded = (name: string) => HTTP_ANSWERS[name];
const PROFILE = recorded('getHttpProfile') as {
  result: { requests: { id: string; startTime: number; response?: { endTime?: number } }[] };
};
const [GOT, POSTED, REFUSED] = PROFILE.result.requests.map((r) => r.id);

/**
 * The recorded app's service, its profiling of requests off until told, and its VM started at `started`; the calls
 * that change it.
 */
async function served(o: { started?: number; profile?: unknown; whole?: unknown } = {}) {
  const told: string[] = [];
  let on = false;
  const answer: Answer = (method, params) => {
    if (method === 'getVM') {
      const vm = recorded('getVM') as { result: Record<string, unknown> };
      return o.started === undefined
        ? vm
        : { ...vm, result: { ...vm.result, startTime: o.started } };
    }
    if (method === 'ext.dart.io.httpEnableTimelineLogging') {
      const enabled = params.get('enabled');
      if (enabled !== null) {
        told.push(`logging ${enabled}`);
        on = enabled === 'true';
      }
      return recorded(on ? 'httpEnableTimelineLogging-set' : 'httpEnableTimelineLogging-off');
    }
    if (method === 'ext.dart.io.getHttpProfile')
      return params.has('updatedSince') ? recorded('getHttpProfile-none') : (o.profile ?? PROFILE);
    if (method === 'ext.dart.io.getHttpProfileRequest')
      return (
        o.whole ??
        recorded(
          `getHttpProfileRequest-${String([GOT, POSTED, REFUSED].indexOf(params.get('id') ?? ''))}`,
        )
      );
    return undefined;
  };
  const s = await servedVm(answer);
  closing.push(s.close);
  const reach: DartVmReach = (_app, f) => f(s.vm);
  return { http: new DartHttp(reach), told, vm: s.vm, asked: s.asked };
}

const VM_STARTED = (recorded('getVM') as { result: { startTime: number } }).result.startTime;
/** A capture started before the recorded requests, of the recorded app's process. */
const BEFORE = { via: 'dart', app: 'dev.shop', since: 0, vm: VM_STARTED };
/** The same, started with its bodies kept. */
const BODIES = { ...BEFORE, bodies: 1 };

describe("a Flutter app's requests, from its Dart VM service", () => {
  it('start with its profiling of them on, from its own clock, and say whether it was on before', async () => {
    const { http, told } = await served();
    expect(await http.start('dev.shop')).toEqual({
      via: 'dart',
      app: 'dev.shop',
      since: 1795296943748220,
      vm: VM_STARTED,
    });
    expect(told).toEqual(['logging true']);
    expect(http.path()).toMatchObject({ via: 'dart' });
  });

  it('are listed by their place since the start, each with when it ended, its status or its failure and how long it took', async () => {
    const { http } = await served();
    const { entries, note } = await http.read(BEFORE);
    expect(note).toBeUndefined();
    expect(entries).toEqual([
      {
        id: 0,
        at: '2026-11-21T21:12:47.607Z',
        method: 'GET',
        url: 'http://10.0.2.2:8765/hello?n=1',
        status: 200,
        ms: 533,
      },
      {
        id: 1,
        at: '2026-11-21T21:12:47.616Z',
        method: 'POST',
        url: 'http://10.0.2.2:8765/echo',
        status: 200,
        ms: 9,
      },
      {
        id: 2,
        at: '2026-11-21T21:12:49.648Z',
        method: 'GET',
        url: 'http://10.0.2.2:8765/hello?n=1',
        ms: 5,
        error:
          'SocketException: Connection refused (OS Error: Connection refused, errno = 111), address = 10.0.2.2, port = 50158',
      },
    ]);
    // one that began before the start is another's
    const since = PROFILE.result.requests[1]?.startTime ?? 0;
    expect((await http.read({ ...BEFORE, since })).entries.map((e) => e.method)).toEqual([
      'POST',
      'GET',
    ]);
  });

  it('list one under way as in flight, how long ago it began by the device clock', async () => {
    const [first] = PROFILE.result.requests;
    const open = { ...first, response: { ...first?.response, endTime: undefined } };
    const profile = { ...PROFILE, result: { ...PROFILE.result, requests: [open] } };
    const { http } = await served({ profile });
    const [e] = (await http.read(BEFORE)).entries;
    expect(e).toMatchObject({ id: 0, status: 200, inFlight: true });
  });

  it('give all of a long body, sent or answered, to 4 MB', async () => {
    const one = recorded('getHttpProfileRequest-1') as { result: Record<string, unknown> };
    const long = JSON.stringify({ pad: 'x'.repeat(200_000), attempt: 2 });
    const longer = 'y'.repeat(4 * 1024 * 1024 + 9);
    const { http } = await served({
      whole: {
        ...one,
        result: {
          ...one.result,
          requestBody: [...Buffer.from(long)],
          responseBody: [...Buffer.from(longer)],
        },
      },
    });
    const d = await http.detail(BODIES, 1);
    expect(d?.requestBody).toBe(long);
    expect(d?.responseBody).toBe(longer.slice(0, 4 * 1024 * 1024));
    expect([d?.requestBodySize, d?.responseBodySize]).toEqual([long.length, longer.length]);
  });

  it('give one whole: its headers both ways, its text bodies and when each phase came', async () => {
    const { http } = await served();
    expect(await http.detail(BODIES, 1)).toEqual({
      requestHeaders: {
        'user-agent': 'Dart/3.14 (dart:io)',
        'content-type': 'application/json; charset=utf-8',
        'transfer-encoding': 'chunked',
        'accept-encoding': 'gzip',
        host: '10.0.2.2:8765',
      },
      responseHeaders: expect.objectContaining({
        'content-type': 'application/json',
        'set-cookie': 'session=fixture-cookie',
      }) as unknown,
      requestBody: '{"name":"","password":"hunter2"}',
      requestBodySize: 32,
      responseBody: '{"echo":"{\\"name\\":\\"\\",\\"password\\":\\"hunter2\\"}"}',
      responseBodySize: 51,
      note: "by the app's client: Connection established +0 ms, Request sent +0 ms, Waiting (TTFB) +8 ms, Content Download +9 ms, done +9 ms",
    });
    expect(await http.detail(BODIES, 2)).toEqual({ requestHeaders: {}, responseHeaders: {} });
    expect(await http.detail(BODIES, 9)).toBeUndefined();
  });

  it('started without bodies, give one with its headers, phases and sizes from the list, its full record unread', async () => {
    const { http, asked } = await served();
    const one = await http.detail(BEFORE, 1);
    expect(one).toMatchObject({
      requestHeaders: expect.objectContaining({
        'content-type': 'application/json; charset=utf-8',
      }) as unknown,
      responseBodySize: 51,
      note: expect.stringMatching(/^by the app's client: Connection established/) as unknown,
    });
    expect(one).not.toHaveProperty('requestBody');
    expect(one).not.toHaveProperty('responseBody');
    expect((await http.detailMany(BEFORE, [0, 1])).get(1)).toEqual(one);
    expect(asked).not.toContain('ext.dart.io.getHttpProfileRequest');
  });

  it('give many at once for a save: each with a text body as one alone gives it, the rest from the list unread', async () => {
    const READ = 'ext.dart.io.getHttpProfileRequest';
    const { http, asked } = await served();
    const many = await http.detailMany(BODIES, [0, 1, 2, 7]);
    expect(asked.filter((m) => m === READ)).toHaveLength(2);
    expect([...many.keys()].sort()).toEqual([0, 1, 2]);
    for (const id of [0, 1, 2]) expect(many.get(id)).toEqual(await http.detail(BODIES, id));
    // an image's body is never kept: its size is the list's, where that is the body's own, and its record is not read
    type Listed = { response: { headers: Record<string, string[]> } };
    const requests = PROFILE.result.requests as unknown as Listed[];
    const image = requests.map((r, i) =>
      i ? r : { ...r, response: { ...r.response, headers: { 'content-type': ['image/png'] } } },
    );
    const pictured = await served({ profile: { result: { ...PROFILE.result, requests: image } } });
    expect((await pictured.http.detailMany(BODIES, [0])).get(0)).toMatchObject({
      responseHeaders: { 'content-type': 'image/png' },
      responseBodySize: 33,
    });
    expect(pictured.asked).not.toContain(READ);
  });

  /** The first request recorded, its answer as `response` has it and `body` of it: what many at once give of it. */
  const answered = async (response: object, body: Uint8Array) => {
    const [first] = PROFILE.result.requests;
    const one = { ...first, response: { ...first?.response, ...response } };
    const { http } = await served({
      profile: { ...PROFILE, result: { ...PROFILE.result, requests: [one] } },
      whole: { ...PROFILE, result: { ...one, responseBody: [...body] } },
    });
    return (await http.detailMany(BODIES, [0])).get(0);
  };

  it('give many at once saying of an answer whose length the list leaves out that it was not kept, its record unread', async () => {
    const headers = { 'content-type': ['application/octet-stream'] };
    const [first] = PROFILE.result.requests;
    const listed = async (response: object) => {
      const one = { ...first, response: { ...first?.response, contentLength: -1, ...response } };
      const profile = { ...PROFILE, result: { ...PROFILE.result, requests: [one] } };
      const { http, asked } = await served({ profile });
      const d = (await http.detailMany(BODIES, [0])).get(0);
      expect(asked).not.toContain('ext.dart.io.getHttpProfileRequest');
      return d;
    };
    expect(await listed({ headers })).toMatchObject({ unsaid: ['response'] });
    // one with no body, or a picture, which holds no words
    expect(await listed({ headers: {}, statusCode: 204 })).not.toHaveProperty('unsaid');
    const picture = { 'content-type': ['image/png'] };
    expect(await listed({ headers: picture })).not.toHaveProperty('unsaid');
  });

  it('give no text of a body left in an encoding, whose bytes are none', async () => {
    const headers = { 'content-type': ['application/json'], 'content-encoding': ['br'] };
    const packed = brotliCompressSync('{"name":"Ada"}');
    const got = await answered({ contentLength: packed.length, headers }, packed);
    expect(got).toMatchObject({ responseBodySize: packed.length });
    expect(got).not.toHaveProperty('responseBody');
    const said = { 'content-type': ['application/json'], 'content-encoding': ['utf-8'] };
    expect(await answered({ headers: said }, Buffer.from('{}'))).toMatchObject({
      responseBody: '{}',
    });
  });

  it('stop with its profiling put back off where it was off, and on where it was on', async () => {
    const off = await served();
    expect((await off.http.stop(BEFORE)).entries).toHaveLength(3);
    expect(off.told).toEqual(['logging true', 'logging false']);
    const on = await served();
    await on.http.stop({ ...BEFORE, was: 1 });
    expect(on.told).toEqual(['logging true']);
  });

  it('say an app started again since, whose requests before went with it', async () => {
    // the same process gives its start a millisecond apart from one call to the next
    const same = await served({ started: VM_STARTED + 1 });
    expect((await same.http.read(BEFORE)).note).toBeUndefined();
    const { http } = await served({ started: VM_STARTED + 60_000 });
    const { note, lacks } = await http.read(BEFORE);
    expect(note).toMatch(
      /^the app started again at 2026-11-21T\d\d:\d\d:\d\d\.\d{3}Z: what it sent before went with its process/,
    );
    expect(lacks).toBe(note);
  });

  it('stop all the same when the app has gone, saying why nothing could be read', async () => {
    const gone: DartVmReach = () =>
      Promise.reject(new Error("dev.shop's log names no Dart VM service"));
    const answer = await new DartHttp(gone).stop(BEFORE);
    expect(answer).toEqual({ entries: [], unread: "dev.shop's log names no Dart VM service" });
  });
});
