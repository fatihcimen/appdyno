import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { shownFailure } from '../packages/ops/src/flow/fault-judge.js';
import { SWEEP_MS, sweepSeeded } from './fault-sweep.js';
import { opsOn } from './helpers.js';
import { APP, serial } from './net-probe-android.js';
import { Adb, androidProvider } from './workspace.js';

/**
 * A run's network from files, by the built command line, on the fixture on an emulator (APPDYNO_ANDROID_SERIAL), as the
 * simulator's suite runs it: `--faults` finds the crash seeded on the fixture's own screen for it, and none where the
 * screen says what failed. The fixture's requests reach this Mac's server through appdyno's proxy, by the emulator's
 * own address for this Mac. A dialog the app shows is a failure shown, by its window as a read has it, with no error's
 * words in it.
 */
// a phone has no 10.0.2.2 of this Mac's
describe.skipIf(!serial.startsWith('emulator-'))(
  "a run's network from files, on an emulator",
  () => {
    it(
      'sweeps faults through the seeded screen: the promo’s crash found, the list’s handled ones not flagged',
      () => sweepSeeded(serial, '10.0.2.2'),
      SWEEP_MS,
    );

    it('takes a dialog of the app’s as a failure shown, by its window, whatever its words', async () => {
      vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-dialog-')));
      const o = opsOn(androidProvider(new Adb()), serial, APP);
      try {
        const done = (r: { error?: unknown; text: string }) =>
          expect(r.error ? r.text : '').toBe('');
        done(await o.call('open_link', { url: 'appdyno-fixture://open/dialog', read: 'none' }));
        done(await o.call('tap_screen', { selector: { id: 'open_dialog' } }));
        const s = await o.ctx.session();
        await vi.waitFor(
          async () => {
            const screen = await s.read();
            // its words say no error: the window alone tells it
            expect(screen.list.map((e) => e.whole ?? e.label)).toContain(
              'The basket will be emptied.',
            );
            expect(shownFailure(screen)).toBe('a dialog');
          },
          { timeout: 10_000, interval: 500 },
        );
        done(await o.call('press_key', { key: 'back' }));
      } finally {
        await o.ctx.end();
        o.ctx.close();
        vi.unstubAllEnvs();
      }
    }, 120_000);
  },
);
