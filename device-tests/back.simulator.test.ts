import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { opsOn, SIM_FIXTURE } from './helpers.js';
import { Simctl, simulatorProvider } from './workspace.js';

/**
 * `press_key back` on our own simulator (APPDYNO_IOS_UDID, never a default), in the fixture's SwiftUI navigation stack:
 * a screen pushed on it goes back by its navigation bar's own back button, which the answer names by the bar, three
 * times; on the first screen, which has none, it is refused as before.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const APP = 'dev.appdyno.fixture';
const REPEATS = 3;

describe.skipIf(!udid)('back on an iOS simulator, by the navigation bar', () => {
  let o: ReturnType<typeof opsOn>;
  beforeAll(async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-back-')));
    await new Simctl().install(udid, SIM_FIXTURE);
    o = opsOn(simulatorProvider(), udid, APP);
  }, 300_000);
  afterAll(() => {
    o.ctx.close();
    vi.unstubAllEnvs();
  });

  it(
    'pops a pushed screen by its back button, named by its bar',
    { timeout: 240_000 },
    async () => {
      for (let i = 0; i < REPEATS; i++) {
        const opened = await o.call('open_link', {
          url: 'appdyno-fixture://open/list',
          read: 'none',
        });
        expect(opened.error, opened.text).toBe(false);
        const r = await o.call('press_key', { key: 'back', read: 'full' });
        expect(r.error, r.text).toBe(false);
        expect(r.text).toMatch(/\nback: the back button "[^"]*" of the navigation bar/);
        expect(r.text).not.toContain('_Tt');
        // the first screen's own list of screens
        expect(r.text).toMatch(/"Form"/);
      }
    },
  );

  it('is refused on the first screen, which has no back button', { timeout: 120_000 }, async () => {
    // at once after the back before it: the bar of the screen gone stays in the read a moment, hidden
    const r = await o.call('press_key', { key: 'back' });
    expect(r.error, r.text).toBe(true);
    expect(r.text).toContain('UNSUPPORTED: no back key on iOS');
  });
});
