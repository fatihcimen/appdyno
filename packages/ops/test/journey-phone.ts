import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ActOptions, MeasureSource } from '@appdyno/core';
import type { ActParams } from '@appdyno/protocol';
import { DEFAULT_POLICY, ServerContext } from '../src/index.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { callerOf } from '@appdyno/testing/calls.js';
import { onFakeTime } from '@appdyno/testing/fake-time.js';
import { servedFolder } from '@appdyno/testing/served-folder.js';

export const fresh = () => mkdtempSync(join(tmpdir(), 'appdyno-journey-'));

/**
 * A phone whose tap on "Form" takes `formMs` and any other touch 200 ms, a little apart from one to the next. Its tap on
 * "Form" stops settling for as many times as `formNeverSettles` says, and answers at the tool's 3 s.
 */
class TimedPhone extends FakeDevice {
  formMs = 400;
  formNeverSettles = 0;
  private tick = 0;
  override async act(action: ActParams, opts: ActOptions = {}) {
    const onForm = action.kind === 'tap' && action.y >= 300 && action.y <= 400;
    const moving = onForm && this.formNeverSettles > 0;
    if (moving) this.formNeverSettles--;
    const r = await super.act(action, opts);
    const ms = moving ? 3_000 : (onForm ? this.formMs : 200) + (this.tick++ % 3);
    return { ...r, ...(r.settle && { settle: { ...r.settle, ms, settled: !moving } }) };
  }
}

/** A phone timed as a real one is, in a context of its own: the device, the context, its folders and a caller. */
export function phone(overrides: Partial<MeasureSource> = {}, say?: (line: string) => void) {
  const device = new TimedPhone();
  device.virtual = false;
  Object.defineProperty(device, 'measure', {
    value: {
      ...device.measure,
      buildType: () => Promise.resolve('release'),
      vitals: () => Promise.resolve({ value: {}, raw: '', at: new Date().toISOString() }),
      ...overrides,
    } satisfies MeasureSource,
  });
  const measurements = fresh();
  const perf = fresh();
  const ctx = new ServerContext(
    DEFAULT_POLICY,
    [
      {
        list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
        handles: () => true,
        open: () => device,
      },
    ],
    { device: device.serial, app: 'dev.app', storage: { measurements, perf }, ...(say && { say }) },
  );
  return { device, ctx, measurements, perf, call: callerOf(ctx, onFakeTime) };
}

export const JOURNEY = 'launch\ntap text="Form"\nassert text="Bilgiler"\n';

/** A flow where a tool call reads it. */
export const flowFile = (text = JOURNEY, name = 'checkout.flow') => {
  const file = join(servedFolder(), name);
  writeFileSync(file, text);
  return file;
};
