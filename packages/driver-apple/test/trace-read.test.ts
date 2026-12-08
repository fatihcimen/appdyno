import { randomUUID } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { exclusively, hostCan, sleep } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { queryTraceFile, recordTrace, traceTable } from '../src/trace.js';
import { againHint, openedOrAgain, stoppedLate } from '../src/trace-read.js';
import { startFile } from '../src/runner-start.js';

const TABLE =
  '<trace-query-result><node><schema name="t"><col><mnemonic>a</mnemonic></col></schema></node></trace-query-result>';

describe('reading a trace', () => {
  const path = process.env.PATH;
  afterEach(() => {
    process.env.PATH = path;
  });

  /** An `xcrun` that writes a line for each read and runs `script`, which sees the read's number in `$n`. */
  const fakeTool = (script: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-xcrun-'));
    const reads = join(dir, 'reads');
    writeFileSync(reads, '');
    const bin = join(dir, 'xcrun');
    writeFileSync(
      bin,
      `#!/bin/sh\necho read >> '${reads}'\nn=$(wc -l < '${reads}' | tr -d ' ')\n${script}\n`,
    );
    chmodSync(bin, 0o755);
    process.env.PATH = `${dir}:${String(path)}`;
    return () => readFileSync(reads, 'utf8').split('\n').length - 1;
  };

  // a plain signal: a real abort would leave a crash report of `sh` for each run of this test
  const dies = `echo "*** Terminating app" >&2\nkill -TERM $$`;

  it('reads again when the tool dies by itself, as it does at times on loading a trace', async () => {
    const reads = fakeTool(`[ "$n" = 3 ] || { ${dies}; }\necho '${TABLE}'`);
    await expect(traceTable('a.trace', 't')).resolves.toContain('trace-query-result');
    expect(reads()).toBe(3);
  });

  it('says what the tool said when it dies on every read', async () => {
    const reads = fakeTool(dies);
    const failure = await traceTable('a.trace', 't').catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(DeviceError);
    expect((failure as DeviceError).message).toContain('*** Terminating app');
    expect(reads()).toBe(3);
  });

  it('takes a refusal at its word: one read', async () => {
    const reads = fakeTool(`echo 'Document Missing Template Error' >&2\nexit 1`);
    await expect(traceTable('a.trace', 't')).rejects.toThrow(/Document Missing/);
    expect(reads()).toBe(1);
  });

  it('says the tool did not finish a recording it had to be stopped in', async () => {
    fakeTool(`echo 'Export failed: Document Missing Template Error' >&2\nexit 1`);
    stoppedLate('hung.trace', 'did not finish a 3 s recording by itself: it was stopped 213 s in');
    await expect(traceTable('hung.trace', 't')).rejects.toThrow(
      'the trace tool did not finish a 3 s recording by itself: it was stopped 213 s in, and cannot read what it left: Export failed: Document Missing Template Error',
    );
  });

  it('records once more a recording stopped late whose trace the tool cannot open, and nothing it can', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-late-'));
    const lateTrace = (name: string) => {
      const at = join(dir, name);
      mkdirSync(at);
      stoppedLate(at, 'did not finish a 4 s recording by itself: it was stopped 127 s in');
      return at;
    };
    let again = 0;
    const record = () => (again++, Promise.resolve(join(dir, 'again.trace')));
    // the gate's Time Profiler on a simulator: stopped 127 s in, and what it left read so
    let reads = fakeTool(`echo 'Export failed: Document Missing Template Error' >&2\nexit 1`);
    const unread = lateTrace('cut.trace');
    await expect(openedOrAgain(unread, record)).resolves.toBe(join(dir, 'again.trace'));
    expect([reads(), again, existsSync(unread)]).toEqual([1, 1, false]);
    // stopped late and read all the same: kept
    reads = fakeTool(`echo '<trace-toc/>'`);
    const opened = lateTrace('slow.trace');
    await expect(openedOrAgain(opened, record)).resolves.toBe(opened);
    expect([reads(), again, existsSync(opened)]).toEqual([1, 1, true]);
    // ended by the tool itself: not even looked at
    reads = fakeTool('exit 1');
    await expect(openedOrAgain(join(dir, 'timely.trace'), record)).resolves.toBe(
      join(dir, 'timely.trace'),
    );
    expect([reads(), again]).toEqual([0, 1]);
  });

  it('asks for a quieter Mac only where its load is high', () => {
    expect(againHint(6, 10)).toBe('nothing is wrong with the device: measure again');
    expect(againHint(40, 10)).toBe(
      'nothing is wrong with the device: measure again when this Mac is quieter, at load 40 on 10 cores',
    );
  });

  // the recording tool's folder is the Mac's own temporary one, which getconf names
  it.runIf(hostCan('iOS'))(
    'refuses a process the recording tool keeps not finding, saying why and what to do',
    async () => {
      // blind to that process alone: SpringBoard, by its name, is found
      const tries = fakeTool(
        `case "$*" in *SpringBoard*) exit 0;; esac\necho 'Cannot find process for provided pid: 42' >&2\nexit 1`,
      );
      vi.useFakeTimers({ toFake: ['Date'] });
      onTestFinished(() => {
        vi.useRealTimers();
      });
      const failure = await recordTrace({
        template: 'Power Profiler',
        instrument: true,
        device: 'phone',
        // the wait for the process has run out by the first look's answer
        attach: () => {
          vi.setSystemTime(Date.now() + 241_000);
          return Promise.resolve(42);
        },
        attachedOnly: true,
        seconds: 1,
        dir: mkdtempSync(join(tmpdir(), 'appdyno-record-')),
      }).catch((e: unknown) => e);
      expect(failure).toBeInstanceOf(DeviceError);
      expect(failure).toMatchObject({
        code: 'TIMEOUT',
        message: 'the trace tool did not find process 42 for 240 s, though it runs',
        hint: "a phone's trace tool does not find a process for minutes after a recording attached to it: measure again in a few minutes",
      });
      expect(tries()).toBe(2);
    },
  );

  it.runIf(hostCan('iOS'))(
    'refuses at once where the recording tool finds no process at all, SpringBoard by its name neither',
    async () => {
      // as Xcode 27.2's did for an iPhone 13 Pro Max on iOS 27.2.1, by every template that takes no task port
      const tries = fakeTool(
        `case "$*" in *SpringBoard*) echo 'Cannot find process matching name: SpringBoard' >&2;; *) echo 'Cannot find process for provided pid: 42' >&2;; esac\nexit 1`,
      );
      const failure = await recordTrace({
        template: 'Power Profiler',
        instrument: true,
        device: 'phone',
        attach: () => Promise.resolve(42),
        attachedOnly: true,
        seconds: 1,
        dir: mkdtempSync(join(tmpdir(), 'appdyno-record-')),
      }).catch((e: unknown) => e);
      expect(failure).toMatchObject({
        code: 'UNSUPPORTED',
        message:
          'the trace tool finds no process on phone to attach Power Profiler to: not 42, nor SpringBoard by its name, though both run',
        hint: expect.stringMatching(
          /^it is Xcode's trace tool that finds none, not the app's doing.*measure again in a few minutes, else with another Xcode, or once Xcode or the phone is updated$/,
        ) as unknown,
      });
      // the pid's look and the name's: no wait of minutes
      expect(tries()).toBe(2);
    },
  );

  it.runIf(hostCan('iOS'))(
    'refuses an app that gives no task port, and one whose recording beside Leaks fails, as it refuses any other',
    async () => {
      const said = (e: unknown) => (e as DeviceError).message;
      const notFound = `case "$*" in *SpringBoard*) echo 'Cannot find process matching name: SpringBoard' >&2;; *) echo 'Cannot find process for provided pid: 42' >&2;; esac\nexit 1`;
      const r = (pairable: boolean) => ({
        template: 'Power Profiler',
        instrument: true,
        device: 'phone',
        attach: () => Promise.resolve(42),
        attachedOnly: true,
        pairable: () => Promise.resolve(pairable),
        seconds: 1,
        dir: mkdtempSync(join(tmpdir(), 'appdyno-record-')),
      });
      // not signed for development: no recording beside Leaks is tried
      let tries = fakeTool(notFound);
      const unsigned = await recordTrace(r(false)).catch((e: unknown) => e);
      expect(unsigned).toMatchObject({ code: 'UNSUPPORTED' });
      expect(said(unsigned)).toMatch(/though both run$/);
      expect((unsigned as DeviceError).hint).toMatch(/measured beside it$/);
      expect(tries()).toBe(2);
      // said to be, and refused its task port all the same
      tries = fakeTool(
        `case "$*" in *'--template Leaks'*) echo '[Error] Failed to attach to target process 42: could not acquire the necessary privileges' ;; *SpringBoard*) echo 'Cannot find process matching name: SpringBoard' >&2;; *) echo 'Cannot find process for provided pid: 42' >&2;; esac\nexit 1`,
      );
      const refused = await recordTrace(r(true)).catch((e: unknown) => e);
      expect(refused).toMatchObject({ code: 'UNSUPPORTED' });
      expect(said(refused)).toMatch(
        /though both run, and beside the Leaks template the trace tool could not record: Failed to attach to target process 42: could not acquire the necessary privileges$/,
      );
      expect(tries()).toBe(3);
    },
  );

  it.runIf(hostCan('iOS'))(
    'records beside the Leaks template an app that gives its task port, where the tool finds no process by the instrument',
    async () => {
      // Leaks found the app where Power Profiler alone, and SpringBoard by its name, were not found
      const dir = mkdtempSync(join(tmpdir(), 'appdyno-record-'));
      const asked = join(dir, 'asked');
      const tries = fakeTool(
        `echo "$*" >> '${asked}'\ncase "$*" in *'--template Leaks --instrument Power Profiler'*) exit 0;; *SpringBoard*) echo 'Cannot find process matching name: SpringBoard' >&2;; *) echo 'Cannot find process for provided pid: 42' >&2;; esac\nexit 1`,
      );
      let pairable = 0;
      await recordTrace({
        template: 'Power Profiler',
        instrument: true,
        device: 'phone',
        attach: () => Promise.resolve(42),
        attachedOnly: true,
        pairable: () => (pairable++, Promise.resolve(true)),
        seconds: 1,
        dir,
      });
      expect(tries()).toBe(3);
      expect(pairable).toBe(1);
      expect(readFileSync(asked, 'utf8').split('\n')[2]).toMatch(
        /--template Leaks --instrument Power Profiler --device phone .*--attach 42$/,
      );
    },
  );

  it.runIf(hostCan('iOS'))(
    'records a CPU profile once more where the tool was stopped late and cannot open what it left, and nothing else so',
    async () => {
      const dir = mkdtempSync(join(tmpdir(), 'appdyno-record-'));
      const asked = join(dir, 'asked');
      const tries = fakeTool(
        `echo "$1 $2" >> '${asked}'\ncase "$*" in *export*) echo 'Export failed: Document Missing Template Error' >&2; exit 1;; esac`,
      );
      // the name of the trace each recording leaves, by the time: what the cut marks before its read
      vi.useFakeTimers({ toFake: ['Date'], now: 1_796_650_000_000 });
      onTestFinished(() => {
        vi.useRealTimers();
      });
      const cut = join(dir, 'time-profiler-1796650000000.trace');
      const said = 'did not finish a 4 s recording by itself: it was stopped 127 s in';
      const r = { template: 'Time Profiler', device: randomUUID(), seconds: 4, dir };
      stoppedLate(cut, said);
      await expect(recordTrace({ ...r, again: true })).resolves.toBe(cut);
      expect(readFileSync(asked, 'utf8').trim().split('\n')).toEqual([
        'xctrace record',
        'xctrace export',
        'xctrace record',
      ]);
      // a recording asked for once is read as it was left, and says so
      stoppedLate(cut, said);
      await expect(recordTrace(r)).resolves.toBe(cut);
      expect(tries()).toBe(4);
    },
  );

  // the tool begun in the first second or so of a runner's xcodebuild hung before it recorded, on a simulator
  it.runIf(hostCan('iOS'))(
    'begins no recording on a device while a runner starts on it, here or in another process',
    async () => {
      const tries = fakeTool('exit 1');
      const device = randomUUID().toUpperCase();
      const start = { done: (): void => undefined };
      const starting = exclusively(
        startFile(device),
        'a runner start',
        () => new Error('held'),
        () => new Promise<void>((done) => (start.done = done)),
      );
      const recording = recordTrace({
        template: 'Time Profiler',
        device,
        seconds: 1,
        dir: mkdtempSync(join(tmpdir(), 'appdyno-record-')),
      }).catch((e: unknown) => e);
      await sleep(1_000);
      expect(tries()).toBe(0);
      start.done();
      await starting;
      expect(await recording).toMatchObject({ code: 'UNSUPPORTED' });
      expect(tries()).toBe(1);
    },
  );

  it('reads the list of tables again too', async () => {
    const reads = fakeTool(`[ "$n" = 2 ] || { ${dies}; }\necho '<table schema="hitches"/>'`);
    const list = await queryTraceFile('a.trace', { limit: 5 });
    expect(list?.rows).toEqual([['hitches']]);
    expect(reads()).toBe(2);
  });
});
