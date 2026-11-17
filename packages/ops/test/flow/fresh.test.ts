import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_POLICY, flowFiles, ServerContext } from '../../src/index.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { callerOf, flowsFor, flowHelpers } from './harness.js';

describe("the app as a flow's fresh has it", () => {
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
  const test = async (ctx: ServerContext, o: { iterations?: number } = {}) => {
    const artifacts = join(dir, 'artifacts');
    const lines: string[] = [];
    const r = await flowsFor(ctx).test({
      files: flowFiles([tests]),
      devices: [],
      artifacts,
      junit: join(artifacts, 'j.xml'),
      log: (l) => void lines.push(l),
      ...o,
    });
    return { ...r, said: lines.join('\n') };
  };
  const did = () =>
    device.calls.flatMap((c) =>
      ['launch', 'terminate', 'clearData'].includes(c.name)
        ? [`${c.name} ${String(c.args[0])}`]
        : c.name === 'openUrl'
          ? [String(c.args[0])]
          : [],
    );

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
    const e = await refusal(callerOf(context())('run_flow', { action: 'run', file }));
    expect(e.code).toBe('PERMISSION_REQUIRED');
    expect(e.message).toContain('manage_app clear asks the person first');
    expect(did()).toEqual([]);
    const allowed = new ServerContext(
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
    // from step 2: the setup and the app's fresh start come all the same
    write('a.flow', 'app dev.app', 'fresh clear', 'launch', 'open_link "app://two"');
    await callerOf(allowed)('run_flow', { action: 'run', file, from: 2 });
    expect(did()).toEqual(['clearData dev.app', 'app://two']);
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
});
