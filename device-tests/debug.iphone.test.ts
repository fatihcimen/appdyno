import { beforeAll, describe, expect, it } from 'vitest';
import { endSession, IPHONE, onIphone, shownRef, type Answer, type Call } from './helpers.js';

/**
 * A debugger on the fixture of our own iPhone (APPDYNO_IPHONE_UDID, the fixture from APPDYNO_IPHONE_FIXTURE_APP, signed
 * for development), by the phone's own debug service: where the app is, a stop under a tap, and the app going on.
 */
const APP = 'dev.appdyno.fixture';

const said = (r: Answer) => {
  expect(r.error, r.text).toBe(false);
  return r.text;
};

describe.runIf(IPHONE)("a debugger on an iPhone's app", () => {
  let call: Call;
  const debug = async (action: string, args: Record<string, unknown> = {}) => {
    const at = Date.now();
    const r = await call('debug_app', { action, ...args });
    console.log(`debug_app ${action}: ${Date.now() - at} ms`);
    return r;
  };

  beforeAll(async () => {
    const phone = await onIphone(APP);
    call = phone.call;
    said(await call('launch_app', { app: APP }));
    return async () => {
      await call('debug_app', { action: 'detach' });
      await call('open_link', { url: 'appdyno-fixture://cost/stall/0', read: 'none' });
      await call('manage_app', { action: 'stop' });
      await endSession(phone.ctx);
    };
  }, 300_000);

  it('says where a running app is, and lets it run on', async () => {
    const text = said(await debug('stacks'));
    expect(text).toContain('the main thread waits for input');
    expect(text).toContain('main\n#0 ');
    said(await call('read_screen'));
  }, 240_000);

  it('stops at a line under a tap, reads its value, and lets the app go', async () => {
    said(await call('open_link', { url: 'appdyno-fixture://cost/stall/7', read: 'none' }));
    said(await call('open_link', { url: 'appdyno-fixture://open/stall' }));
    const light = shownRef(said(await call('read_screen')), 'Light');
    said(await debug('break', { at: 'StallScreen.swift:9' }));
    const tap = said(await call('tap_screen', { ref: light }));
    expect(tap).toContain('knownCost() StallScreen.swift:9');
    expect(tap).toContain('ms: Double = 7');
    expect((await call('read_screen')).data).toMatchObject({ code: 'APP_STOPPED' });
    expect(said(await debug('evaluate', { expression: 'ms * 2' }))).toContain('= 14');
    said(await debug('detach'));
    expect(said(await call('read_screen'))).toContain('Taps: ');
  }, 300_000);
});
