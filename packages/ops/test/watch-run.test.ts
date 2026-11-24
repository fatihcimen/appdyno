import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must, sleep, type PassiveSource } from '@appdyno/core';
import { checkedOps } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, ServerContext } from '../src/index.js';
import { startMeasure } from '../src/watch/run.js';
import { crashTime } from '../src/watch/passive.js';

const APP = 'dev.appdyno.fixture';
/** How far the fake device's clock runs ahead of this Mac's. */
const AHEAD = 500;

/** `2026-11-18 03:11:59.170`, as Android's reports say a time: its local time, read in this Mac's zone. */
const localStamp = (ms: number) => {
  const d = new Date(ms);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}`;
};

/**
 * A device whose passive source draws a burst, logs a span with an error in it, and crashes inside the span; one that
 * opens its agent, or is touched by anything but a reading of CPU and memory, fails the test.
 */
function watchedDevice(
  dir: string,
  ended = true,
  serial = 'emulator-5590',
  held = false,
  crashAt = 40,
) {
  const device = new FakeDevice(serial);
  let opened = false;
  // a device a session holds is opened by its use_device, and by nothing that measures it
  if (!held)
    device.open = () => {
      opened = true;
      return Promise.reject(new Error('a passive measure opened the device'));
    };
  let t0 = 0;
  const report = join(dir, 'report.txt');
  writeFileSync(report, 'the crash report');
  const passive: PassiveSource = {
    wallClock: () => Promise.resolve(Date.now() + AHEAD),
    about: () => Promise.resolve({ model: 'Fake Phone', osVersion: '15' }),
    frames: () => {
      t0 = Date.now() + AHEAD;
      return Promise.resolve({
        stop: () =>
          Promise.resolve({
            frames: Array.from({ length: 6 }, (_, i) => ({ at: t0 + 20 + i * 16, ms: 16 })),
            input: [],
          }),
      });
    },
    log: () =>
      Promise.resolve({
        stop: () => {
          device.crashReports = [
            // by the device's own clock, as an exit's report stamps it
            { at: localStamp(t0 + crashAt), reason: 'APP CRASH(EXCEPTION)', file: report },
          ];
          const lines = [
            'I Test: APPDYNO_MARK checkout.pay begin',
            'E Fixture: the card was refused, token=abc',
            'I Test: APPDYNO_MARK checkout.pay end',
          ];
          const marks = [
            { at: t0 + 10 },
            { at: t0 + 30, level: 'error' as const },
            { at: t0 + 60 },
          ];
          // a span with no end of its own keeps nothing
          const kept = ended ? 3 : 2;
          return Promise.resolve({
            lines: lines.slice(0, kept),
            marks: marks.slice(0, kept),
            source: 'fake log',
          });
        },
      }),
  };
  Object.assign(device, { passive });
  return { device, opened: () => opened };
}

function setUp(ended = true, crashAt = 40) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-measure-'));
  const { device, opened } = watchedDevice(dir, ended, undefined, undefined, crashAt);
  const ctx = new ServerContext(
    DEFAULT_POLICY,
    [
      {
        list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
        handles: () => true,
        open: () => device,
      },
    ],
    {
      device: device.serial,
      storage: { measurements: join(dir, 'measurements'), perf: join(dir, 'perf') },
    },
  );
  return { dir, device, ctx, opened };
}

const read = (file: string) => readFileSync(file, 'utf8');

describe('a measure with nothing on the device', () => {
  it('puts the crash and the error in the span they fell in, and writes the record, the page and the verdict', async () => {
    const { dir, device, ctx, opened } = setUp();
    const out = join(dir, 'out');
    const running = await startMeasure(ctx, device, { app: APP, dir: out, marks: 'both' });
    await sleep(150);
    const done = await running.stop({ command: ['./run-tests', 'token=abc'], exit: 0 });
    expect(opened()).toBe(false);
    // a reading of CPU and memory each second, and nothing else asked of the device
    expect(new Set(device.calls.map((c) => c.name))).toEqual(new Set(['perf.cpu', 'perf.memory']));
    const record = JSON.parse(read(join(out, 'measure.json'))) as {
      spans: {
        id: string;
        by: string;
        errors: number;
        crashes: { reason: string; file?: string; logBefore: string[] }[];
      }[];
      crashes: unknown[];
      notSeen: string[];
      device: { model: string };
      command: string[];
    };
    const [span] = record.spans;
    expect(span?.id).toBe('checkout.pay');
    expect(span?.by).toBe('log');
    expect(span?.errors).toBe(1);
    expect(span?.crashes).toHaveLength(1);
    const crash = must(span?.crashes[0], 'the crash');
    expect(crash.reason).toBe('APP CRASH(EXCEPTION)');
    // the log before it, its secret hidden
    expect(crash.logBefore).toEqual([
      'I Test: APPDYNO_MARK checkout.pay begin',
      expect.not.stringContaining('abc'),
    ]);
    expect(existsSync(must(crash.file, 'its copy'))).toBe(true);
    expect(record.crashes).toEqual([]);
    expect(record.device.model).toBe('Fake Phone');
    // what ran, with what looks like a secret hidden as in a log line
    expect(record.command[0]).toBe('./run-tests');
    expect(record.command.join(' ')).not.toContain('abc');
    // nothing reached the app that it answered, said with its reason and never as 0
    expect(record.notSeen.some((n) => n.startsWith('response: '))).toBe(true);
    expect(read(join(out, 'index.html'))).toContain('Crashes');
    expect(read(join(out, 'verdict.txt')).split('\n')[0]).toBe('PASS');
    expect(done.line).toMatch(/^tests exit 0; 1 span; app active .*; 1 crash$/);
  });

  it("puts a crash just past a span's end in it, where that end is known only so closely, and one further out in the run", async () => {
    // the span ends at 60 ms, read to 1 ms: a case that ends by a crash is seen to end after it
    for (const [crashAt, inIt] of [
      [61, true],
      [64, false],
    ] as const) {
      const { dir, device, ctx } = setUp(true, crashAt);
      const out = join(dir, 'out');
      const running = await startMeasure(ctx, device, { app: APP, dir: out, marks: 'both' });
      await sleep(150);
      await running.stop({ exit: 0 });
      const record = JSON.parse(read(join(out, 'measure.json'))) as {
        spans: { crashes: unknown[] }[];
        crashes: unknown[];
      };
      expect([record.spans[0]?.crashes.length, record.crashes.length]).toEqual(
        inIt ? [1, 0] : [0, 1],
      );
    }
  });

  it('keeps the spans under a scenario where the command passed, and gates them', async () => {
    const { dir, device, ctx } = setUp();
    const running = await startMeasure(ctx, device, {
      app: APP,
      dir: join(dir, 'out'),
      marks: 'log',
      scenario: 'checkout',
    });
    await sleep(120);
    const done = await running.stop({ exit: 0, gate: true });
    expect(done.line).toContain('kept as checkout');
    const kept = readdirSync(join(dir, 'measurements'), { recursive: true }).map(String);
    expect(kept.some((f) => f.includes('checkout'))).toBe(true);
    // no baseline yet: no pass, and no regression either
    expect(done.gate?.outcome).toBe('inconclusive');
    expect(read(join(dir, 'out', 'verdict.txt')).split('\n')[0]).toMatch(/^INCONCLUSIVE: /);
  });

  it('is no pass where the gate had nothing to judge', async () => {
    const { dir, device, ctx } = setUp(false);
    const running = await startMeasure(ctx, device, {
      app: APP,
      dir: join(dir, 'out'),
      marks: 'log',
      scenario: 'checkout',
    });
    await sleep(120);
    const done = await running.stop({ exit: 0, gate: true });
    expect(done.line).toContain('nothing kept: no span came to a number');
    expect(done.gate?.outcome).toBe('inconclusive');
    expect(read(join(dir, 'out', 'verdict.txt')).split('\n')[0]).toBe(
      'INCONCLUSIVE: no span came to a number, so the gate judged nothing',
    );
  });

  it('keeps nothing of a command that failed, and says so first', async () => {
    const { dir, device, ctx } = setUp();
    const running = await startMeasure(ctx, device, {
      app: APP,
      dir: join(dir, 'out'),
      marks: 'off',
      scenario: 'checkout',
    });
    await sleep(120);
    const done = await running.stop({ exit: 1, gate: true });
    expect(done.line).toContain('nothing kept: the command exited 1');
    expect(done.gate).toBeUndefined();
    expect(existsSync(join(dir, 'measurements'))).toBe(false);
    const verdict = read(join(dir, 'out', 'verdict.txt')).split('\n');
    expect(verdict[0]).toBe('FAIL: the command exited 1');
    // no marks read: the run is one span, by its scenario
    expect(verdict[1]).toMatch(/^tests exit 1; 1 span;/);
  });

  it.each([
    ['passes a span under its budget', 1e9, 'pass', /^PASS$/],
    ['calls a span over its budget a regression', 1, 'regression', /^REGRESSION: over-budget /],
  ])('%s, from one run alone', async (_, max, outcome, first) => {
    const { dir, device, ctx } = setUp();
    mkdirSync(join(dir, 'perf'), { recursive: true });
    writeFileSync(
      join(dir, 'perf', 'budgets.json'),
      JSON.stringify([{ kind: 'wrap.checkout.pay.active_ms', max }]),
    );
    const running = await startMeasure(ctx, device, {
      app: APP,
      dir: join(dir, 'out'),
      marks: 'log',
      scenario: 'checkout',
    });
    await sleep(120);
    const done = await running.stop({ exit: 0, gate: true });
    expect(done.gate?.outcome).toBe(outcome);
    expect(read(join(dir, 'out', 'verdict.txt')).split('\n')[0]).toMatch(first);
  });
});

describe("a crash's time", () => {
  it('is read as Android and iOS write it', () => {
    expect(crashTime('2026-11-18 03:11:59.170')).toBe(
      new Date(2026, 10, 18, 3, 11, 59, 170).getTime(),
    );
    expect(crashTime('2026-11-18 03:11:59.00 +0300')).toBe(Date.parse('2026-11-18T00:11:59Z'));
    expect(crashTime('yesterday')).toBeUndefined();
  });
});

describe('record_session kind measure', () => {
  const text = (r: { blocks: { type: string; text?: string }[] }) =>
    must(r.blocks[0]?.text, 'its text');

  it('measures the device a call names beside the selected one, and stops the one measured', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-measure-'));
    const one = watchedDevice(dir, true, 'emulator-5590', true).device;
    const two = watchedDevice(dir, true, 'emulator-5592', true).device;
    const devices = new Map([one, two].map((d) => [d.serial, d]));
    const ctx = new ServerContext(
      DEFAULT_POLICY,
      [
        {
          list: () =>
            Promise.resolve(
              [...devices.keys()].map((serial) => ({ serial, state: 'device', ready: true })),
            ),
          handles: () => true,
          open: (serial) => must(devices.get(serial), serial),
        },
      ],
      { storage: { measurements: join(dir, 'measurements'), perf: join(dir, 'perf') } },
    );
    const ops = checkedOps(ctx);
    const use = must(ops.use_device, 'use_device');
    await use.handler({ device: one.serial, as: 'one' });
    await use.handler({ device: two.serial, as: 'two' });
    const record = must(ops.record_session, 'record_session');
    const started = await record.handler({
      kind: 'measure',
      action: 'start',
      app: APP,
      device: 'two',
    });
    expect(text(started)).toContain(`on ${two.serial} with nothing of this tool's on it`);
    await sleep(120);
    const stopped = await record.handler({ kind: 'measure', action: 'stop' });
    expect(text(stopped)).toMatch(/^1 span; /);
    expect(two.calls.some((c) => c.name === 'perf.cpu')).toBe(true);
    expect(one.calls.some((c) => c.name === 'perf.cpu')).toBe(false);
  });

  it('watches with nothing opened while the tests run elsewhere, and answers the line and the folder', async () => {
    const { device, ctx, opened } = setUp();
    const record = must(checkedOps(ctx).record_session, 'record_session');
    const started = await record.handler({ kind: 'measure', action: 'start', app: APP });
    expect(text(started)).toMatch(
      /^measuring dev\.appdyno\.fixture on emulator-5590 with nothing of this tool's on it, into .+: run the tests, then stop$/,
    );
    await expect(record.handler({ kind: 'measure', action: 'start', app: APP })).rejects.toThrow(
      'a measure runs on emulator-5590',
    );
    await sleep(120);
    const stopped = await record.handler({ kind: 'measure', action: 'stop' });
    // no command ran here: no exit code to say
    expect(text(stopped)).toMatch(/^1 span; app active .*; 1 crash\n.+measure\.json/);
    expect(opened()).toBe(false);
    expect(device.calls.every((c) => c.name.startsWith('perf.'))).toBe(true);
  });

  it('is refused by a command that ends with its answer, which could not keep its sources', async () => {
    const { device } = setUp();
    const ctx = new ServerContext(
      DEFAULT_POLICY,
      [{ list: () => Promise.resolve([]), handles: () => true, open: () => device }],
      {
        device: device.serial,
        storage: { remember: join(tmpdir(), 'appdyno-cli-session.json') },
      },
    );
    const record = must(checkedOps(ctx).record_session, 'record_session');
    await expect(record.handler({ kind: 'measure', action: 'start', app: APP })).rejects.toThrow(
      '`appdyno measure --until-stopped`',
    );
  });
});
