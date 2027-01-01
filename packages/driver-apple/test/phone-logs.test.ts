import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceError } from '@appdyno/protocol';
import type { Devicectl } from '../src/devicectl.js';
import { localTime, PHONE_LOGS_NOTE } from '../src/logs.js';
import { phoneLine, PhoneLogs } from '../src/phone-logs.js';
import type { PhoneLogLine, PhoneProcess, PhoneStreamModule } from '../src/phone-stream-port.js';

const APP = 'dev.app';
const URL = 'file:///private/var/containers/Bundle/Application/A/App.app/';
const T0 = new Date(2026, 10, 18, 10, 42, 7).getTime();
const clock = (ms: number) => localTime(ms).slice(11);

/** A phone with its relay: its processes, and each follow it was asked for, which a test feeds lines to. */
function phone(
  options: { pids?: number[]; developer?: boolean; refuse?: string; hangs?: boolean } = {},
) {
  let pids = options.pids ?? [];
  const order: string[] = [];
  const follows: {
    pid: number;
    all: boolean;
    line: (l: Partial<PhoneLogLine>) => void;
    end: (why: string) => void;
    stop: ReturnType<typeof vi.fn>;
  }[] = [];
  let now = T0;
  let held: Promise<void> | undefined;
  let begin: () => void = () => undefined;
  const stream = {
    processes: (): Promise<PhoneProcess[]> =>
      Promise.resolve([
        { processIdentifier: 1, executable: 'file:///usr/libexec/other' },
        ...pids.map((p) => ({ processIdentifier: p, executable: `${URL}App` })),
      ]),
    log: (
      _udid: string,
      pid: number,
      onLine: (l: PhoneLogLine) => void,
      onEnd: (why: string) => void,
      all = false,
    ) => {
      if (options.refuse) return Promise.reject(new Error(options.refuse));
      order.push(`follow ${pid}`);
      if (options.hangs) return new Promise<() => void>(() => undefined);
      const stop = vi.fn();
      follows.push({
        pid,
        all,
        line: (l) =>
          onLine({
            pid,
            at: now,
            level: 'default',
            process: 'App',
            sender: 'App',
            message: '',
            ...l,
          }),
        end: onEnd,
        stop,
      });
      return held ? held.then(() => stop) : Promise.resolve(stop);
    },
  } as unknown as PhoneStreamModule;
  const ctl = {
    udid: 'U',
    ending: undefined as Devicectl['ending'],
    app: vi.fn(() => Promise.resolve({ url: URL, builtByDeveloper: options.developer ?? true })),
    launch: vi.fn((_b: string, _url?: string, _env?: unknown, stopped = false) => {
      order.push(stopped ? 'launch stopped' : 'launch');
      if (!pids.length) pids = [100];
      return Promise.resolve({
        result: { process: { processIdentifier: pids.at(-1), executable: `${URL}App` } },
      });
    }),
    resume: vi.fn((pid: number) => {
      order.push(`resume ${pid}`);
      return Promise.resolve();
    }),
  };
  const logs = new PhoneLogs(
    ctl as unknown as Devicectl,
    () => Promise.resolve(stream),
    () => now,
  );
  return {
    logs,
    ctl,
    order,
    follows,
    last: () => follows.at(-1) ?? expect.unreachable('no follow'),
    setPids: (p: number[]) => (pids = p),
    /** Follows that begin only when told to. */
    slow: () => ({
      hold: () => void (held = new Promise((r) => (begin = r))),
      begin: () => {
        begin();
        held = undefined;
      },
    }),
    at: (ms: number) => (now = T0 + ms),
  };
}

const read = (logs: PhoneLogs, more: Partial<Parameters<PhoneLogs['read']>[0]> = {}) =>
  logs.read({ app: APP, level: 'info', maxLines: 200, ...more });

describe("an iPhone's app log, followed from its launch", () => {
  it('starts an app it built that is not running stopped, and lets it run once its log is followed', async () => {
    const p = phone();
    await p.logs.launch(APP);
    expect(p.order).toEqual(['launch stopped', 'follow 100', 'resume 100']);
    p.last().line({ message: 'device token: ab' });
    expect(p.logs.kept(APP)).toEqual([expect.stringContaining('(App) device token: ab')]);
  });

  it('brings a running app forward as it is, and follows it from then', async () => {
    const p = phone({ pids: [7] });
    await p.logs.launch(APP);
    expect(p.order).toEqual(['launch', 'follow 7']);
    // the same process is followed once
    await p.logs.launch(APP);
    expect(p.order).toEqual(['launch', 'follow 7', 'launch']);
  });

  it("starts another's build as before, which may not be started stopped", async () => {
    const p = phone({ developer: false });
    await p.logs.launch(APP);
    expect(p.order).toEqual(['launch', 'follow 100']);
  });

  it('launches as before where the log cannot be followed, and the read says what devicectl cannot', async () => {
    const ctl = { udid: 'U', launch: vi.fn(() => Promise.resolve({})) };
    const logs = new PhoneLogs(ctl as unknown as Devicectl, () => Promise.resolve(undefined));
    await logs.launch(APP);
    expect(ctl.launch).toHaveBeenCalledWith(APP);
    expect(await read(logs)).toEqual({ lines: [], source: 'devicectl', note: PHONE_LOGS_NOTE });
  });

  it('runs a stopped app however its follow goes', async () => {
    const p = phone({ refuse: 'the phone lists no log relay' });
    await p.logs.launch(APP);
    expect(p.order).toEqual(['launch stopped', 'resume 100']);
  });
});

describe("reading an iPhone's app log", () => {
  it("marks the lines of the system's libraries, but in an app of the system's own", async () => {
    const p = phone({ pids: [7] });
    await p.logs.launch(APP);
    p.last().line({ level: 'error', message: 'closed', subsystem: 'com.apple.network' });
    p.last().line({ level: 'error', message: 'no total', subsystem: 'dev.app' });
    p.last().line({ level: 'error', message: 'printed' });
    p.last().line({ level: 'fault', message: 'no such font', sender: 'libGSFont.dylib' });
    expect((await read(p.logs)).system).toEqual([true, false, false, true]);
  });

  it('runs a stopped app though its follow never comes back, as with a phone gone off its cable', async () => {
    vi.useFakeTimers();
    try {
      const { logs, order } = phone({ hangs: true });
      const up = logs.launch(APP);
      await vi.advanceTimersByTimeAsync(10_000);
      await up;
      expect(order).toEqual(['launch stopped', 'follow 100', 'resume 100']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('has no start wait again for a log service that kept one waiting, for a minute', async () => {
    vi.useFakeTimers();
    try {
      const { logs, order, at } = phone({ hangs: true });
      const first = logs.launch(APP);
      await vi.advanceTimersByTimeAsync(0);
      at(10_000);
      await vi.advanceTimersByTimeAsync(10_000);
      await first;
      order.length = 0;
      at(69_000);
      await logs.launch(APP);
      expect(order).toEqual(['launch']);
      order.length = 0;
      at(71_000);
      const later = logs.launch(APP);
      await vi.advanceTimersByTimeAsync(10_000);
      await later;
      expect(order).toEqual(['launch', 'follow 100']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('asks again at the next start where the log service refused at once', async () => {
    const p = phone({ refuse: 'the phone closed the connection' });
    await p.logs.launch(APP);
    p.setPids([]);
    await p.logs.launch(APP);
    expect(p.order).toEqual(['launch stopped', 'resume 100', 'launch stopped', 'resume 100']);
  });

  it('waits a second at a first read, and says from when the log is kept', async () => {
    const p = phone({ pids: [7] });
    const began = Date.now();
    const r = await read(p.logs);
    expect(Date.now() - began).toBeGreaterThanOrEqual(950);
    expect(r).toEqual({
      lines: [],
      source: 'os_trace_relay pid 7',
      note: `the log is kept from ${clock(T0)}: earlier lines were not seen`,
      fine: false,
    });
  });

  it("gives the app's own lines below debug, Apple's errors, never XCTest's, in order, in a simulator's shape", async () => {
    const p = phone();
    await p.logs.launch(APP);
    const f = p.last();
    f.line({ message: 'mine', subsystem: 'dev.app', category: 'net' });
    f.line({ message: 'chatter', level: 'debug', subsystem: 'com.apple.CFNetwork' });
    f.line({ message: 'apple says', subsystem: 'com.apple.UIKit' });
    f.line({ message: 'apple failed', level: 'fault', subsystem: 'com.apple.UIKit' });
    f.line({ message: 'runner', subsystem: 'com.apple.dt.xctest' });
    f.line({ message: 'noted', level: 'info', sender: 'Foundation' });
    expect((await read(p.logs)).lines).toEqual([
      `${localTime(T0)}.000 Df [dev.app:net] mine`,
      `${localTime(T0)}.000 F [com.apple.UIKit] apple failed`,
      `${localTime(T0)}.000 I (Foundation) noted`,
    ]);
    expect((await read(p.logs, { level: 'warn' })).lines).toHaveLength(2);
    expect((await read(p.logs, { level: 'error' })).lines).toEqual([
      expect.stringContaining('apple failed'),
    ]);
    // its follow at debug begins there, which a line of its own says
    const all = (await read(p.logs, { level: 'debug' })).lines;
    expect(all.filter((l) => !l.includes(' -- '))).toHaveLength(5);
  });

  describe('at debug, whose lines slow the app that writes them', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());
    const readAt = async (p: ReturnType<typeof phone>, level: 'info' | 'debug' | 'verbose') => {
      const answer = read(p.logs, { level });
      await vi.advanceTimersByTimeAsync(1_000);
      return answer;
    };

    it('follows info and debug lines only once they are asked for, and says so either way', async () => {
      const p = phone();
      await p.logs.launch(APP);
      expect(p.follows.map((f) => f.all)).toEqual([false]);
      p.last().line({ message: 'began' });
      const usual = await readAt(p, 'info');
      expect(p.follows).toHaveLength(1);
      expect(usual.fine).toBe(false);
      expect((await read(p.logs, { level: 'error' })).fine).toBeUndefined();
      const deep = await readAt(p, 'debug');
      expect(p.follows.map((f) => [f.pid, f.all])).toEqual([
        [100, false],
        [100, true],
      ]);
      expect(p.follows[0]?.stop).toHaveBeenCalledOnce();
      expect(deep.fine).toBe(true);
      p.last().line({ level: 'debug', message: 'a detail' });
      const { lines } = await readAt(p, 'verbose');
      expect(p.follows).toHaveLength(2);
      expect(lines.map((l) => l.slice(24))).toEqual([
        'Df (App) began',
        expect.stringContaining('followed again, with info and debug lines, from'),
        'Db (App) a detail',
      ]);
    });

    it('goes back by itself two minutes after the last such read, and no other read ends it before', async () => {
      const p = phone();
      await p.logs.launch(APP);
      await readAt(p, 'debug');
      await vi.advanceTimersByTimeAsync(100_000);
      await readAt(p, 'info');
      expect(p.follows.map((f) => f.all)).toEqual([false, true]);
      await readAt(p, 'debug');
      await vi.advanceTimersByTimeAsync(100_000);
      expect(p.follows).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(p.follows.map((f) => f.all)).toEqual([false, true, false]);
      expect(p.follows[1]?.stop).toHaveBeenCalledOnce();
      p.last().line({ message: 'on' });
      expect((await readAt(p, 'info')).lines.at(-2)).toContain('without info and debug lines');
    });

    it('goes back at once where a flow asks for it, and no more by itself', async () => {
      const p = phone();
      await p.logs.launch(APP);
      await p.logs.usual();
      expect(p.follows).toHaveLength(1);
      await readAt(p, 'debug');
      await p.logs.usual();
      expect(p.follows.map((f) => f.all)).toEqual([false, true, false]);
      expect(p.follows[1]?.stop).toHaveBeenCalledOnce();
      expect((await readAt(p, 'info')).fine).toBe(false);
      await vi.advanceTimersByTimeAsync(150_000);
      expect(p.follows).toHaveLength(3);
    });

    it('lets go of a follow that begins after another took its place, or after all were let go', async () => {
      const p = phone();
      const { hold, begin } = p.slow();
      hold();
      const launch = p.logs.launch(APP);
      await vi.advanceTimersByTimeAsync(0);
      const deep = read(p.logs, { level: 'debug' });
      await vi.advanceTimersByTimeAsync(0);
      begin();
      await vi.advanceTimersByTimeAsync(1_000);
      await Promise.all([launch, deep]);
      expect(p.follows.map((f) => [f.all, f.stop.mock.calls.length])).toEqual([
        [false, 1],
        [true, 0],
      ]);
      hold();
      p.setPids([200]);
      const again = p.logs.launch(APP);
      await vi.advanceTimersByTimeAsync(0);
      p.logs.close();
      begin();
      await again;
      expect(p.last().stop).toHaveBeenCalledOnce();
    });

    it('starts an app that is asked for its debug lines with them, and leaves nothing to come once let go', async () => {
      const p = phone();
      await p.logs.launch(APP);
      await readAt(p, 'debug');
      p.setPids([200]);
      await p.logs.launch(APP);
      expect(p.follows.map((f) => f.all)).toEqual([false, true, true]);
      p.logs.close();
      await vi.advanceTimersByTimeAsync(200_000);
      expect(p.follows).toHaveLength(3);
    });
  });

  it('gives what came since, the newest as many as asked, and marks for a timed read', async () => {
    const p = phone();
    await p.logs.launch(APP);
    for (let i = 0; i < 5; i++) {
      p.at(i * 1000);
      p.last().line({ message: `line ${i}`, level: i === 4 ? 'error' : 'default' });
    }
    const since = await read(p.logs, { since: T0 + 3000, timed: true });
    expect(since.lines).toEqual(['Df (App) line 3', 'E (App) line 4']);
    expect(since.marks).toEqual([{ at: T0 + 3000 }, { at: T0 + 4000, level: 'error' }]);
    // nothing before the ring's start was asked for: it is not said
    expect(since.note).toBeUndefined();
    const newest = await read(p.logs, { maxLines: 2 });
    expect(newest.lines.map((l) => l.slice(-6))).toEqual(['line 3', 'line 4']);
    expect(newest.note).toBeUndefined();
    expect((await read(p.logs, { since: T0 - 60_000 })).note).toContain('kept from');
  });

  it('keeps 20,000 lines at most, letting the oldest tenth go, and says from when it has them', async () => {
    const p = phone();
    await p.logs.launch(APP);
    for (let i = 0; i <= 20_000; i++) {
      p.at(i);
      p.last().line({ message: `n${i}` });
    }
    const kept = p.logs.kept(APP);
    expect(kept).toHaveLength(18_000);
    expect(kept[0]).toMatch(/ n2001$/);
    const r = await read(p.logs, { since: T0 });
    expect(r.note).toBe(`the log is kept from ${clock(T0 + 2001)}: earlier lines were not seen`);
  });

  it('keeps 8 MB at most', async () => {
    const p = phone();
    await p.logs.launch(APP);
    const long = 'x'.repeat(100_000);
    for (let i = 0; i < 90; i++) p.last().line({ message: `${i} ${long}` });
    const kept = p.logs.kept(APP);
    expect(kept.reduce((n, l) => n + l.length, 0)).toBeLessThanOrEqual(8 * 1024 * 1024);
    expect(kept[0]).not.toContain(' 0 x');
    expect(kept.at(-1)).toContain('89 x');
  });

  it('follows again a stream the phone ended, and says what span was not seen', async () => {
    const p = phone({ pids: [7] });
    await p.logs.launch(APP);
    p.last().line({ message: 'before' });
    p.at(5_000);
    p.last().end('the tunnel ended');
    p.at(9_000);
    const first = p.follows[0];
    const r = await read(p.logs);
    expect(p.follows).toHaveLength(2);
    expect(first?.pid).toBe(7);
    p.at(9_500);
    p.last().line({ message: 'after' });
    expect((await read(p.logs)).lines.map((l) => l.slice(24))).toEqual([
      'Df (App) before',
      `-- the log was not followed from ${clock(T0 + 5000)} (the tunnel ended) to ${clock(T0 + 9000)}: lines between were not seen`,
      'Df (App) after',
    ]);
    expect(r.source).toBe('os_trace_relay pid 7');
  });

  it('follows the new process of an app started again by another road, and the lines of the one gone stay', async () => {
    const p = phone({ pids: [7] });
    await p.logs.launch(APP);
    p.last().line({ message: 'old' });
    p.setPids([8]);
    p.at(2_000);
    await read(p.logs);
    expect(p.follows[0]?.stop).toHaveBeenCalled();
    // what the gone one's follow still hands on, in a closing port's linger, is not kept
    p.follows[0]?.line({ message: 'late' });
    p.last().line({ message: 'new' });
    const r = await read(p.logs);
    expect(r.lines.map((l) => l.slice(24))).toEqual([
      'Df (App) old',
      `-- process 7 is gone, and process 8 is followed from ${clock(T0 + 2000)}: lines between were not seen`,
      'Df (App) new',
    ]);
    expect(r.source).toBe('os_trace_relay pid 8');
    expect((await read(p.logs, { pid: '7' })).lines).toHaveLength(2);
  });

  it('lets go of an app before it is ended, and follows its next process', async () => {
    const p = phone({ pids: [7] });
    await p.logs.launch(APP);
    p.last().line({ message: 'old' });
    p.ctl.ending?.('dev.other');
    expect(p.last().stop).not.toHaveBeenCalled();
    p.at(1_000);
    p.ctl.ending?.(APP);
    expect(p.last().stop).toHaveBeenCalledTimes(1);
    p.setPids([8]);
    p.at(2_000);
    await read(p.logs);
    expect(p.follows.map((f) => f.pid)).toEqual([7, 8]);
    p.last().line({ message: 'new' });
    expect((await read(p.logs)).lines.map((l) => l.slice(24))).toEqual([
      'Df (App) old',
      `-- process 7 is gone, and process 8 is followed from ${clock(T0 + 2000)}: lines between were not seen`,
      'Df (App) new',
    ]);
  });

  it('follows an app again that was to be ended and still runs, and says what span was not seen', async () => {
    const p = phone({ pids: [7] });
    await p.logs.launch(APP);
    p.at(1_000);
    p.ctl.ending?.(APP);
    expect(p.last().stop).toHaveBeenCalledTimes(1);
    p.at(2_000);
    await read(p.logs);
    p.last().line({ message: 'on' });
    expect((await read(p.logs)).lines.map((l) => l.slice(24))).toEqual([
      `-- the log was not followed from ${clock(T0 + 1000)} (the app was to be ended) to ${clock(T0 + 2000)}: lines between were not seen`,
      'Df (App) on',
    ]);
  });

  it('lets go of a follow that begins after its app was to be ended', async () => {
    const p = phone({ pids: [7] });
    const slow = p.slow();
    slow.hold();
    const launched = p.logs.launch(APP);
    await vi.waitFor(() => {
      expect(p.follows).toHaveLength(1);
    });
    p.ctl.ending?.(APP);
    slow.begin();
    await launched;
    expect(p.last().stop).toHaveBeenCalledTimes(1);
  });

  it('says an app is not running, with or without the lines of its process that ended', async () => {
    const p = phone();
    expect(await read(p.logs)).toEqual({
      lines: [],
      source: 'os_trace_relay',
      note: `${APP} is not running, so it has no log to read by process; its crash and exit reports say why it ended`,
    });
    await p.logs.launch(APP);
    p.last().line({ message: 'last words', level: 'fault' });
    p.setPids([]);
    const r = await read(p.logs);
    expect(r.lines).toHaveLength(1);
    expect(r.note).toBe(
      `${APP} is not running: these are the lines of its process that ended; its crash and exit reports say why it ended`,
    );
  });

  it('says what devicectl cannot, and what the relay answered, where it cannot be followed and nothing is kept', async () => {
    const p = phone({ pids: [7], refuse: 'the phone lists no log relay' });
    const r = await read(p.logs);
    expect(r).toEqual({
      lines: [],
      source: 'devicectl',
      note: `${PHONE_LOGS_NOTE} Its log relay was tried, and could not be followed: the phone lists no log relay.`,
    });
  });

  it('refuses an app that is not installed, as a launch would, and says the note where devicectl fails', async () => {
    const p = phone();
    p.ctl.app.mockResolvedValueOnce(undefined as never);
    await expect(read(p.logs)).rejects.toThrow(DeviceError);
    p.ctl.app.mockRejectedValueOnce(new DeviceError('DEVICE_GONE', 'devicectl lost the phone'));
    expect((await read(p.logs)).note).toBe(
      `${PHONE_LOGS_NOTE} Its log relay was tried, and could not be followed: devicectl lost the phone.`,
    );
  });

  it('lets go of every follow, and of what it kept, when the session ends', async () => {
    const p = phone({ pids: [7] });
    await p.logs.launch(APP);
    p.last().line({ message: 'kept' });
    p.logs.close();
    expect(p.last().stop).toHaveBeenCalled();
    expect(p.logs.kept(APP)).toEqual([]);
  });
});

describe("an iPhone's log line", () => {
  it("is in a simulator's compact shape: the time, the level, the subsystem or the sender, the words", () => {
    const at = T0 + 59.5;
    const line = { pid: 1, at, process: 'App', sender: 'UIKitCore', message: 'm' };
    expect(phoneLine({ ...line, level: 'debug', subsystem: 's', category: 'c' })).toBe(
      `${localTime(T0)}.059 Db [s:c] m`,
    );
    expect(phoneLine({ ...line, level: 'error', subsystem: 's' })).toBe(
      `${localTime(T0)}.059 E [s] m`,
    );
    expect(phoneLine({ ...line, level: 'info' })).toBe(`${localTime(T0)}.059 I (UIKitCore) m`);
  });
});
