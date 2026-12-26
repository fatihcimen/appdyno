import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { IPHONE, IPHONE_FIXTURE, toolCaller } from './helpers.js';
import { Devicectl, IosSimulatorDevice } from './workspace.js';

/**
 * The links and pushes that open the fixture, through the built server over stdio: its scheme and its web link, each
 * with the app not running (cold) and in the background (warm), and a push whose tap opens a link, recorded and
 * replayed. On the emulator or phone APPDYNO_ANDROID_SERIAL names, the simulator APPDYNO_IOS_UDID names and the iPhone
 * APPDYNO_IPHONE_UDID names with APPDYNO_IPHONE_FIXTURE_APP; never a default. A web link of a domain that does not
 * name the app goes where the device sends it, which is read, not assumed.
 */
const APP = 'dev.appdyno.fixture';
const MAIN = fileURLToPath(new URL('../packages/appdyno/dist/main.js', import.meta.url));
const SAFARI = 'com.apple.mobilesafari';
const FORM = 'appdyno-fixture://open/form';
const LIST = 'appdyno-fixture://open/list';
/** The fixture's App Link on Android, of a domain that cannot prove it: its last part names the screen. */
const WEB = 'https://example.com/order';
const LONG_MS = 300_000;

const kinds = [
  { kind: 'android', serial: process.env.APPDYNO_ANDROID_SERIAL ?? '' },
  { kind: 'simulator', serial: process.env.APPDYNO_IOS_UDID ?? '' },
  { kind: 'iphone', serial: IPHONE },
] as const;

describe.each(kinds.filter((k) => k.serial))('links and pushes on $kind', ({ kind, serial }) => {
  let client: Client;
  // the server writes a flow in its state folder
  const stateDir = mkdtempSync(join(tmpdir(), 'appdyno-links-'));
  const raw = toolCaller(() => client);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await raw(name, args);
    expect(r.error ? r.text : '', name).toBe('');
    return r;
  };
  const state = async () => (await call('manage_app', { action: 'state' })).text;
  const shows = (id: string) => call('check_element', { selector: { id }, timeoutMs: 10_000 });
  /** The app not running, then a link: it starts by the link. */
  const cold = async (url: string) => {
    await call('manage_app', { action: 'stop' });
    expect(await state()).toBe(`${APP}: stopped`);
    return call('open_link', { url });
  };
  /** The app behind the home screen, then a link: the same process comes back to it. */
  const warm = async (url: string) => {
    await call('launch_app');
    await call('press_key', { key: 'home' });
    expect(await state()).toBe(`${APP}: running`);
    return call('open_link', { url });
  };

  // a recording a failed case left running refuses the next case's
  afterEach(async ({ task }) => {
    if (task.result?.state === 'fail') await raw('run_flow', { action: 'stop' });
  });

  beforeAll(async () => {
    if (kind === 'iphone') await new Devicectl(serial).install(IPHONE_FIXTURE);
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [MAIN, 'mcp', '--device', serial, '--app', APP, '--allow-devices', `^${serial}$`],
      env: {
        ...(process.env as Record<string, string>),
        APPDYNO_STATE_DIR: stateDir,
      },
      stderr: 'pipe',
    });
    client = new Client({ name: 'links-push-test', version: '0' });
    await client.connect(transport);
    return async () => {
      await client.close();
      if (kind === 'simulator') await new IosSimulatorDevice(serial).stopAgent();
    };
  }, 240_000);

  it(
    "opens a screen by the app's scheme, cold and warm",
    async () => {
      expect((await cold(FORM)).text).toContain('opened');
      await shows('name_input');
      expect((await warm(LIST)).text).toContain('opened');
      await shows('add_button');
    },
    LONG_MS,
  );

  it.runIf(kind === 'android')(
    'opens its App Link in the app, cold and warm, as the domain is not verified',
    async () => {
      const links = await call('open_link', { links: APP });
      expect(links.text).toMatch(/^domain https:\/\/example\.com: (?!verified)\w+$/m);
      expect((await cold(`${WEB}/form`)).text).toContain('opened');
      await shows('name_input');
      expect((await warm(`${WEB}/list`)).text).toContain('opened');
      await shows('add_button');
    },
    LONG_MS,
  );

  it.runIf(kind === 'simulator')(
    'sends a web link of a domain that names no app to Safari, cold and warm',
    async () => {
      for (const open of [cold, warm]) {
        const r = await open(`${WEB}/form`);
        expect(r.text).toContain(`foreground: ${SAFARI}`);
        expect(await state()).not.toContain('foreground');
      }
      await call('manage_app', { action: 'stop', app: SAFARI });
    },
    LONG_MS,
  );

  /**
   * A push that carries a link in its data, and the tap on it: Android's fixture takes a tapped push, with no Firebase;
   * a simulator shows an alert's banner, which a tap on it opens.
   */
  const pushOpens = async (link: string, title: string) => {
    if (kind === 'android') {
      const r = await call('send_push', { type: 'tapped', data: { link } });
      expect(r.text).toContain('as a tapped push, with 1 data key as extras');
      return;
    }
    await call('send_push', { type: 'alert', title, data: { link } });
    await call('tap_screen', { selector: { text: title } });
  };

  it.runIf(kind !== 'iphone')(
    'opens the link a tapped push carries, cold and warm, and a recording of it replays',
    async () => {
      if (kind === 'simulator') {
        // a banner shows only once the app may show notifications: the first time, the system asks
        await call('launch_app');
        await call('open_link', { url: 'appdyno-fixture://open/push' });
        await call('tap_screen', { selector: { id: 'ask_notifications' } });
        const asked = await raw('check_element', {
          selector: { text: 'Would Like to Send You Notifications' },
          timeoutMs: 5_000,
        });
        if (!asked.error) await call('answer_alert', { answer: 'allow' });
      }
      // in the state folder's exports, the one of it a tool writes in for what it makes
      const file = join(stateDir, 'exports', 'pushed.flow');
      mkdirSync(dirname(file), { recursive: true });
      await call('run_flow', { action: 'record' });
      await call('manage_app', { action: 'stop' });
      await pushOpens(FORM, 'Order 42');
      await shows('name_input');
      await call('press_key', { key: 'home' });
      expect(await state()).toBe(`${APP}: running`);
      await pushOpens(LIST, 'Order 43');
      await shows('add_button');
      await call('run_flow', { action: 'stop' });
      await call('run_flow', { action: 'save', file });
      const text = readFileSync(file, 'utf8');
      process.stderr.write(`--- the ${kind} recording of two pushes\n${text}---\n`);
      const type = kind === 'android' ? 'tapped' : 'alert title="Order 4\\d"';
      expect(text).toMatch(new RegExp(`^push ${type} data="?link=${FORM}"?$`, 'm'));
      expect(text).toMatch(new RegExp(`^push ${type} data="?link=${LIST}"?$`, 'm'));
      expect(text).not.toContain('unrecorded');
      const replay = await call('run_flow', { action: 'run', file });
      expect(replay.text).toMatch(/^passed: \d+ steps?$/m);
      await shows('add_button');
    },
    LONG_MS,
  );

  it.runIf(kind === 'iphone')(
    'says which pushes a phone takes, each by APNs once a person sets it up, and a tap only by hand',
    async () => {
      const types = (await call('send_push')).text;
      // types refused for one reason share a line
      expect(types).toMatch(/^alert(, \w+)*: no: .*APNs/m);
      expect(types).toMatch(/^(\w+, )*tapped(, \w+)*: no: /m);
      const r = await raw('send_push', { type: 'alert', title: 'Order 42', data: { link: FORM } });
      expect(r.error).toBe(true);
      expect(r.text).toContain('appdyno push setup apns');
    },
    LONG_MS,
  );
});
