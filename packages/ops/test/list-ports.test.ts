import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DeviceProvider } from '@appdyno/core';
import { checkedOps, opCaller } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { DEFAULT_POLICY, ServerContext } from '../src/index.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-ports-')));
});
afterEach(() => {
  vi.unstubAllEnvs();
});

it('lists a phone on a cable with the USB port adb names, and one by Wi-Fi with none', async () => {
  const provider: DeviceProvider = {
    list: () =>
      Promise.resolve([
        { serial: 'R58M', state: 'device', ready: true, link: 'USB', port: 'usb:1-1' },
        { serial: '192.168.1.5:5555', state: 'device', ready: true, link: 'Wi-Fi' },
      ]),
    handles: () => true,
    open: (serial) => new FakeDevice(serial),
  };
  const call = opCaller(checkedOps(new ServerContext(DEFAULT_POLICY, [provider])));
  const listed = await call('list_devices');
  // a Linux host adds its line on iOS
  expect(listed.text.split('\n').filter((l) => !l.startsWith('iOS devices need a Mac'))).toEqual([
    'R58M device  (phone on usb:1-1)',
    '192.168.1.5:5555 device  (phone)',
  ]);
  expect(listed.data.devices.map((d) => d.port)).toEqual(['usb:1-1', undefined]);
});
