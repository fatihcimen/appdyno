import { tmpdir } from 'node:os';
import { beforeAll, describe, expect, it } from 'vitest';
import { DeviceError } from '@appdyno/protocol';
import { loadRefusals } from '@appdyno/perf';
import { opsOn, runnerPhones } from './helpers.js';
import type { IosPhoneDevice } from './workspace.js';

/**
 * What a phone gives on an app that is not signed for development (APPDYNO_IPHONE_UDID), on Settings: each measure
 * refuses by name, or reads what it can. It opens Settings, so a release's sweep of a person's phone leaves it out.
 */
const udid = process.env.APPDYNO_IPHONE_UDID ?? '';
const SETTINGS = 'com.apple.Preferences';

describe.skipIf(!udid)('measures on an iPhone, on a system app', () => {
  const t = opsOn(runnerPhones(), udid, SETTINGS);
  let d: IosPhoneDevice;

  beforeAll(async () => {
    d = (await t.ctx.session()).device as IosPhoneDevice;
    return async () => {
      await d.terminate(SETTINGS).catch(() => undefined);
      await d.stopAgent();
      t.ctx.close();
    };
  }, 240_000);

  it('why slow: a system app refuses, says why, and the refusal is kept', async () => {
    const r = await t.call('measure_performance', {
      metric: 'launch',
      app: SETTINGS,
      repeats: 1,
      trace: true,
    });
    console.log(r.text);
    expect(r.error).toBe(true);
    expect(r.data.code).toBe('UNSUPPORTED');
    expect(r.text).toMatch(/get-task-allow/);
    const kept = await loadRefusals(t.measurements);
    expect(kept.find((k) => k.measure === 'launch-why')?.reason).toMatch(/get-task-allow/);
  }, 180_000);

  it('leaks: a system app refuses and says what would work', async () => {
    await d.launch(SETTINGS);
    const e = await d.measure.heap(SETTINGS, tmpdir()).catch((x: unknown) => x);
    console.log(e instanceof Error ? `${e.message} / ${String((e as DeviceError).hint)}` : e);
    expect(e).toBeInstanceOf(DeviceError);
    expect((e as DeviceError).code).toBe('UNSUPPORTED');
    expect((e as DeviceError).message).toMatch(/task port/);
    expect((e as DeviceError).hint).toMatch(/signed for development/);
  }, 180_000);

  it('network: a system app is read too, attached with no debugger, or refused at once where the tool finds no process', async () => {
    // on iOS 27.2.1 with Xcode 27.2 the trace tool found no process by Power Profiler, SpringBoard by its name neither,
    // and Settings gives no task port for Leaks to find it by: refused in seconds, where it waited 240 s
    await d.terminate(SETTINGS);
    await d.launch(SETTINGS);
    const began = Date.now();
    const read = await d.measure.network(SETTINGS, 1_000).catch((e: unknown) => e);
    if (read instanceof DeviceError) {
      console.log('network of Settings refused', Date.now() - began, 'ms:', read.message);
      expect(read.code).toBe('UNSUPPORTED');
      expect(read.message).toContain('nor SpringBoard by its name');
      expect(Date.now() - began).toBeLessThan(60_000);
      return;
    }
    const n = (read as Awaited<ReturnType<typeof d.measure.network>>).value;
    console.log('network of Settings', JSON.stringify(n));
    expect(n.rxBytes).toBeGreaterThanOrEqual(0);
    expect(n.windowMs).toBeGreaterThan(0);
  }, 300_000);
});
