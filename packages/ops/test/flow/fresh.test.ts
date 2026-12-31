import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_POLICY, flowFiles, ServerContext } from '../../src/index.js';
import { RETRY_RESETS } from '../../src/flow/test-file.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { ANYWHERE, callerOf, flowsFor, flowHelpers } from './harness.js';

describe('what stands around each go at a file: its fresh, a retry, --no-setup and the cleanup', () => {
  let dir: string;
  let tests: string;
  let device: FakeDevice;
  const { context, refusal } = flowHelpers(
    () => device,
    () => dir,
  );
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-flow-'));
    tests = join(dir, 'flows');
    mkdirSync(tests, { recursive: true });
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    device = new FakeDevice();
    // the fake's apps clear nothing of their own: this one writes the clear down beside the device's calls
    (device.apps as { clearData?: unknown }).clearData = (app: string) => {
      device.calls.push({ name: 'clearData', args: [app] });
      return Promise.resolve();
    };
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  const write = (name: string, ...lines: string[]) => {
    writeFileSync(join(tests, name), `${lines.join('\n')}\n`);
    return join(tests, name);
  };
  const project = (said: object) => {
    mkdirSync(join(tests, '.appdyno'), { recursive: true });
    writeFileSync(join(tests, '.appdyno', 'test.json'), JSON.stringify(said));
  };
  it('has the lines a read at debug asked for followed no more before its first step: they slow the app it times', async () => {
    Object.assign(device, {
      usualLog: () => {
        device.calls.push({ name: 'usualLog', args: [] });
        return Promise.resolve();
      },
    });
    write('one.flow', 'app dev.app', '', 'launch');
    expect((await test(context())).passed).toBe(true);
    const names = device.calls.map((c) => c.name);
    expect(names.filter((n) => n === 'usualLog')).toHaveLength(1);
    expect(names.indexOf('usualLog')).toBeLessThan(names.indexOf('launch'));
  });

  const test = async (ctx: ServerContext, o: { iterations?: number; retries?: number } = {}) => {
    const artifacts = join(dir, 'artifacts');
    const lines: string[] = [];
    const r = await flowsFor(ctx).test({
      files: flowFiles(ANYWHERE, [tests]),
      devices: [],
      artifacts,
      junit: join(artifacts, 'j.xml'),
      log: (l) => void lines.push(l),
      ...o,
    });
    return { ...r, said: lines.join('\n') };
  };
  /** A server whose person allowed ahead that a virtual device's app loses its data. */
  const losesData = () =>
    new ServerContext(
      { ...DEFAULT_POLICY, allowDataLoss: 'virtual', writeDirs: [tests] },
      [
        {
          list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
          handles: () => true,
          open: () => device,
        },
      ],
      { app: 'dev.app' },
    );
  const did = () =>
    device.calls.flatMap((c) =>
      ['launch', 'terminate', 'clearData'].includes(c.name)
        ? [`${c.name} ${String(c.args[0])}`]
        : c.name === 'openUrl'
          ? [String(c.args[0])]
          : [],
    );
  const FAILS = 'assert text="Yok" timeoutMs=300';

  it("stops the app before each file's setup by the project's word, and a file's own line stands over it", async () => {
    project({ fresh: 'stop' });
    write('_setup.flow', 'open_link "app://in"');
    write('a.flow', 'app dev.app', 'launch');
    write('b.flow', 'app dev.app', 'fresh keep', 'launch');
    const r = await test(context());
    expect(r.passed).toBe(true);
    expect(did()).toEqual([
      ...['terminate dev.app', 'app://in', 'launch dev.app'],
      ...['app://in', 'launch dev.app'],
    ]);
    expect(r.said.split('\n')[0]).toBe(
      'fresh stop: dev.app is stopped before the setup of each attempt at 1 file, so its launch starts it cold',
    );
  });

  it('clears the data at a terminal after saying so, and asks first for a tool call', async () => {
    const file = write('a.flow', 'app dev.app', 'fresh clear', 'launch');
    const r = await test(context());
    expect(r.passed).toBe(true);
    expect(did()).toEqual(['clearData dev.app', 'launch dev.app']);
    expect(r.said.split('\n')[0]).toBe(
      'fresh clear: the data of dev.app is cleared before the setup of each attempt at 1 file',
    );
    device.calls = [];
    const e = await refusal(
      callerOf(context([], { asks: 'person' }))('run_flow', { action: 'run', file }),
    );
    expect(e.code).toBe('PERMISSION_REQUIRED');
    expect(e.message).toContain('manage_app clear asks the person first');
    expect(did()).toEqual([]);
    const allowed = losesData();
    // from step 2: the setup and the app's fresh start come all the same
    write('a.flow', 'app dev.app', 'fresh clear', 'launch', 'open_link "app://two"');
    await callerOf(allowed)('run_flow', { action: 'run', file, from: 2 });
    expect(did()).toEqual(['clearData dev.app', 'app://two']);
  });

  it('clears where a clear step stands: said first at a terminal, asked for by a tool call', async () => {
    const file = write('a.flow', 'app dev.app', 'launch', 'clear', 'clear dev.other', 'launch');
    const r = await test(context());
    expect(r.passed).toBe(true);
    const cleared = ['clearData dev.app', 'clearData dev.other'];
    expect(did()).toEqual(['launch dev.app', ...cleared, 'launch dev.app']);
    expect(r.said.split('\n').slice(0, 2)).toEqual([
      'clear: the data of dev.app is cleared by a step of 1 file',
      'clear: the data of dev.other is cleared by a step of 1 file',
    ]);
    device.calls = [];
    const e = await refusal(
      callerOf(context([], { asks: 'person' }))('run_flow', { action: 'run', file }),
    );
    expect(e.code).toBe('PERMISSION_REQUIRED');
    expect(e.message).toContain('step 2 failed: clear');
    expect(did()).toEqual(['launch dev.app']);
  });

  it('writes a clear of a recorded session as that step, and no stop after it', async () => {
    const call = callerOf(losesData());
    await call('run_flow', { action: 'record' });
    await call('manage_app', { action: 'clear' });
    device.running = false;
    await call('launch_app');
    const { text } = await call('run_flow', { action: 'stop' });
    expect(text).toContain('\nclear\nlaunch\n');
  });

  it('makes each iteration of a measured file start so, the warm-up first', async () => {
    write('a.flow', 'app dev.app', 'fresh stop', 'launch');
    expect((await test(context(), { iterations: 2 })).passed).toBe(true);
    expect(did().filter((x) => x.startsWith('terminate'))).toHaveLength(3);
  });

  it('refuses before anything runs a fresh with no app to make so, and a project file that says it wrong', async () => {
    write('a.flow', 'fresh stop', 'open_link "app://never"');
    const none = await test(context([], { app: null }));
    expect(none.passed).toBe(false);
    expect(none.said).toContain('fresh stop needs the app: an app line in the flow');
    expect(did()).toEqual([]);
    project({ fresh: 'wipe' });
    write('a.flow', 'open_link "app://never"');
    const wrong = await test(context());
    expect(wrong.passed).toBe(false);
    expect(wrong.said).toContain(`FAIL a.flow: ${join(tests, '.appdyno', 'test.json')}:`);
    expect(did()).toEqual([]);
  });
  it('says once what a retry resets, and does each of it between two attempts', async () => {
    const seed = 'console.log("WHO=ada-" + process.env.APPDYNO_ATTEMPT)';
    project({ prepare: { seed: [process.execPath, '-e', seed] }, fresh: 'stop' });
    write('_setup.flow', 'app dev.app', 'param WHO', 'prepare seed gives=WHO', 'launch');
    write('_teardown.flow', 'open_link "app://clean"');
    write('a.flow', 'param WHO', 'open_link "app://${WHO}"', FAILS);
    write('b.flow', 'fresh clear', FAILS);
    write('c.flow', 'fresh keep', FAILS);
    const r = await test(context(), { retries: 1 });
    expect(r.passed).toBe(false);
    const go = (app: string[], n: number, own: string[] = []) => [
      ...app,
      'launch dev.app',
      ...own.map((x) => x.replaceAll('%', String(n))),
      'app://clean',
    ];
    // every start, stop and clear of the run, by app: no other app, and nothing installed or removed
    expect(did()).toEqual([
      ...[1, 2].flatMap((n) => go(['terminate dev.app'], n, ['app://ada-%'])),
      ...[1, 2].flatMap((n) => go(['clearData dev.app'], n)),
      ...[1, 2].flatMap((n) => go([], n)),
    ]);
    expect(r.said.split('between two attempts of a file:')).toHaveLength(2);
    for (const row of RETRY_RESETS) expect(r.said).toContain(`         ${row}`);
    expect(r.said).toContain('  retry a.flow (fresh stop), attempt 1 of 2: line 3, step 2:');
    expect(r.said).toContain('  retry b.flow (fresh clear), attempt 1 of 2:');
    expect(r.said).toContain('  retry c.flow (fresh keep), attempt 1 of 2:');
    const kept = join(dir, 'artifacts', device.serial, 'a.flow');
    expect(existsSync(join(kept, 'attempt-2', 'tree.json'))).toBe(true);
  });
  it('runs a file alone on the app as it stands under noSetup, and says what it then needs', async () => {
    project({
      prepare: { seed: [process.execPath, '-e', 'console.log("WHO=ada")'] },
      fresh: 'clear',
    });
    write('_setup.flow', 'app dev.app', 'param WHO', 'prepare seed gives=WHO', 'launch');
    write('_teardown.flow', 'open_link "app://clean"');
    write('a.flow', 'app dev.app', 'param WHO', 'open_link "app://${WHO}"');
    const artifacts = join(dir, 'artifacts');
    const lines: string[] = [];
    const alone = (params?: Record<string, string>) =>
      flowsFor(context()).test({
        files: flowFiles(ANYWHERE, [tests]),
        devices: [],
        artifacts,
        junit: join(artifacts, 'j.xml'),
        noSetup: true,
        log: (l) => void lines.push(l),
        ...(params && { params }),
      });
    // the name the setup's prepare gives has no giver now: a person gives it
    expect((await alone()).passed).toBe(false);
    expect(lines.join('\n')).toContain('no value for WHO: run it again with --param WHO=…');
    lines.length = 0;
    const r = await alone({ WHO: 'grace' });
    expect(r.passed).toBe(true);
    expect(did()).toEqual(['app://grace']);
    // nothing is said of a clear or a command that will not run
    expect(lines.join('\n')).not.toMatch(/fresh clear|prepare seed/);
    // the record names no setup that did not run
    expect(r.record.cases[0]?.start.setup).toBeUndefined();
    expect(r.record.cases[0]?.rerun).toBe(
      `appdyno test ${join(tests, 'a.flow')} --device ${device.serial} --no-setup`,
    );
  });
  describe("the project's cleanup", () => {
    /** A cleanup that writes down each go it came after, and fails after one that passed. */
    const cleanup = (mark: string) => [
      process.execPath,
      '-e',
      [
        'const e = process.env',
        `require('fs').appendFileSync(${JSON.stringify(mark)}, [e.APPDYNO_ATTEMPT, e.APPDYNO_OUTCOME, e.WHO].join(' ') + '\\n')`,
        "if (e.APPDYNO_OUTCOME === 'passed') { console.error('the user was gone already'); process.exit(3) }",
      ].join('; '),
    ];
    const seed = 'console.log("WHO=ada-" + process.env.APPDYNO_ATTEMPT)';

    it('runs after each go with what its prepare printed, and a failure is an entry of its own', async () => {
      const mark = join(dir, 'cleaned');
      project({ prepare: { seed: [process.execPath, '-e', seed] }, cleanup: cleanup(mark) });
      write('_setup.flow', 'app dev.app', 'param WHO', 'prepare seed gives=WHO');
      write('a.flow', FAILS);
      write('b.flow', 'launch');
      const r = await test(context(), { retries: 1 });
      expect(readFileSync(mark, 'utf8')).toBe('1 failed ada-1\n2 failed ada-2\n1 passed ada-1\n');
      expect(r.passed).toBe(false);
      expect(r.record.why).toEqual(['1 failed', '1 cleanup failed']);
      const [a, b] = r.record.cases;
      expect(a).toMatchObject({ outcome: 'failed', cleanup: { ok: true, failed: [] } });
      // the file's own result is what its steps came to
      expect(b).toMatchObject({ outcome: 'passed', cleanup: { ok: false } });
      expect(b?.cleanup?.failed).toEqual([
        `cleanup failed (${cleanup(mark).join(' ')}: exit 3)`,
        'the user was gone already',
      ]);
      expect(r.said).toContain('  ok   b.flow');
      expect(r.said).toContain('  CLEANUP FAILED b.flow: cleanup failed (');
      expect(r.said).toContain(
        `cleanup runs the project's own command after each attempt: ${cleanup(mark).join(' ')} (in ${tests})`,
      );
      expect(r.suites[0]?.cases.map((c) => [c.name, !c.failure])).toEqual([
        ['a.flow', false],
        ['b.flow', true],
        ['b.flow (cleanup)', false],
      ]);
      const kept = (name: string) => readFileSync(join(dir, 'artifacts', name), 'utf8');
      expect(kept('verdict.txt')).toContain(`CLEANUP FAILED ${device.serial} b.flow`);
      expect(kept('index.html')).toContain('<span class="bad">cleanup failed</span>');
    });

    it('stops no later file where it fails, unlike what appdyno could not put back', async () => {
      project({ cleanup: cleanup(join(dir, 'cleaned')) });
      write('a.flow', 'app dev.app', 'launch');
      write('b.flow', 'app dev.app', 'launch');
      const r = await test(context());
      expect(r.record.why).toEqual(['2 cleanup failed']);
      expect(r.record.cases.map((c) => [c.label, c.outcome, c.cleanup?.ok, c.why])).toEqual([
        ['a.flow', 'passed', false, undefined],
        ['b.flow', 'passed', false, undefined],
      ]);
    });

    it('asks a person first for a tool call, and is not run under noSetup', async () => {
      const mark = join(dir, 'cleaned');
      project({ cleanup: cleanup(mark) });
      const file = write('a.flow', 'app dev.app', 'launch');
      const to = join(dir, 'artifacts', 'asked');
      const run = await callerOf(context([], { asks: 'person' }))('run_flow', {
        action: 'test',
        file,
        to,
      });
      expect(run.data.verdict).toBe('FAIL');
      expect(run.text).toContain('cleanup asks the person first');
      expect(existsSync(mark)).toBe(false);
      const artifacts = join(dir, 'artifacts', 'alone');
      const alone = await flowsFor(context()).test({
        files: [file],
        devices: [],
        artifacts,
        junit: join(artifacts, 'j.xml'),
        noSetup: true,
      });
      expect(alone.passed).toBe(true);
      expect(alone.record.cases[0]?.cleanup).toBeUndefined();
      expect(existsSync(mark)).toBe(false);
    });

    it('runs none on a server started with --locked, whatever the person would say', async () => {
      const mark = join(dir, 'cleaned');
      project({ cleanup: cleanup(mark) });
      const file = write('a.flow', 'app dev.app', 'launch');
      const server = context();
      // as the command line makes it, the folders it may write in aside, which keep the refusal --locked's own
      Object.assign(server.policy, { locked: true, allowBuild: true });
      const to = join(dir, 'artifacts', 'locked');
      const run = await callerOf(server)('run_flow', { action: 'test', file, to });
      expect(run.data.verdict).toBe('FAIL');
      expect(run.text).toContain('cleanup is off on this server: it was started with --locked');
      expect(existsSync(mark)).toBe(false);
    });
  });
});
