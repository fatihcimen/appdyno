import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';
import { Adb, androidProvider } from './workspace.js';
import { opsOn, quietHost } from './helpers.js';

/**
 * A journey the gate could not decide for want of samples on its own side is measured again on the device, once, and
 * decided on both goes pooled; one asked not to be stays undecided. No load is made for it: a step made slower by a
 * known cost, measured three times against a baseline of three runs of five, is a change too few samples cannot call,
 * a cause more samples cure, as a loaded Mac is. The host's load is printed beside each answer: on a loaded Mac an
 * emulator's runs are kept out of the baseline, and the test cannot begin. APPDYNO_ANDROID_SERIAL.
 */
const APP = 'dev.appdyno.fixture';
const serial = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const run = promisify(execFile);
const INJECT_MS = 700;
const dir = mkdtempSync(join(tmpdir(), 'appdyno-journey-remeasure-'));
const file = join(dir, 'remeasure.flow');
const scenario = 'journey-again-android';
const delayed = (more: string) =>
  run('adb', ['-s', serial, 'shell', `run-as ${APP} sh -c '${more}'`]);

describe.skipIf(!serial)('a journey measured again on android', () => {
  const ops = opsOn(androidProvider(new Adb(), {}), serial, APP);
  afterAll(async () => {
    await delayed('rm -f files/delayed_ms');
    ops.ctx.close();
  });
  const measured = async (args: Record<string, unknown>) => {
    const r = await ops.call('run_flow', { action: 'run', file, scenario, ...args });
    const [load] = loadavg();
    console.log(`${r.text}\nhost load ${(load ?? 0).toFixed(1)} on ${cpus().length} cores`);
    expect(r.error, r.text).toBe(false);
    return r;
  };

  it('measures a slower run short of samples again once, and calls it on both goes pooled', async () => {
    writeFileSync(
      file,
      `app ${APP}\nstop\nlaunch as=start\ntap text="Delayed" as=delayed.screen\ntap id=load as=delayed.load\nassert text="Result 1" as=delayed.shown\n`,
    );
    await delayed('rm -f files/delayed_ms');
    // fifteen samples kept: a run measured on a busy Mac is not added, and is measured again
    for (let tries = 0; tries < 8; tries++) {
      await quietHost();
      await measured({ iterations: 5 });
      const b = await ops.call('compare_performance', { action: 'baseline', scenario });
      console.log(b.text);
      if (b.data.exitCode === 0) break;
    }
    await delayed(`mkdir -p files; echo ${INJECT_MS} > files/delayed_ms`);
    const once = await measured({ iterations: 3, remeasure: 0 });
    expect(once.data.journey).toMatchObject({ outcome: 'inconclusive' });
    expect(once.data.journey?.reasons).toContainEqual(
      expect.stringMatching(/^few-samples journey\.delayed\.load\.ms .*: 3 against 15 samples/),
    );
    expect(once.data.journey).not.toHaveProperty('goes');
    const again = await measured({ iterations: 3 });
    expect(again.data.journey?.goes).toBe(2);
    expect(again.data.journey?.remeasured).toMatch(/^measured again once in \d+ s: /);
    // pooled, six samples against fifteen call it
    expect(again.data.journey?.reasons).not.toContainEqual(
      expect.stringMatching(/^few-samples journey\.delayed\.load\.ms/),
    );
    expect(again.data.journey?.reasons).toContainEqual(
      expect.stringMatching(/^regression journey\.delayed\.load\.ms /),
    );
    // five measured runs, one of them twice, each a warm-up and its iterations
  }, 900_000);
});
