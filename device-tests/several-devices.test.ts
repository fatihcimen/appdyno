import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import type { RunRecord } from '@appdyno/flows';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { toolCaller } from './helpers.js';
import { untilWithin } from './until.js';
import { IosPhoneDevice, IosSimulatorDevice, safeName } from './workspace.js';

/**
 * One agent's session on two devices at once, by the built MCP server over stdio as a client starts it, in a state
 * folder of its own: APPDYNO_SEVERAL=<iOS id>,<Android serial> names them, each with the fixture installed, held as ios
 * and android; never a default. On a simulator and an Android device, one run_steps call launches the fixture on both
 * and answers both screens; a tap on one and a check on the other pass in one call, 20 times; a flow file tested on
 * both gives one verdict, a line a device and one page, and replayed on both, a line a device; the session's end frees
 * both claims and puts back what it changed on each. Where the iOS id is an iPhone's, the launch on both alone runs, of
 * each phone's own Settings, which a person's phone has with nothing installed, stopped after, and nothing else on
 * either is changed but by the iOS runner, where appdyno installs it.
 */
const APP = 'dev.appdyno.fixture';
const MAIN = fileURLToPath(new URL('../packages/appdyno/dist/main.js', import.meta.url));
const [IOS = '', ANDROID = ''] = process.env.APPDYNO_SEVERAL?.split(',') ?? [];
const ON_IPHONE = /^[0-9A-F]{8}-[0-9A-F]{16}$/i.test(IOS);
const SIMULATOR = ON_IPHONE ? '' : IOS;
const IPHONE = ON_IPHONE ? IOS : '';
const TIMES = 20;
/** The app each runs: the fixture on a simulator and an emulator, each phone's own Settings on the phones. */
const ON_SIMULATORS = { ios: APP, android: APP };
const ON_PHONES = { ios: 'com.apple.Preferences', android: 'com.android.settings' };
type Apps = typeof ON_SIMULATORS;

/** A server that may drive these two devices and their two apps alone, its state in a folder of its own. */
function serverOn(ios: string, apps: Apps) {
  const state = mkdtempSync(join(tmpdir(), 'appdyno-several-'));
  const client = new Client({ name: 'several-test', version: '0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      ...[MAIN, 'mcp', '--allow-devices', `^(${ios}|${ANDROID})$`],
      ...['--allow-apps', `${apps.ios},${apps.android}`],
    ],
    env: { ...(process.env as Record<string, string>), APPDYNO_STATE_DIR: state },
    stderr: 'pipe',
  });
  return { state, client, transport, apps, call: toolCaller(() => client) };
}

/** Both devices held, the iOS one as ios and selected, the Android one as android beside it, each with its app. */
async function holdBoth(s: ReturnType<typeof serverOn>, ios: string) {
  await s.client.connect(s.transport);
  for (const [device, as] of [
    [ios, 'ios'],
    [ANDROID, 'android'],
  ] as const) {
    const held = await s.call('use_device', { device, as, app: s.apps[as] });
    expect(held.error, held.text).toBe(false);
  }
}

/** One call that launches each device's app on both and answers both screens, each under its name. */
async function launchOnBoth({ call, apps }: ReturnType<typeof serverOn>) {
  for (const device of ['ios', 'android'])
    expect((await call('manage_app', { action: 'stop', device })).error).toBe(false);
  const r = await call('run_steps', {
    steps: [
      { tool: 'launch_app', device: 'ios' },
      { tool: 'launch_app', device: 'android' },
    ],
    read: 'full',
  });
  expect(r.error, r.text).toBe(false);
  const lines = r.text.split('\n');
  expect(lines.filter((l) => /^\d\. /.test(l)).map((l) => l.split(':')[0])).toEqual([
    '1. ios',
    '2. android',
  ]);
  // each device's screen, once, as it stood after its step
  for (const app of [apps.ios, apps.android])
    expect(r.text.split(`foreground: ${app}`), r.text).toHaveLength(app === APP ? 3 : 2);
  return r;
}

describe.skipIf(!SIMULATOR || !ANDROID)('one session on a simulator and an Android device', () => {
  const s = serverOn(SIMULATOR, ON_SIMULATORS);
  // in the state folder's for what a test run makes, where a tool call may read and write
  const tests = join(s.state, 'appdyno-test');
  mkdirSync(tests);
  const flows = mkdtempSync(join(tests, 'flows-'));
  const darkOf = {
    ios: () =>
      execFileSync('xcrun', ['simctl', 'ui', SIMULATOR, 'appearance'], { encoding: 'utf8' }).trim(),
    android: () =>
      execFileSync('adb', ['-s', ANDROID, 'shell', 'cmd', 'uimode', 'night'], {
        encoding: 'utf8',
      }).trim(),
  };

  beforeAll(() => holdBoth(s, SIMULATOR), 300_000);
  afterAll(async () => {
    await s.client.close().catch(() => undefined);
    // the iOS runner does not stay on a shared simulator after the run
    await new IosSimulatorDevice(SIMULATOR).stopAgent();
  });

  it('launches the fixture on both in one run_steps call and answers both screens', async () => {
    await launchOnBoth(s);
  }, 300_000);

  it(`passes a tap on one and a check on the other in one call, ${String(TIMES)} of ${String(TIMES)}`, async () => {
    for (const device of ['ios', 'android'])
      expect(
        (await s.call('open_link', { url: 'appdyno-fixture://open/form', device })).error,
      ).toBe(false);
    const took: number[] = [];
    for (let i = 0; i < TIMES; i++) {
      const t0 = Date.now();
      const r = await s.call('run_steps', {
        steps: [
          { tool: 'tap_screen', selector: { id: 'submit' }, device: 'ios' },
          {
            tool: 'check_element',
            selector: { id: 'name_input' },
            check: 'exists',
            device: 'android',
          },
        ],
        read: 'none',
      });
      took.push(Date.now() - t0);
      expect(r.error, `call ${String(i + 1)}: ${r.text}`).toBe(false);
      expect(r.text).toMatch(/^1\. ios: tapped /m);
      expect(r.text).toMatch(/^2\. android: check passed/m);
    }
    console.log(`a tap and a check on two devices, ${String(TIMES)} calls: ${took.join(', ')} ms`);
  }, 600_000);

  it('tests a flow file on both to one verdict, a line a device and one page', async () => {
    const file = join(flows, 'form.flow');
    writeFileSync(
      file,
      [
        `app ${APP}`,
        'open_link "appdyno-fixture://open/form"',
        'type "Grace" id=name_input replace',
        'tap id=submit',
        'assert id=result check=text equals="Sent: Grace"',
        '',
      ].join('\n'),
    );
    const to = join(flows, 'run');
    const r = await s.call('run_flow', {
      action: 'test',
      file: flows,
      to,
      devices: ['ios', 'android'],
    });
    const [verdict, ios, android] = r.text.split('\n');
    expect(verdict, r.text).toMatch(/^PASS: 2 passed, 0 flaky, 0 failed on 2 devices in \d+s$/);
    expect([ios, android]).toEqual([
      `ios (${SIMULATOR}): PASS: 1 passed, 0 flaky, 0 failed`,
      `android (${ANDROID}): PASS: 1 passed, 0 flaky, 0 failed`,
    ]);
    expect(existsSync(join(to, 'index.html'))).toBe(true);
    const record = JSON.parse(readFileSync(join(to, 'run.json'), 'utf8')) as RunRecord;
    expect(record.devices.map((d) => d.serial).sort()).toEqual([SIMULATOR, ANDROID].sort());
    const replayed = await s.call('run_flow', { action: 'run', file, devices: ['ios', 'android'] });
    expect(replayed.text.split('\n')).toEqual([
      'passed on 2 devices',
      'ios (' + SIMULATOR + '): passed: 4 steps',
      'android (' + ANDROID + '): passed: 4 steps',
    ]);
    // the selected device stays the one a call that names none acts on
    expect((await s.call('list_devices', { selected: true })).text).toContain(SIMULATOR);
  }, 600_000);

  it("marks both claims with their names, and frees both and puts back what it changed on each at the session's end", async () => {
    const was = { ios: darkOf.ios(), android: darkOf.android() };
    const claim = (serial: string) => join(s.state, 'claims', `${safeName(serial)}.json`);
    // each says the name it is held by, and the selected one that it is, for the hub to mark it with
    const marks = [SIMULATOR, ANDROID].map((serial) => {
      const held = JSON.parse(readFileSync(claim(serial), 'utf8')) as {
        as?: string;
        selected?: true;
      };
      return [held.as, held.selected];
    });
    expect(marks).toEqual([
      ['ios', true],
      ['android', undefined],
    ]);
    for (const device of ['ios', 'android']) {
      const r = await s.call('set_device', { name: 'dark_mode', value: 'on', device });
      expect(r.error, r.text).toBe(false);
    }
    expect([darkOf.ios(), darkOf.android()]).toEqual(['dark', 'Night mode: yes']);
    await s.client.close();
    await untilWithin(60_000)(
      'both claims let go',
      () => !existsSync(claim(SIMULATOR)) && !existsSync(claim(ANDROID)),
    );
    expect({ ios: darkOf.ios(), android: darkOf.android() }).toEqual(was);
  }, 300_000);
});

describe.skipIf(!IPHONE || !ANDROID)('one session on an iPhone and an Android phone', () => {
  const s = serverOn(IPHONE, ON_PHONES);
  beforeAll(() => holdBoth(s, IPHONE), 300_000);
  afterAll(async () => {
    await s.client.close().catch(() => undefined);
    // the runner does not stay on a shared phone after the run
    await new IosPhoneDevice(IPHONE).stopAgent();
  });

  it("launches each phone's Settings in one run_steps call and answers both screens", async () => {
    await launchOnBoth(s);
    for (const device of ['ios', 'android'])
      expect((await s.call('manage_app', { action: 'stop', device })).error).toBe(false);
  }, 300_000);
});
