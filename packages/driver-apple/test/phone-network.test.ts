import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inCall } from '@appdyno/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Devicectl } from '../src/devicectl.js';
import { PhoneTraceNetwork } from '../src/phone-network.js';
import { recordTrace, traceStart, traceTable, type TraceRecording } from '../src/trace.js';

vi.mock('../src/trace.js', () => ({
  recordTrace: vi.fn(),
  traceTable: vi.fn(),
  traceStart: vi.fn(),
  forgetTrace: vi.fn(),
}));

const exported = (f: string) => readFileSync(join(import.meta.dirname, 'fixtures', f), 'utf8');
const xml = exported('ios-http-traffic.xml');
const UDID = '00008110-000A1B2C3D4E5F60';

/**
 * The trace tool as the source drives it: it says it started, records until it is told to end (or until `exits`, as
 * when the app ends), and leaves a trace in the capture's folder.
 */
function tool(o: { exits?: Promise<void>; table?: string; saveMs?: number } = {}) {
  const asked: TraceRecording[] = [];
  vi.mocked(recordTrace).mockImplementation(async (r) => {
    asked.push(r);
    const recording = must(r.during)();
    if (o.exits)
      await o.exits.then(() => {
        r.ended?.();
      });
    await recording;
    // the tool saves its trace for a while after it is told to end
    if (o.saveMs) await new Promise((resolve) => setTimeout(resolve, o.saveMs));
    const trace = join(r.dir, 'http-traffic.trace');
    mkdirSync(trace);
    return trace;
  });
  vi.mocked(traceTable).mockResolvedValue(o.table ?? xml);
  vi.mocked(traceStart).mockResolvedValue(Date.parse('2026-11-20T20:49:29.208Z'));
  return asked;
}

function must<T>(v: T | undefined): T {
  if (v === undefined) throw new Error('missing');
  return v;
}

function phone(app?: { builtByDeveloper?: boolean }, pid = 4242) {
  const woken = { n: 0 };
  const ctl = {
    app: () => Promise.resolve(app),
    wakeDeveloperServices: () => {
      woken.n++;
      return Promise.resolve();
    },
    pid: () => Promise.resolve(pid),
  } as unknown as Devicectl;
  return { network: new PhoneTraceNetwork(UDID, ctl), woken };
}

describe("an iPhone app's requests by a trace", () => {
  beforeEach(() => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-trace-net-')));
  });

  it('are asked of an app signed for development alone, before anything on the phone is woken', async () => {
    const asked = tool();
    const none = phone(undefined);
    await expect(none.network.start('trace', 'dev.app')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    const store = phone({ builtByDeveloper: false });
    await expect(store.network.start('trace', 'dev.app')).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: expect.stringContaining('get-task-allow') as unknown,
    });
    await expect(phone({}).network.start('probe', 'dev.app')).rejects.toMatchObject({
      code: 'UNSUPPORTED',
    });
    expect([none.woken.n, store.woken.n, asked.length]).toEqual([0, 0, 0]);
  });

  it('are recorded with the app launched under the recording, and are read only once it has ended', async () => {
    const asked = tool();
    const { network, woken } = phone({ builtByDeveloper: true });
    const h = await network.start('trace', 'dev.app');
    expect(woken.n).toBe(1);
    expect(asked).toEqual([
      expect.objectContaining({
        template: 'HTTP Traffic',
        instrument: true,
        device: UDID,
        launch: { app: 'dev.app' },
        dir: h.dir,
        endWithDuring: true,
      }),
    ]);
    await expect(network.read(h)).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: expect.stringMatching(/^a trace is read when its recording ends/) as unknown,
    });
    expect(await network.endedAt(h)).toBeUndefined();
    const end = await network.stop(h);
    expect(end.entries.map((e) => [e.id, e.method, e.status])).toEqual([
      [0, 'GET', 200],
      [1, 'POST', 405],
      [2, 'GET', 200],
    ]);
    expect(end.entries[0]?.at).toBe('2026-11-20T20:50:00.947Z');
    expect(end.note).toBe('dev.app ended with the recording, which launched it');
    // the trace was in the capture's folder, and both are gone
    expect(existsSync(String(h.dir))).toBe(false);
  });

  it('keep headers and bodies where asked, for a save at stop to read before the folder goes', async () => {
    tool();
    const { network } = phone({ builtByDeveloper: true });
    const bare = await network.start('trace', 'dev.app');
    await network.end(bare);
    expect(await network.detail(bare, 1)).toBeUndefined();
    await network.stop(bare);
    const h = await network.start('trace', 'dev.app', true);
    await network.end(h);
    expect(existsSync(join(String(h.dir), 'http-traffic.trace'))).toBe(false);
    expect((await network.read(h)).entries).toHaveLength(3);
    expect(await network.detail(h, 1)).toMatchObject({
      requestHeaders: { Authorization: 'Bearer fixture-bearer-0123456789' },
      requestBody: '{"user":"fixture","password":"fixture-pass-77"}',
      responseBody: '<!doctype html><title>Fixture</title>',
    });
    // a save reads them all with one read of the log
    const all = await network.detailMany(h, [0, 1, 2]);
    expect(all.get(1)?.requestBody).toBe('{"user":"fixture","password":"fixture-pass-77"}');
    await network.stop(h);
    expect(existsSync(String(h.dir))).toBe(false);
  });

  it('end by themselves after 10 minutes, said by when, and are read as a stop would', async () => {
    tool();
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
    try {
      const { network } = phone({ builtByDeveloper: true });
      const h = await network.start('trace', 'dev.app');
      await vi.advanceTimersByTimeAsync(599_000);
      expect(await network.endedAt(h)).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(await network.endedAt(h)).toBe(Date.now());
      expect((await network.stop(h)).entries).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('list a request the recording ended before in flight, through the capture folder as the probe has one', async () => {
    tool({ table: exported('mac-http-traffic-unfinished.xml') });
    const { network } = phone({ builtByDeveloper: true }, 84842);
    const end = await network.stop(await network.start('trace', 'dev.app'));
    expect(end.entries.map((e) => [e.url, e.status, e.ms, e.inFlight])).toEqual([
      ['http://127.0.0.1:47691/quick', 200, 60, undefined],
      ['http://127.0.0.1:47691/slow', undefined, 6_313, true],
    ]);
  });

  it("are read after a stop within a client's call's time, while the tool still saves them", async () => {
    tool({ saveMs: 55_000 });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      const { network } = phone({ builtByDeveloper: true });
      const h = await network.start('trace', 'dev.app');
      void network.end(h);
      const asClient = <T>(work: () => Promise<T>) =>
        inCall({ deadline: Date.now() + 45_000 }, work);
      const early = asClient(() => network.read(h)).then(
        () => undefined,
        (e: unknown) => e,
      );
      await vi.advanceTimersByTimeAsync(45_000);
      expect(await early).toMatchObject({
        code: 'TIMEOUT',
        message: expect.stringMatching(/^the trace is still being saved/) as unknown,
      });
      await vi.advanceTimersByTimeAsync(10_000);
      expect((await asClient(() => network.read(h))).entries).toHaveLength(3);
      await network.stop(h);
    } finally {
      vi.useRealTimers();
    }
  });

  it('say when the recording ended by itself, as the app ended, and still read it', async () => {
    let exit: () => void = () => undefined;
    tool({ exits: new Promise((r) => (exit = r)) });
    const { network } = phone({ builtByDeveloper: true });
    const h = await network.start('trace', 'dev.app');
    exit();
    await vi.waitFor(async () => expect(await network.endedAt(h)).toBeTypeOf('number'));
    expect((await network.stop(h)).entries).toHaveLength(3);
  });

  it('say, at a stop, that a recording another process holds is not here, and take its folder', async () => {
    tool();
    const { network } = phone({ builtByDeveloper: true });
    const h = await network.start('trace', 'dev.app');
    const other = phone({ builtByDeveloper: true }).network;
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-trace-other-'));
    expect(await other.stop({ ...h, dir })).toMatchObject({
      entries: [],
      unread: expect.stringMatching(/^this trace records in another appdyno process/) as unknown,
    });
    expect(existsSync(dir)).toBe(false);
    await network.stop(h);
  });
});
