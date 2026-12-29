import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { beforeAll, describe, expect, it } from 'vitest';
import { IPHONE as udid, IPHONE_FIXTURE, shownRef, toolCaller } from './helpers.js';
import { Devicectl, IosPhoneDevice } from './workspace.js';

/**
 * The built MCP server over stdio on a real iPhone (APPDYNO_IPHONE_UDID), as a client starts it, on the fixture
 * (APPDYNO_IPHONE_FIXTURE_APP): read, open a screen, type, screenshot. It was on Settings, whose first screen is its
 * person's name and account.
 */
const APP = 'dev.appdyno.fixture';
const MAIN = fileURLToPath(new URL('../packages/appdyno/dist/main.js', import.meta.url));

describe.skipIf(!udid)('appdyno mcp over stdio (iPhone)', () => {
  let client: Client;
  const call = toolCaller(() => client);
  const ref = shownRef;

  beforeAll(async () => {
    await new Devicectl(udid).install(IPHONE_FIXTURE);
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [
        MAIN,
        'mcp',
        '--device',
        udid,
        '--app',
        APP,
        '--allow-devices',
        `^${udid}$`,
        '--allow-apps',
        APP,
      ],
      env: process.env as Record<string, string>,
      stderr: 'pipe',
    });
    client = new Client({ name: 'stdio-test', version: '0' });
    await client.connect(transport);
    return async () => {
      await call('manage_app', { action: 'stop' }).catch(() => undefined);
      await client.close();
      // the runner does not stay on a shared phone after the run
      await new IosPhoneDevice(udid).stopAgent();
    };
  });

  it('lists the phone and drives the fixture: launch, read, tap by ref, type, screenshot', async () => {
    expect((await call('list_devices')).text).toContain(`${udid} usb iPhone`);
    // a known start: a launch brings a running app back on whatever screen another suite left it
    expect((await call('manage_app', { action: 'stop' })).error).toBe(false);
    expect((await call('launch_app')).error).toBe(false);
    const home = await call('read_screen');
    expect(home.text).toContain(`foreground: ${APP}`);
    const tapped = await call('tap_screen', { ref: ref(home.text, 'Form') });
    expect(tapped.text).toMatch(/^tapped @[\w-]+ "Form"/);
    expect(tapped.text).toContain('Your name');
    const typed = await call('type_text', {
      ref: ref(tapped.text, 'Your name'),
      text: 'Ada',
      replace: true,
    });
    expect(typed.text).toMatch(/^typed/);
    // the next field at once: on an iPhone Duo held open the form moves 0.4 s after a text went in, a tap fell between
    // two fields, and the text went into the one before
    const next = await call('type_text', {
      ref: ref(tapped.text, 'Phone'),
      text: '555',
      replace: true,
    });
    expect(next.text).toContain('"Phone" ="555"');
    expect((await call('read_screen')).text).toContain('Ada');
    const shot = await call('take_screenshot');
    expect(shot.content.map((c) => c.type)).toEqual(['text', 'image']);
  }, 300_000);

  it('reads the home screen, which iOS 27.3 has its Siri app over', async () => {
    expect((await call('press_key', { key: 'home', read: 'none' })).error).toBe(false);
    // the name alone: what stands on a person's home screen goes into no log
    const front = async () =>
      /foreground: (\S+)/.exec((await call('read_screen')).text)?.[1] ?? 'no app';
    await expect.poll(front, { timeout: 5_000 }).toBe('com.apple.springboard');
  }, 60_000);
});
