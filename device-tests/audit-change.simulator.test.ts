import { beforeAll, describe, expect, it } from 'vitest';
import { Simctl, simulatorProvider } from './workspace.js';
import { opsOn, SIM_FIXTURE } from './helpers.js';

/**
 * An audit while the app puts a sheet over its screen, on a simulator (APPDYNO_IOS_UDID), as an app's sheet came back
 * during an audit of 12.5 s (iOS 27.2): the fixture's comes a while after "Choose later", half of what an audit of the
 * still screen took. The answer is of the screen now, or says the screen changed and whose its issues are; a screen
 * that held still has no word of it.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const APP = 'dev.appdyno.fixture';
const ROUNDS = 3;
const CHANGED = /^the screen changed while (a first audit|the audit) ran/m;

describe.skipIf(!udid)('an audit while a sheet comes over the screen, on a simulator', () => {
  const t = opsOn(simulatorProvider(), udid, APP);
  const startOn = (screen: string, env: Record<string, string> = {}) =>
    t.call('launch_app', {
      app: APP,
      restart: true,
      env: { APPDYNO_FIXTURE_SCREEN: screen, ...env },
      read: 'none',
    });
  const audit = async () => {
    const from = Date.now();
    const r = await t.call('check_screen', { check: 'accessibility' });
    return { ...r, ms: Date.now() - from };
  };
  let auditMs = Infinity;

  beforeAll(async () => {
    await new Simctl().install(udid, SIM_FIXTURE);
    return () => t.ctx.close();
  }, 240_000);

  it(`says nothing of a screen that held still, ${String(ROUNDS)} of ${String(ROUNDS)}`, async () => {
    const said: string[] = [];
    for (let i = 0; i < ROUNDS; i++) {
      await startOn('sheet_later');
      await t.call('read_screen', {});
      const r = await audit();
      said.push(`${String(r.ms)} ms: ${r.text.split('\n').slice(0, 2).join(' | ')}`);
      // an audit that could not run says nothing of a change either
      expect(r.error, r.text).toBe(false);
      expect(r.text).not.toMatch(CHANGED);
      // the fastest: a session's first audit took 8.9 s and the next 2.1 s, so half the first came after the audit
      auditMs = Math.min(auditMs, r.ms);
    }
    console.log(said.join('\n'));
  }, 300_000);

  it(`answers for the screen the sheet came over, ${String(ROUNDS)} of ${String(ROUNDS)}`, async () => {
    const later = String(Math.round(auditMs / 2));
    const said: string[] = [];
    for (let i = 0; i < ROUNDS; i++) {
      await startOn('sheet_later', { APPDYNO_FIXTURE_SHEET_LATER_MS: later });
      await t.call('tap_screen', { selector: { text: 'Choose later' }, read: 'none' });
      const r = await audit();
      said.push(`${String(r.ms)} ms: ${r.text.split('\n').slice(0, 2).join(' | ')}`);
      expect(r.text).toMatch(CHANGED);
      const now = await t.call('read_screen', {});
      expect(now.text).toContain('Basic plan');
    }
    console.log(`sheet ${later} ms after the tap\n${said.join('\n')}`);
  }, 300_000);
});
