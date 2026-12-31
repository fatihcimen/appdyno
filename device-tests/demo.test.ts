import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, assert, beforeAll, describe, expect, it } from 'vitest';
import { keepCrashReports, keepSimulatorCrashReports } from './helpers.js';

/**
 * What a person who has just installed appdyno does: `appdyno demo`, and then what the words it prints ask of an agent.
 * All of it by the built command line, on the device APPDYNO_ANDROID_SERIAL or APPDYNO_IOS_UDID names: a session of this
 * process would hold the device against it. The device's language is English, as the shop has its words in Turkish too.
 * The shop is the one `node scripts/build-samples.mjs` built, after `pnpm build`.
 */
const APP = 'dev.appdyno.shop';
const CLI = fileURLToPath(new URL('../packages/appdyno/dist/main.js', import.meta.url));
const FLOW = fileURLToPath(new URL('../docs/examples/shop/flows/checkout.flow', import.meta.url));
const LONG_MS = 300_000;
const ASK =
  /^(Open|On .+, open) dev\.appdyno\.shop, buy three bags of coffee beans, and tell me what breaks\.$/m;

const ANDROID = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const targets = [
  {
    platform: 'android',
    serial: ANDROID,
    keepReports: async () => {
      await keepCrashReports(ANDROID);
    },
    /** What the tap that crashed the shop says of it, and the function its report names. */
    died: /ArrayIndexOutOfBoundsException: length=3; index=3/,
    where: /ShopKt\.discount\(Shop\.kt:\d+\)/,
  },
  {
    platform: 'ios',
    serial: process.env.APPDYNO_IOS_UDID ?? '',
    keepReports: () => {
      keepSimulatorCrashReports('Shop');
    },
    died: /Fatal error: Index out of range/,
    where: /discount\(forQuantity:\)/,
  },
];

for (const { platform, serial, keepReports, died, where } of targets)
  describe.skipIf(!serial)(`the sample app on ${platform}`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-demo-'));
    const env = { ...process.env, APPDYNO_STATE_DIR: join(dir, 'state') };
    const appdyno = (...args: string[]) =>
      new Promise<{ code: number; out: string }>((resolve) => {
        execFile(
          process.execPath,
          [CLI, ...args, '--device', serial],
          { env, cwd: dir, timeout: LONG_MS, maxBuffer: 1 << 24 },
          (e, out, err) =>
            resolve({ code: e ? ((e as { code?: number }).code ?? 1) : 0, out: `${out}${err}` }),
        );
      });
    const done = async (...args: string[]) => {
      const r = await appdyno(...args);
      assert(r.code === 0, `appdyno ${args.join(' ')}, exit ${r.code}\n${r.out}`);
      return r.out;
    };
    const tap = (text: string) => appdyno('tap-screen', '--selector', JSON.stringify({ text }));

    beforeAll(keepReports);
    afterAll(async () => {
      await done('manage-app', 'uninstall', '--app', APP, '--yes');
    });

    it(
      'is installed and opened by one command, which prints what to ask, and once more over itself',
      async () => {
        for (let time = 1; time <= 2; time++) {
          expect(await done('demo')).toMatch(ASK);
          expect(await done('read-screen')).toContain(`foreground: ${APP}`);
        }
      },
      LONG_MS,
    );

    it(
      'dies where three of one product are ordered, and the tap that did it names the crash',
      async () => {
        const since = new Date().toISOString();
        await done('launch-app', '--app', APP, '--restart');
        const add = ['Add to cart', 'Add to cart', 'Add to cart'];
        for (const text of ['Coffee beans', ...add, 'Cart (3)', 'Checkout']) {
          const r = await tap(text);
          assert(r.code === 0, `${text}\n${r.out}`);
        }
        const order = await tap('Place order');
        expect(order.code).toBe(1);
        expect(order.out).toContain('APP_NOT_RUNNING');
        expect(order.out).toMatch(died);
        // the system writes its report a moment after the app is gone
        await expect
          .poll(() => done('read-logs', '--source', 'crashes', '--app', APP, '--since', since), {
            timeout: 30_000,
            interval: 1_000,
          })
          .toMatch(where);
      },
      LONG_MS,
    );

    it(
      "fails its own flow at the order, by the bug's name, until the bug is fixed",
      async () => {
        const r = await appdyno('test', FLOW, '--artifacts', join(dir, 'run'));
        expect(r.code).toBe(1);
        expect(r.out).toMatch(/FAIL checkout\.flow: line 13, step 9/);
        const kept = /^ *(\/.+\/crash\.txt)$/m.exec(r.out)?.[1];
        assert(kept, `no crash kept beside the run:\n${r.out}`);
        expect(readFileSync(kept, 'utf8')).toMatch(where);
      },
      LONG_MS,
    );
  });
