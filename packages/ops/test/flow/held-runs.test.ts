import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must, type DeviceProvider } from '@appdyno/core';
import { RunRecord } from '@appdyno/flows';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  argumentsFor,
  DEFAULT_POLICY,
  hiding,
  opsFor,
  readWhose,
  ServerContext,
  ToolError,
} from '../../src/index.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { callerOf } from './harness.js';

describe('a flow on several held devices at once', () => {
  let dir: string;
  let devices: Map<string, FakeDevice>;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-held-run-'));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    devices = new Map(['A1', 'B2', 'C3'].map((s) => [s, new FakeDevice(s)]));
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  /** A server on A1, B2 and C3 that holds none of them yet. */
  const serverOf = (o: ConstructorParameters<typeof ServerContext>[2] = {}) => {
    const provider: DeviceProvider = {
      list: () =>
        Promise.resolve(
          [...devices.keys()].map((serial) => ({ serial, state: 'device', ready: true })),
        ),
      handles: () => true,
      open: (serial) => must(devices.get(serial), serial),
    };
    return new ServerContext({ ...DEFAULT_POLICY, writeDirs: [dir] }, [provider], {
      app: 'dev.app',
      ...o,
    });
  };
  /** A server that holds A1 as ios, the selected one, and B2 as android beside it. */
  const holding = async (o: { updateBaselines?: boolean } = {}) => {
    const call = callerOf(serverOf(o));
    await call('use_device', { device: 'A1', as: 'ios' });
    await call('use_device', { device: 'B2', as: 'android' });
    return call;
  };
  /** A file that passes on the home screen and fails on any other. */
  const flow = () => {
    const tests = mkdtempSync(join(dir, 'tests-'));
    writeFileSync(join(tests, 'home.flow'), 'app dev.app\nassert text="Ana sayfa" timeoutMs=200\n');
    return join(tests, 'home.flow');
  };
  const refusal = async (p: Promise<unknown>) => {
    const e = await p.then(
      () => undefined,
      (x: unknown) => x,
    );
    expect(e).toBeInstanceOf(ToolError);
    return e as ToolError;
  };

  it('tests a file on each to one verdict, a line a device and one page, the selected device as it was', async () => {
    const call = await holding();
    must(devices.get('B2'), 'B2').screen = 'login';
    const to = join(dir, 'run');
    const r = await call('run_flow', { action: 'test', file: flow(), to, devices: ['ios', 'B2'] });
    const [verdict, ios, android, because, failed] = r.text.split('\n');
    expect(verdict).toMatch(/^FAIL: 1 passed, 0 flaky, 1 failed on 2 devices in \d+s$/);
    expect([ios, android]).toEqual([
      'ios (A1): PASS: 1 passed, 0 flaky, 0 failed',
      'android (B2): FAIL: 0 passed, 0 flaky, 1 failed',
    ]);
    expect([because, failed]).toEqual([
      'because: 1 failed',
      expect.stringMatching(/^FAIL B2 home\.flow /),
    ]);
    expect(r.data).toMatchObject({ verdict: 'FAIL', page: join(to, 'index.html') });
    const record = RunRecord.parse(JSON.parse(readFileSync(join(to, 'run.json'), 'utf8')));
    expect(readWhose(to).own).toBe(true);
    expect(record.cases.map((c) => [c.device, c.outcome])).toEqual([
      ['A1', 'passed'],
      ['B2', 'failed'],
    ]);
    expect(record.devices.map((d) => d.serial)).toEqual(['A1', 'B2']);
    // what the failure left is in the folder named for its device, as the page links it
    const tree = must(record.cases[1]?.attempts[0]?.evidence.tree, 'its tree');
    expect([tree.startsWith('android/'), existsSync(join(to, tree))]).toEqual([true, true]);
    expect(existsSync(join(to, 'index.html'))).toBe(true);
    expect((await call('list_devices', { selected: true })).text).toMatch(/^A1: /);
  });

  it('replays a file on each at once: passed on both, each said under its name', async () => {
    const call = await holding();
    const r = await call('run_flow', { action: 'run', file: flow(), devices: ['ios', 'android'] });
    expect(r.text.split('\n')).toEqual([
      'passed on 2 devices',
      'ios (A1): passed: 1 step',
      'android (B2): passed: 1 step',
    ]);
    for (const serial of ['A1', 'B2'])
      expect(must(devices.get(serial), serial).calls.some((c) => c.name === 'tree')).toBe(true);
  });

  it('holds a connected device named by its serial at its first use, the selected one as it was', async () => {
    const call = await holding();
    const r = await call('run_flow', { action: 'run', file: flow(), devices: ['android', 'C3'] });
    expect(r.text.split('\n')).toEqual([
      'passed on 2 devices',
      'android (B2): passed: 1 step',
      'C3: passed: 1 step',
    ]);
    expect((await call('list_devices', { selected: true })).text).toMatch(/^A1: /);
    expect((await call('list_devices')).text).toMatch(/^C3 .* ← held$/m);
  });

  it('runs from a command line, which holds nothing before it, and leaves the device it remembers as it was', async () => {
    const remember = join(dir, 'cli.json');
    writeFileSync(remember, JSON.stringify({ serial: 'C3' }));
    const ctx = serverOf({ storage: { remember } });
    const r = await callerOf(ctx)('run_flow', {
      action: 'run',
      file: flow(),
      devices: ['A1', 'B2'],
    });
    expect(r.text.split('\n')[0]).toBe('passed on 2 devices');
    ctx.close();
    expect(JSON.parse(readFileSync(remember, 'utf8'))).toEqual({ serial: 'C3' });
  });

  it('refuses a replay that failed on one, with what it failed on under that name', async () => {
    const call = await holding();
    must(devices.get('A1'), 'A1').screen = 'login';
    const e = await refusal(
      call('run_flow', { action: 'run', file: flow(), devices: ['ios', 'android'] }),
    );
    const lines = e.message.split('\n');
    expect(lines[0]).toBe('failed on 1 of 2 devices');
    expect(lines[1]).toMatch(/^ios \(A1\): .*home\.flow:2: step 1 failed: /);
    expect(lines).toContain('android (B2): passed: 1 step');
  });

  it('runs nothing where a device is not held, named twice, measured, or not for test or run', async () => {
    const call = await holding();
    const file = flow();
    const cases = [
      [
        { action: 'run', devices: ['ios', 'D4'] },
        'NOT_FOUND',
        'no device here is held as D4; held: ios: A1 (default); android: B2',
      ],
      [{ action: 'test', devices: ['ios', 'A1'] }, 'INVALID_ARGUMENT', 'A1 is named twice'],
      [
        { action: 'run', devices: ['ios', 'android'], iterations: 3 },
        'INVALID_ARGUMENT',
        'a measured flow runs on one device at a time',
      ],
      [
        { action: 'export', devices: ['ios', 'android'] },
        'INVALID_ARGUMENT',
        'test and run take it, export does not',
      ],
    ] as const;
    const before = [...devices.values()].map((d) => d.calls.length);
    for (const [args, code, said] of cases) {
      const e = await refusal(call('run_flow', { file, ...args }));
      expect([e.code, e.message.includes(said)]).toEqual([code, true]);
    }
    expect([...devices.values()].map((d) => d.calls.length)).toEqual(before);
  });

  it('says what devices takes where a call gives one', () => {
    const op = must(opsFor(new ServerContext(DEFAULT_POLICY, [])).run_flow, 'run_flow');
    expect(() => argumentsFor(op, { action: 'run', file: 'a.flow', devices: ['ios'] })).toThrow(
      /^devices: two or more, each by its serial or the name use_device gave it$/,
    );
  });

  it('saves no baselines on several devices at once, as two would write one file', async () => {
    const call = await holding({ updateBaselines: true });
    const e = await refusal(
      call('run_flow', { action: 'test', file: flow(), devices: ['ios', 'android'] }),
    );
    expect([e.code, e.message]).toEqual([
      'INVALID_ARGUMENT',
      'a run on several devices saves no baselines: two devices would write one file',
    ]);
  });
});

describe('a text hidden for a while', () => {
  it('stays hidden until the last of two that hid it at once has ended, and one listed already stays', () => {
    const secrets = ['listed'];
    const hide = hiding(secrets);
    const first = hide(['code', 'listed']);
    const second = hide(['code']);
    first();
    expect(secrets).toEqual(['listed', 'code']);
    second();
    expect(secrets).toEqual(['listed']);
  });
});
