import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { shownFailure } from '../packages/ops/src/flow/fault-judge.js';
import { SWEEP_MS, sweepSeeded } from './fault-sweep.js';
import { opsOn } from './helpers.js';
import { APP, serial, server } from './net-probe-android.js';
import { Adb, androidProvider } from './workspace.js';

/**
 * A run's network from files, by the built command line, on the fixture on an emulator (APPDYNO_ANDROID_SERIAL), as the
 * simulator's suite runs it: `--faults` finds the crash seeded on the fixture's own screen for it, and none where the
 * screen says what failed. The fixture's requests reach this Mac's server through appdyno's proxy, by the emulator's
 * own address for this Mac. A dialog the app shows is a failure shown, by its window as a read has it, with no error's
 * words in it. An app a crash ended under a probe capture, launched again with nothing stopping it first, has the probe
 * in it again, whether the system kept the crashed process for its dialog or started the app again by itself.
 */
/** The suite's state, one for its calls in this process: a context of another state starts an agent of its own. */
const STATE = mkdtempSync(join(tmpdir(), 'appdyno-runs-'));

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
      vi.stubEnv('APPDYNO_STATE_DIR', STATE);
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

    it('keeps the probe in the app a crash ended and a launch started again: the capture sees its next request', async () => {
      // the server's JSON has no promo, so the seeded screen's promo ends the app, as a fault's would
      const web = await server('crash');
      vi.stubEnv('APPDYNO_STATE_DIR', STATE);
      const adb = new Adb();
      const o = opsOn(androidProvider(adb), serial, APP);
      const ok = async (name: Parameters<typeof o.call>[0], args: Record<string, unknown> = {}) => {
        const r = await o.call(name, args);
        expect(r.error ? r.text : '').toBe('');
        return r;
      };
      const pid = async () => (await adb.exec(serial, `pidof ${APP}`)).trim();
      const promos = () => web.seen.filter((r) => r.endsWith('/promo')).length;
      const load = async () => {
        await ok('open_link', { url: 'appdyno-fixture://open/faults' });
        await ok('type_text', {
          selector: { id: 'faults_base' },
          text: `http://10.0.2.2:${String(web.port)}`,
          replace: true,
        });
        // the tap may meet the crash it set off
        await o.call('tap_screen', { selector: { id: 'faults_load' } });
      };
      try {
        await ok('launch_app');
        await ok('capture_network', { action: 'start', via: 'probe' });
        const probed = await pid();
        await load();
        await vi.waitFor(() => expect(promos()).toBe(1), { timeout: 15_000, interval: 250 });
        // the crash: its process kept for the dialog, another the system started by itself, or none
        const device = (await o.ctx.session()).device;
        const kept = async () => (await device.appCrashing?.(APP)) === true;
        await vi.waitFor(
          async () => expect((await kept()) || (await pid()) !== probed).toBe(true),
          {
            timeout: 10_000,
            interval: 250,
          },
        );
        process.stderr.write(
          `--- after the crash: kept for its dialog ${String(await kept())}, process ${probed} then ${(await pid()) || 'none'}\n`,
        );
        // no stop before it, as a flow's launch after a crash has none
        await ok('launch_app');
        await load();
        await vi.waitFor(() => expect(promos()).toBe(2), { timeout: 15_000, interval: 250 });
        // the list's request of each load, as the capture logged them: the second only through the probe started again
        const lists = async () =>
          ((await ok('capture_network', { action: 'read' })).data.entries ?? []).filter((e) =>
            e.url?.endsWith('/list'),
          ).length;
        await vi.waitFor(async () => expect(await lists()).toBe(2), {
          timeout: 10_000,
          interval: 500,
        });
      } finally {
        await o.call('capture_network', { action: 'stop' });
        // and the dialog the crash may have left, with the app
        await adb.exec(serial, `am force-stop ${APP}`);
        await o.ctx.end();
        o.ctx.close();
        web.close();
        vi.unstubAllEnvs();
      }
    }, 180_000);
  },
);
