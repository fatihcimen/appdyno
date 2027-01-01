import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CrashesQuery, InputEvent } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext, type ActivityLine, type Policy } from '@appdyno/ops';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deviceClock } from '../src/device-clock.js';
import { actsBeside } from '../src/window-network-acts.js';
import { windowTimeline } from '../src/window-timeline.js';

const NOW = Date.parse('2027-01-01T19:46:00.000Z');
let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-ends-'));
  process.env.APPDYNO_STATE_DIR = state;
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(state, { recursive: true, force: true });
});

const TAP: InputEvent[] = [0, 2].map((p) => ({ kind: 'touch', p: p as 0 | 2, x: 0.5, y: 0.5 }));
const died: ActivityLine = {
  at: NOW,
  tool: 'tap_screen',
  ms: 900,
  ok: false,
  args: {},
  code: 'APP_NOT_RUNNING',
  died: 'dev.shop',
};

/** A device with the shop in front, its timeline shown, and a report of its crash written `afterMs` after it is asked for. */
function on({
  policy = DEFAULT_POLICY,
  shown = true,
  reason = 'token=abc Fatal error',
  detail,
}: { policy?: Policy; shown?: boolean; reason?: string; detail?: string } = {}) {
  const device = new FakeDevice();
  const apps = [
    { id: 'dev.shop', name: 'Shop' },
    { id: 'dev.other', name: 'Other' },
  ];
  device.apps = { listApps: () => Promise.resolve(apps) } as unknown as FakeDevice['apps'];
  const at = { front: 'dev.shop' as string | undefined, crashes: [] as number[] };
  device.foreground = () => Promise.resolve(at.front);
  const asked: CrashesQuery[] = [];
  device.crashes = (q) => {
    asked.push(q);
    const written = at.crashes.filter((ms) => Date.now() >= ms + 2_500 && ms >= (q.since ?? 0));
    const reports = written
      .sort((a, b) => b - a)
      .slice(0, q.limit)
      .map((ms) => ({ at: new Date(ms).toISOString(), reason, ...(detail && { detail }) }));
    return Promise.resolve({ reports, source: 'fake' });
  };
  const told: Record<string, unknown>[] = [];
  const session = () => ({ tell: (m: Record<string, unknown>) => void told.push(m) });
  const ctx = new ServerContext(policy, []);
  const timeline = windowTimeline(ctx, device, session, actsBeside('emulator-1'));
  if (shown) timeline.onWindow({ op: 'paneWatch', pane: 'timeline', on: true, level: 'line' });
  const crash = () => {
    at.crashes.push(Date.now());
    at.front = 'home.screen';
    device.running = false;
  };
  return {
    device,
    at,
    asked,
    timeline,
    crash,
    tap: () => {
      for (const e of TAP) timeline.input(e);
    },
    crashes: () => told.flatMap((m) => (m.crash ? [m.crash] : [])),
  };
}

const SHOP_CRASHED = { at: NOW, app: 'Shop', reason: 'token=••• Fatal error' };

describe("an app's end on a window's timeline", () => {
  it('is a crash by its name and time once its report is written, where an agent’s call ended it', async () => {
    const t = on();
    t.crash();
    t.timeline.heard(died);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(t.crashes()).toEqual([]);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(t.crashes()).toEqual([SHOP_CRASHED]);
    expect(t.asked[0]).toMatchObject({ app: 'dev.shop', own: true, quick: true });
    // one from before the call is another end's
    expect(t.asked[0]?.since).toBeGreaterThan(NOW - 5_000);
    // told once, and looked for no more
    const looks = t.asked.length;
    await vi.advanceTimersByTimeAsync(120_000);
    expect([t.crashes().length, t.asked.length]).toEqual([1, looks]);
  });

  it("stands at its time by this Mac's clock, each once, where the device's is behind", async () => {
    const t = on();
    let behind = 500;
    Object.assign(t.device, { passive: { wallClock: () => Promise.resolve(Date.now() - behind) } });
    t.crash();
    t.timeline.heard(died);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(t.crashes()).toEqual([{ ...SHOP_CRASHED, at: NOW + 500 }]);
    // its clock set anew since: what was told of a crash before stands, here as in the app's list of them
    behind = 0;
    await vi.advanceTimersByTimeAsync(600_000);
    expect(await deviceClock(t.device).stamp(NOW)).toBe(NOW + 500);
    expect(await deviceClock(t.device).stamp(NOW + 1)).toBe(NOW + 1);
  });

  it("is one where a person's own touch ended it, with nothing read while they only look", async () => {
    const t = on();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.asked).toEqual([]);
    t.tap();
    await vi.advanceTimersByTimeAsync(300);
    t.crash();
    await vi.advanceTimersByTimeAsync(8_000);
    expect(t.crashes()).toEqual([{ ...SHOP_CRASHED, at: NOW + 60_300 }]);
  });

  it('is one where it went by itself, as the open lanes read what is in front', async () => {
    const t = on();
    t.timeline.saw('dev.shop');
    await vi.advanceTimersByTimeAsync(0);
    vi.setSystemTime(NOW);
    t.crash();
    t.timeline.saw('');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(t.crashes()).toEqual([SHOP_CRASHED]);
  });

  it('is one where the system started it again at once, told by its process', async () => {
    const t = on();
    t.device.pid = '10';
    t.device.appPid = t.device.fakePid;
    t.timeline.saw('dev.shop');
    await vi.advanceTimersByTimeAsync(0);
    vi.setSystemTime(NOW);
    t.at.crashes.push(NOW);
    t.device.pid = '11';
    t.timeline.saw('dev.shop');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(t.crashes()).toEqual([SHOP_CRASHED]);
  });

  it('is one once the crash dialog that held its process is answered, however long that took', async () => {
    const t = on();
    t.device.pid = '10';
    t.device.appPid = t.device.fakePid;
    t.device.appCrashing = () => Promise.resolve(t.device.pid === '10');
    t.timeline.saw('dev.shop');
    await vi.advanceTimersByTimeAsync(0);
    for (let look = 0; look < 12; look++) {
      t.timeline.saw('');
      await vi.advanceTimersByTimeAsync(5_000);
    }
    expect(t.asked).toEqual([]);
    vi.setSystemTime(NOW);
    t.at.crashes.push(NOW);
    t.device.pid = undefined;
    t.timeline.saw('');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(t.crashes()).toEqual([SHOP_CRASHED]);
  });

  it('has the app’s own words for why, where its report has the signal alone', async () => {
    const t = on({ reason: 'EXC_BREAKPOINT SIGTRAP Trace/BPT trap: 5' });
    const log = (at: number, text: string) => [at, `Df Shop[53691:3d91505] ${text}`] as const;
    const lines = [
      log(NOW - 60_000, '(libswiftCore.dylib) Shop/Old.swift:1: Fatal error: of the time before'),
      log(NOW, '(libswiftCore.dylib) Shop/Cart.swift:12: Fatal error: token=abc out of range'),
      log(NOW + 1, '(CoreFoundation) closing'),
    ];
    const logs = vi.fn(() =>
      Promise.resolve({
        lines: lines.map(([, text]) => text),
        marks: lines.map(([at]) => ({ at })),
        source: 'fake',
      }),
    );
    t.device.logs = logs;
    t.crash();
    t.timeline.heard(died);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(t.crashes()).toEqual([
      { ...SHOP_CRASHED, reason: 'Fatal error: token=••• out of range (Shop/Cart.swift:12)' },
    ]);
    expect(logs).toHaveBeenCalledOnce();
  });

  it('has what was thrown, by the report’s stack or by the log of the process that ended', async () => {
    const thrown = 'java.lang.IllegalStateException: fixture crash';
    const t = on({ reason: 'APP CRASH(EXCEPTION)', detail: `${thrown}\n\tat dev.shop.Cart.pay` });
    t.device.logs = () => Promise.reject(new Error('not asked where the stack says it'));
    t.crash();
    t.timeline.heard(died);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(t.crashes()).toEqual([{ ...SHOP_CRASHED, reason: thrown }]);
    // the system kept no stack of this one, as it keeps few of an app
    const bare = on({ reason: 'APP CRASH(EXCEPTION)', detail: 'crash' });
    bare.device.pid = '10';
    bare.device.appPid = bare.device.fakePid;
    const logs = vi.fn(() =>
      Promise.resolve({
        lines: ['FATAL EXCEPTION: main', thrown].map((l) => `10 10 E AndroidRuntime: ${l}`),
        source: 'fake',
      }),
    );
    bare.device.logs = logs;
    bare.timeline.saw('dev.shop');
    await vi.advanceTimersByTimeAsync(0);
    bare.device.pid = undefined;
    bare.crash();
    bare.timeline.saw('');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(bare.crashes()).toMatchObject([{ reason: thrown }]);
    expect(logs).toHaveBeenCalledWith(expect.objectContaining({ app: 'dev.shop', pid: '10' }));
  });

  it('keeps its signal where the log says no more, or cannot be read', async () => {
    const t = on({ reason: 'EXC_BAD_ACCESS SIGSEGV' });
    t.device.logs = () => Promise.reject(new Error('no log'));
    t.crash();
    t.timeline.heard(died);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(t.crashes()).toEqual([{ ...SHOP_CRASHED, reason: 'EXC_BAD_ACCESS SIGSEGV' }]);
  });

  it('is told each time, though the report of the time before is there to be found again', async () => {
    const t = on();
    t.device.pid = '10';
    t.device.appPid = t.device.fakePid;
    t.tap();
    await vi.advanceTimersByTimeAsync(5_000);
    t.crash();
    t.timeline.heard({ ...died, at: Date.now() });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(t.crashes()).toHaveLength(1);
    // an agent starts it again, and it ends under a person's touch a few seconds on
    Object.assign(t.at, { front: 'dev.shop' });
    t.device.pid = '11';
    await vi.advanceTimersByTimeAsync(5_000);
    t.tap();
    t.crash();
    t.device.pid = undefined;
    await vi.advanceTimersByTimeAsync(8_000);
    expect(t.crashes()).toMatchObject([{ at: NOW + 5_000 }, { at: NOW + 15_000 }]);
  });

  it('is told soon where its app was only started again just before', async () => {
    const t = on();
    t.device.pid = '10';
    t.device.appPid = t.device.fakePid;
    t.tap();
    await vi.advanceTimersByTimeAsync(5_000);
    // started again with no crash: a report is looked for, seldomer and seldomer
    t.device.pid = '11';
    t.tap();
    await vi.advanceTimersByTimeAsync(20_000);
    t.tap();
    t.crash();
    t.device.pid = undefined;
    await vi.advanceTimersByTimeAsync(6_000);
    expect(t.crashes()).toMatchObject([{ at: NOW + 25_000 }]);
  });

  it('is none of an app a person left, which runs on, nor of one they closed', async () => {
    const t = on();
    t.timeline.saw('dev.shop');
    await vi.advanceTimersByTimeAsync(0);
    t.at.front = 'dev.other';
    t.timeline.saw('dev.other');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(t.asked).toEqual([]);
    // closed: no report comes of it, and the looks for one end
    t.device.running = false;
    t.timeline.saw('dev.other');
    await vi.advanceTimersByTimeAsync(300_000);
    expect(t.crashes()).toEqual([]);
    expect(t.asked.length).toBeLessThan(10);
  });

  it('is told of a device kept out of sight where an agent’s call ended the app, and a touch asks nothing there', async () => {
    const t = on({ shown: false });
    t.tap();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(t.asked).toEqual([]);
    vi.setSystemTime(NOW);
    t.crash();
    t.timeline.heard(died);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(t.crashes()).toEqual([SHOP_CRASHED]);
  });

  it('is not looked for once the window closed, nor of an app the server may not touch', async () => {
    const closed = on();
    closed.crash();
    closed.timeline.heard(died);
    closed.timeline.end();
    const barred = on({ policy: { ...DEFAULT_POLICY, apps: ['dev.other'] } });
    barred.crash();
    barred.timeline.heard(died);
    await vi.advanceTimersByTimeAsync(90_000);
    expect([closed.crashes(), barred.crashes(), barred.asked]).toEqual([[], [], []]);
  });
});
