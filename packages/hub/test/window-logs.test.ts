import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LogsQuery } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext, type Policy } from '@appdyno/ops';
import {
  FINE_LINES,
  NO_PHONE_LOG,
  OPEN_AN_APP,
  shapedLine,
  windowLogs,
} from '../src/window-logs.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-logs-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  rmSync(state, { recursive: true, force: true });
});

/** A device with the app of a person's own in front, and what a window was told of it. */
function on(policy: Policy = DEFAULT_POLICY) {
  const device = new FakeDevice();
  device.apps = {
    listApps: () => Promise.resolve([{ id: 'dev.app', name: 'Dev App' }]),
  } as unknown as FakeDevice['apps'];
  const told: Record<string, unknown>[] = [];
  const session = () => ({ tell: (m: Record<string, unknown>) => void told.push(m) });
  const ctx = new ServerContext(policy, []);
  return { device, told, session, ctx, of: (op: string) => told.filter((m) => m.op === op) };
}

describe("a window's Logs pane", () => {
  beforeEach(() => void vi.useFakeTimers());

  /** A log that grows by a line each read, each line a millisecond after the one before, as a device keeps time. */
  const growing = (t: ReturnType<typeof on>) => {
    const asked: LogsQuery[] = [];
    let lines = 0;
    t.device.logs = (q: LogsQuery) => {
      asked.push(q);
      lines++;
      const all = Array.from({ length: lines }, (_, i) => ({ at: 1_000 + i, text: `line ${i}` }));
      const since = q.since;
      const kept = since === undefined ? all : all.filter((l) => l.at >= since);
      return Promise.resolve({
        lines: kept.map((l) => (l.at === 1_000 ? 'token=abc123 first' : l.text)),
        marks: kept.map((l) => ({ at: l.at, ...(l.at === 1_001 && { level: 'error' as const }) })),
        source: 'fake log',
      });
    };
    return asked;
  };

  it('reads the log of the app in front only while it shows, each line once, redacted', async () => {
    const t = on();
    const asked = growing(t);
    const logs = windowLogs(t.ctx, t.device, t.session);
    expect(logs.onWindow({ op: 'paneWatch', pane: 'logs', on: true })).toBe(true);
    await vi.advanceTimersByTimeAsync(5_000);
    const shown = t.of('logs').flatMap((m) => (m.lines as { text: string }[] | undefined) ?? []);
    expect(shown.map((l) => l.text)).toEqual(['token=••• first', 'line 1', 'line 2']);
    expect(t.of('logs')[0]).toMatchObject({ reset: true, app: 'Dev App' });
    expect(t.of('logs').find((m) => JSON.stringify(m).includes('line 1'))).toEqual({
      op: 'logs',
      lines: [{ text: 'line 1', level: 'error', at: 1_001 }],
    });
    expect(asked[0]).toMatchObject({ app: 'dev.app', level: 'info', timed: true });
    expect(asked[0]?.since).toBeUndefined();
    expect(asked[1]?.since).toBe(1_000);
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: false });
    await vi.advanceTimersByTimeAsync(2_500);
    const reads = asked.length;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(asked.length).toBe(reads);
    // nothing of the device's log is cleared, by any command
    expect(t.device.calls.filter((c) => /clear|logcat/.test(c.name))).toEqual([]);
  });

  it("gives each line and crash its time by this Mac's clock, and reads on by the device's", async () => {
    const t = on();
    const asked = growing(t);
    // an emulator's is half a second behind
    Object.assign(t.device, { passive: { wallClock: () => Promise.resolve(Date.now() - 500) } });
    const stamp = '2027-01-01T20:57:59.500Z';
    t.device.crashes = () =>
      Promise.resolve({ reports: [{ at: stamp, reason: 'Fatal error' }], source: 'fake' });
    const logs = windowLogs(t.ctx, t.device, t.session);
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: true });
    await vi.advanceTimersByTimeAsync(5_000);
    const lines = t.of('logs').flatMap((m) => (m.lines as { at: number }[] | undefined) ?? []);
    expect(lines.map((l) => l.at)).toEqual([1_500, 1_501, 1_502]);
    expect(asked[1]?.since).toBe(1_000);
    expect(t.of('crashes')[0]?.reports).toEqual([
      { at: stamp, time: Date.parse(stamp) + 500, reason: 'Fatal error' },
    ]);
  });

  it('reads on for the lanes of the timeline once the pane is gone, and for its line alone never', async () => {
    const t = on();
    const asked = growing(t);
    const logs = windowLogs(t.ctx, t.device, t.session);
    const timeline = (on: boolean, level: string) =>
      logs.onWindow({ op: 'paneWatch', pane: 'timeline', on, level });
    // the timeline is another's too: none of these is taken from it
    expect(timeline(true, 'line')).toBe(false);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(asked).toEqual([]);
    timeline(true, 'lanes');
    await vi.advanceTimersByTimeAsync(3_000);
    expect(asked.length).toBe(2);
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: true, level: 'warn' });
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: false });
    await vi.advanceTimersByTimeAsync(4_000);
    expect(asked.length).toBeGreaterThan(3);
    timeline(true, 'line');
    await vi.advanceTimersByTimeAsync(2_500);
    const reads = asked.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(asked.length).toBe(reads);
  });

  it('keeps up with a busy app: every line between two reads shows, though there are hundreds', async () => {
    const t = on();
    let read = 0;
    t.device.logs = (q: LogsQuery) => {
      read++;
      // 700 lines came in the two seconds since the first read, as a busy app logs
      const from = q.since === undefined ? 0 : 1;
      const count = q.since === undefined ? 1 : read === 2 ? 700 : 0;
      const at = Array.from({ length: count }, (_, i) => 1_000 + from + i);
      return Promise.resolve({
        lines: at.map((a) => `line ${String(a)}`),
        marks: at.map((a) => ({ at: a })),
        source: 'fake log',
      });
    };
    const logs = windowLogs(t.ctx, t.device, t.session);
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: true });
    await vi.advanceTimersByTimeAsync(4_500);
    const shown = t.of('logs').flatMap((m) => (m.lines as { text: string }[] | undefined) ?? []);
    expect(shown).toHaveLength(701);
    expect(shown.at(-1)).toEqual({ text: 'line 1700', at: 1_700 });
    logs.end();
  });

  it("gives each line its rank, the app's words left as a person reads them", () => {
    expect(shapedLine('17382 18017 I appdyno.fixture: Explicit concurrent GC freed 368KB')).toEqual(
      {
        text: 'appdyno.fixture: Explicit concurrent GC freed 368KB',
        level: 'info',
      },
    );
    // logcat fills a short tag up to eight characters
    expect(shapedLine(' 6178  6178 W Cart    : the price is missing : 2')).toEqual({
      text: 'Cart: the price is missing : 2',
      level: 'warn',
    });
    expect(shapedLine(' 6178  6178 W Choreographer: Skipped 31 frames!')).toEqual({
      text: 'Choreographer: Skipped 31 frames!',
      level: 'warn',
    });
    expect(
      shapedLine('Df Fixture[12738:2a8a813] [dev.appdyno.fixture:link] appdyno-fixture started'),
    ).toEqual({ text: '[dev.appdyno.fixture:link] appdyno-fixture started', level: 'info' });
    expect(shapedLine('E Fixture[12738:2a8a813] it broke\n  at line 2')).toEqual({
      text: 'it broke\n  at line 2',
      level: 'error',
    });
    expect(shapedLine('Db Fixture[1:a] (UIKitCore) a detail')).toMatchObject({ level: 'debug' });
    // a phone's line, of another shape, stays whole
    expect(shapedLine('Fixture(UIKitCore)[12:34] <Notice>: hello')).toEqual({
      text: 'Fixture(UIKitCore)[12:34] <Notice>: hello',
    });
  });

  it('is not read while no one can see the window, and at once as it comes back into sight', async () => {
    const t = on();
    const asked = growing(t);
    const logs = windowLogs(t.ctx, t.device, t.session);
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: true });
    await vi.advanceTimersByTimeAsync(100);
    // covered or minimised, with the pane as it was: false, as each pane's own is told of it
    expect(logs.onWindow({ op: 'sight', on: false })).toBe(false);
    await vi.advanceTimersByTimeAsync(3_000);
    const reads = asked.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked.length).toBe(reads);
    logs.onWindow({ op: 'sight', on: true });
    await vi.advanceTimersByTimeAsync(100);
    expect(asked.length).toBe(reads + 1);
    // the lines that came meanwhile, and none twice
    expect(t.of('logs').filter((m) => m.reset)).toHaveLength(1);
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: false });
    logs.onWindow({ op: 'sight', on: false });
    logs.onWindow({ op: 'sight', on: true });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(asked.length).toBe(reads + 1);
  });

  it('takes up where a pause stopped, and starts over at another level', async () => {
    const t = on();
    const asked = growing(t);
    const logs = windowLogs(t.ctx, t.device, t.session);
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: true });
    await vi.advanceTimersByTimeAsync(100);
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: false });
    await vi.advanceTimersByTimeAsync(3_000);
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: true });
    await vi.advanceTimersByTimeAsync(100);
    expect(asked.at(-1)?.since).toBe(1_000);
    expect(t.of('logs').filter((m) => m.reset)).toHaveLength(1);
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: true, level: 'error' });
    await vi.advanceTimersByTimeAsync(2_500);
    expect(t.of('logs').filter((m) => m.reset)).toHaveLength(2);
    expect(asked.at(-1)).toMatchObject({ level: 'error' });
    expect(asked.at(-1)?.since).toBeUndefined();
    logs.end();
  });

  it('says why it reads nothing: no app of a person in front, one the server may not read, a device with no log', async () => {
    const away = on();
    away.device.apps = { listApps: () => Promise.resolve([]) } as unknown as FakeDevice['apps'];
    const one = windowLogs(away.ctx, away.device, away.session);
    one.onWindow({ op: 'paneWatch', pane: 'logs', on: true });
    await vi.advanceTimersByTimeAsync(100);
    // what works on a log is hidden: no log comes until an app of the person's is in front
    expect(away.of('logs')[0]).toMatchObject({ reset: true, note: OPEN_AN_APP, none: true });
    expect(away.device.logAsked).toBeUndefined();
    one.end();

    const barred = on({ ...DEFAULT_POLICY, apps: ['dev.other'] });
    const two = windowLogs(barred.ctx, barred.device, barred.session);
    two.onWindow({ op: 'paneWatch', pane: 'logs', on: true });
    await vi.advanceTimersByTimeAsync(100);
    expect(barred.of('logs')[0]).toMatchObject({
      note: 'dev.app is not an allowed app (dev.other)',
      none: true,
    });
    expect(barred.device.logAsked).toBeUndefined();
    two.end();

    const phone = on();
    phone.device.logNote = "devicectl cannot read a running app's log on an iPhone.";
    const three = windowLogs(phone.ctx, phone.device, phone.session);
    three.onWindow({ op: 'paneWatch', pane: 'logs', on: true });
    await vi.advanceTimersByTimeAsync(5_000);
    // what the driver tells an agent, with its commands, is said to a person in a person's words, once
    expect(phone.of('logs').filter((m) => m.note === NO_PHONE_LOG)).toHaveLength(1);
    expect(phone.of('logs').some((m) => m.note === phone.device.logNote)).toBe(false);
    // and with it the pane hides the level, search, Pause, Copy, Clear and the empty log, which no log fills here
    expect(phone.of('logs').find((m) => m.note === NO_PHONE_LOG)).toMatchObject({ none: true });
    three.end();
  });

  it("shows an iPhone's log, and what works on it, once a read gives one after its relay could not be followed", async () => {
    const phone = on();
    phone.device.logNote = "devicectl cannot read a running app's log on an iPhone.";
    const logs = windowLogs(phone.ctx, phone.device, phone.session);
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: true });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(phone.of('logs').find((m) => m.note === NO_PHONE_LOG)).toMatchObject({ none: true });
    const before = phone.of('logs').length;
    phone.device.logNote = 'the log is kept from 10:42:07: earlier lines were not seen';
    phone.device.logLines = ['2026-11-18 10:42:07.120 Df [dev.app:link] it works'];
    await vi.advanceTimersByTimeAsync(5_000);
    const after = phone.of('logs').slice(before);
    expect(after[0]).toMatchObject({ note: phone.device.logNote });
    expect(after.some((m) => m.none)).toBe(false);
    const shown = after.flatMap((m) => (m.lines as { text: string }[] | undefined) ?? []);
    expect(shown.map((l) => l.text)).toContain(phone.device.logLines[0]);
    // a log that came is no longer one that never comes: another level starts over with its own note
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: true, level: 'debug' });
    expect(phone.of('logs').at(-1)).toMatchObject({ reset: true, note: '' });
    logs.end();
  });

  it("says an iPhone's info and debug lines slow the app beside its log, once, and no more where none are read", async () => {
    const phone = on();
    phone.device.logFine = false;
    const logs = windowLogs(phone.ctx, phone.device, phone.session);
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: true });
    await vi.advanceTimersByTimeAsync(5_000);
    const asides = () => phone.of('logs').flatMap((m) => ('aside' in m ? [m.aside] : []));
    expect(asides()).toEqual([FINE_LINES.off]);
    // nothing is wrong with the log: its note stays empty
    expect(phone.of('logs').every((m) => !m.note)).toBe(true);
    phone.device.logFine = true;
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: true, level: 'debug' });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(asides().slice(1)).toEqual([FINE_LINES.on]);
    phone.device.logFine = undefined;
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: true, level: 'error' });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(asides().slice(2)).toEqual(['']);
    logs.end();
  });

  it('keeps a device that gives no log so as another app comes to the front, where its controls came back for a read', async () => {
    const phone = on();
    phone.device.apps = {
      listApps: () =>
        Promise.resolve([
          { id: 'dev.app', name: 'Dev App' },
          { id: 'dev.other', name: 'Other' },
        ]),
    } as unknown as FakeDevice['apps'];
    let front = 'dev.app';
    phone.device.foreground = () => Promise.resolve(front);
    phone.device.logNote = "devicectl cannot read a running app's log on an iPhone.";
    const logs = windowLogs(phone.ctx, phone.device, phone.session);
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: true });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(phone.of('logs').find((m) => m.note === NO_PHONE_LOG)).toMatchObject({ none: true });
    const before = phone.of('logs').length;
    front = 'dev.other';
    await vi.advanceTimersByTimeAsync(12_000);
    const after = phone.of('logs').slice(before);
    // the new app starts the view over, and says nothing that would show what works on a log again
    expect(after.find((m) => m.reset)).toMatchObject({ app: 'Other' });
    expect(after.filter((m) => 'note' in m)).toEqual([]);
    logs.end();
  });

  it("says which lines the system's libraries wrote", async () => {
    const t = on();
    t.device.logs = () =>
      Promise.resolve({
        lines: ['[com.apple.coreanimation:API] cannot add', 'no total'],
        marks: [
          { at: 1, level: 'error' },
          { at: 2, level: 'error' },
        ],
        system: [true, false],
        source: 'fake log',
      });
    const logs = windowLogs(t.ctx, t.device, t.session);
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: true });
    await vi.advanceTimersByTimeAsync(100);
    expect(t.of('logs').flatMap((m) => (m.lines as unknown[] | undefined) ?? [])).toEqual([
      { text: '[com.apple.coreanimation:API] cannot add', level: 'error', at: 1, system: true },
      { text: 'no total', level: 'error', at: 2 },
    ]);
    logs.end();
  });

  it('reads what an app wrote as it went for the open lanes, and says what is in front at each look', async () => {
    const t = on();
    let front = 'dev.app';
    const lines = [{ at: 1_000, text: 'started' }];
    t.device.foreground = () => Promise.resolve(front);
    t.device.logs = (q: LogsQuery) => {
      const kept = lines.filter((l) => l.at >= (q.since ?? 0));
      return Promise.resolve({
        lines: kept.map((l) => l.text),
        marks: kept.map(({ at }) => ({ at })),
        source: 'fake log',
      });
    };
    const saw: string[] = [];
    const logs = windowLogs(t.ctx, t.device, t.session, (id) => void saw.push(id));
    logs.onWindow({ op: 'paneWatch', pane: 'timeline', on: true, level: 'lanes' });
    await vi.advanceTimersByTimeAsync(4_500);
    // written between the last read and the look that finds it gone
    lines.push({ at: 5_000, text: 'Fatal error: Index out of range' });
    front = 'home.screen';
    await vi.advanceTimersByTimeAsync(2_000);
    const read = t.of('logs').flatMap((m) => (m.lines as { text: string }[] | undefined) ?? []);
    expect(read.map((l) => l.text)).toEqual(['started', 'Fatal error: Index out of range']);
    expect(saw).toEqual(['dev.app', '']);
    logs.end();
  });

  it("lists the app's crash reports as crashes gives them, with what may hold a secret hidden", async () => {
    const t = on();
    t.device.crashReports = [
      {
        at: '2026-11-09 12:00',
        reason: 'SIGABRT',
        detail: 'password=hunter2 at main',
        file: '/x.ips',
      },
    ];
    const logs = windowLogs(t.ctx, t.device, t.session);
    logs.onWindow({ op: 'paneWatch', pane: 'logs', on: true });
    await vi.advanceTimersByTimeAsync(100);
    expect(t.of('crashes')).toEqual([
      {
        op: 'crashes',
        app: 'Dev App',
        reports: [
          {
            at: '2026-11-09 12:00',
            time: new Date('2026-11-09T12:00').getTime(),
            reason: 'SIGABRT',
            detail: 'password=••• at main',
            file: '/x.ips',
          },
        ],
      },
    ]);
    logs.end();
  });

  it('leaves what is not its own to the others', () => {
    const t = on();
    const logs = windowLogs(t.ctx, t.device, t.session);
    expect(logs.onWindow({ op: 'paneWatch', pane: 'network', on: true })).toBe(false);
    expect(logs.onWindow({ op: 'perfWatch', on: true })).toBe(false);
  });
});
