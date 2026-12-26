import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceProvider, InputEvent } from '@appdyno/core';
import { IosBarePhone } from '@appdyno/driver-apple';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { checkedOps, opCaller } from '@appdyno/testing/calls.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-bare-refusals-')));
  // a shell that signs for a phone has these set, and with one of them a phone has a runner at hand: not in these cases
  for (const name of [
    'APPDYNO_IOS_TEAM',
    'APPDYNO_IOS_PROFILE',
    'APPDYNO_IOS_KEYCHAIN',
    'APPDYNO_IOS_KEYCHAIN_PASSWORD',
    'APPDYNO_IOS_PRODUCTS',
    'APPDYNO_IOS_DEVICE_PRODUCTS',
  ])
    vi.stubEnv(name, undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

// a made-up id
const PHONE = '00008110-0000000000000002';

/** An iPhone on iOS 27 with no runner at hand, opened as its provider opens one, over a link that does nothing. */
function bare(osVersion = '27.2') {
  const phone = new IosBarePhone(
    PHONE,
    () =>
      Promise.resolve({
        bare: () =>
          Promise.resolve({
            screen: { w: 428, h: 926, density: 3 },
            keyboard: 'en_US@sw=QWERTY;hw=Automatic',
            osVersion,
            model: 'iPhone14,3',
            ended: () => undefined,
            front: () => Promise.resolve('dev.appdyno.fixture'),
            input: (_: InputEvent) => Promise.resolve(),
            freshInput: () => undefined,
            picture: () => Promise.reject(new Error('no picture in this test')),
            elements: () => Promise.resolve([]),
            typedValue: () => Promise.resolve(undefined),
            close: () => undefined,
          }),
      }),
    { osVersion: () => Promise.resolve(osVersion) },
  );
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial: PHONE, state: 'usb', ready: true }]),
    handles: () => true,
    open: () => phone,
  };
  const ctx = new ServerContext(DEFAULT_POLICY, [provider], { app: 'dev.appdyno.fixture' });
  return { call: opCaller(checkedOps(ctx)), phone };
}

describe('an iPhone on iOS 27 with no runner at hand', () => {
  it('is opened with nothing installed, and says so once', async () => {
    const { call, phone } = bare();
    const used = await call('use_device', { device: PHONE });
    expect(used.error, used.text).toBe(false);
    expect(used.text).toContain('driven with nothing installed');
    expect(phone.drive).toBe('bare');
    const again = await call('press_key', { key: 'home', read: 'none' });
    expect(again.text).not.toContain('driven with nothing installed');
    phone.close();
  });

  it.each([
    ['measure_performance', { metric: 'snapshot' }],
    ['measure_performance', { metric: 'launch' }],
    ['record_session', { kind: 'flight', action: 'start' }],
    ['record_session', { kind: 'timeline', action: 'start' }],
  ])('refuses %s %j by its name, with the runner and its command', async (tool, args) => {
    const { call, phone } = bare();
    await call('use_device', { device: PHONE });
    const r = await call(tool as 'measure_performance', args);
    expect(r.error).toBe(true);
    expect(r.text).toContain("needs appdyno's signed runner");
    expect(r.text).toContain('appdyno ios build');
    phone.close();
  });
});
