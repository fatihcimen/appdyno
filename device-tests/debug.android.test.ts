import { beforeAll, describe, expect, it } from 'vitest';
import { endSession, opsOn, type Answer } from './helpers.js';
import { androidProvider, pause } from './workspace.js';

/**
 * The stacks of the fixture on an Android device (APPDYNO_ANDROID_SERIAL, its debug build installed), read by the
 * debugger connection of its process: what each thread is in, which call holds the main one, and the app going on.
 */
const serial = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const APP = 'dev.appdyno.fixture';

const said = (r: Answer) => {
  expect(r.error, r.text).toBe(false);
  return r.text;
};

describe.skipIf(!serial)("a debugger on an Android device's app", () => {
  const { ctx, call } = opsOn(androidProvider(), serial, APP);
  const stacks = async () => {
    const at = Date.now();
    const r = await call('debug_app', { action: 'stacks' });
    console.log(`debug_app stacks: ${Date.now() - at} ms`);
    return said(r);
  };

  beforeAll(async () => {
    said(await call('manage_app', { action: 'stop' }));
    said(await call('launch_app', { app: APP }));
    return () => endSession(ctx);
  }, 300_000);

  it('says that a running app waits for input, and lets it run on', async () => {
    const text = await stacks();
    expect(text).toContain('the main thread waits for input: it is not held');
    expect(text).toContain('main\n#0 ');
    expect(said(await call('read_screen'))).toContain('appdyno fixture');
  }, 60_000);

  it('says which call holds the main thread of an app that hangs', async () => {
    // its button sleeps 12 s on the main thread
    const tap = call('tap_screen', { selector: { text: 'Freeze' }, read: 'none' });
    await pause(2_500);
    const text = await stacks();
    expect(text).toMatch(/the main thread is in dev\.appdyno\.fixture\.\S+ MainActivity\.kt:\d+/);
    expect(text).toContain('it is held');
    await tap;
    await pause(12_000);
    // its buttons are drawn in capitals, and read so
    expect(said(await call('read_screen'))).toContain('"FREEZE"');
  }, 90_000);

  it('refuses a breakpoint in words that say what there is', async () => {
    const r = await call('debug_app', { action: 'break', at: 'MainActivity.kt:113' });
    expect(r.data).toMatchObject({ code: 'UNSUPPORTED' });
    expect(r.text).toContain('its stacks');
  }, 60_000);
});
