import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { must, type Device, type DeviceProvider, type InputEvent } from '@appdyno/core';
import { IosBarePhone } from '@appdyno/driver-apple';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { checkedOps, opCaller } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';

// claims of their own: another test's devices are not this one's
beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-bare-held-')));
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const PHONE = '00008110-0000000000000001';

/** A selected device and an iPhone driven with nothing installed, over a link that writes down its input. */
function devices() {
  const sent: InputEvent[] = [];
  const phone = new IosBarePhone(PHONE, () =>
    Promise.resolve({
      bare: () =>
        Promise.resolve({
          screen: { w: 428, h: 926, density: 3 },
          keyboard: 'tr_TR@sw=Turkish-Q;hw=Automatic',
          osVersion: '27.2',
          model: 'iPhone14,3',
          ended: () => undefined,
          front: () => Promise.resolve('dev.appdyno.fixture'),
          input: (e: InputEvent) => {
            sent.push(e);
            return Promise.resolve();
          },
          freshInput: () => undefined,
          picture: () => Promise.reject(new Error('no picture in this test')),
          elements: () => Promise.resolve([]),
          typedValue: () => Promise.resolve(undefined),
          close: () => undefined,
        }),
    }),
  );
  const other = new FakeDevice('A');
  const opened = new Map<string, Device>([
    ['A', other],
    [PHONE, phone],
  ]);
  const provider: DeviceProvider = {
    list: () =>
      Promise.resolve(
        [...opened.keys()].map((serial) => ({ serial, state: 'device', ready: true })),
      ),
    handles: () => true,
    open: (serial) => must(opened.get(serial), serial),
  };
  const ctx = new ServerContext(DEFAULT_POLICY, [provider], {});
  return { call: opCaller(checkedOps(ctx)), sent, other, phone };
}

describe('an iPhone driven with nothing installed, held beside another device', () => {
  it('is held by a name, and a call that names it acts on it alone', async () => {
    const { call, sent, other, phone } = devices();
    await call('use_device', { device: 'A' });
    const held = await call('use_device', { device: PHONE, as: 'phone' });
    expect(held.error, held.text).toBe(false);
    expect(held.text).toContain('held');
    const r = await call('press_key', { key: 'home', device: 'phone', read: 'none' });
    expect(r.error, r.text).toBe(false);
    expect(sent).toEqual([{ kind: 'button', name: 'home' }]);
    expect(other.calls.some((c) => c.name === 'act' || c.name === 'key')).toBe(false);
    // its serial names it as well as its name
    const again = await call('press_key', { key: 'home', device: PHONE, read: 'none' });
    expect(again.error, again.text).toBe(false);
    expect(sent).toHaveLength(2);
    phone.close();
  });

  it("refuses by the runner's name what only the runner does, on the device the call named", async () => {
    const { call, phone } = devices();
    await call('use_device', { device: 'A' });
    await call('use_device', { device: PHONE, as: 'phone' });
    const r = await call('set_device', {
      name: 'orientation',
      value: 'landscape_left',
      device: 'phone',
      read: 'none',
    });
    expect(r.error).toBe(true);
    expect(r.text).toContain('appdyno ios build');
    phone.close();
  });
});
