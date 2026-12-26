import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, describe, it, vi } from 'vitest';
import type { DeviceProvider } from '@appdyno/core';
import { type Adb, emulatorFeatures, setEmulatorFeatures } from '@appdyno/driver-android';
import { deviceFeatures, setDeviceFeatures } from '../src/index.js';

/** An adb with no emulator running. */
const adb = { devices: () => Promise.resolve([]) } as unknown as Adb;
const listed = [{ id: 'Pixel_9', name: 'Pixel_9', state: 'stopped' as const }];
const virtual = {
  kind: 'emulator' as const,
  platform: 'android' as const,
  startable: () => Promise.resolve(listed),
  boot: (id: string) => Promise.resolve(id),
  shutdown: () => Promise.resolve(),
};
vi.mock('../src/providers.js', () => ({
  deviceProviders: (): DeviceProvider[] => [
    {
      list: () => Promise.resolve([]),
      handles: () => true,
      open: () => {
        throw new Error('none is opened');
      },
      virtual: {
        ...virtual,
        features: (id) => emulatorFeatures(adb, id),
        setFeatures: (id, ask) => setEmulatorFeatures(adb, id, ask),
      },
    },
    {
      list: () => Promise.resolve([]),
      handles: () => true,
      open: () => {
        throw new Error('none is opened');
      },
      virtual: {
        ...virtual,
        startable: () => Promise.resolve([{ id: 'far', name: 'Far', state: 'stopped' }]),
      },
    },
  ],
}));

let avds = '';
beforeEach(() => {
  avds = mkdtempSync(join(tmpdir(), 'appdyno-avd-'));
  vi.stubEnv('ANDROID_AVD_HOME', avds);
  mkdirSync(join(avds, 'Pixel_9.avd'));
  writeFileSync(
    join(avds, 'Pixel_9.avd/config.ini'),
    'image.sysdir.1=system-images/android-36/google_apis/arm64-v8a/\nhw.ramSize=2048\n',
  );
});
afterEach(() => vi.unstubAllEnvs());

describe('a program', () => {
  it('reads what a device has off and changes it, by the names the command line takes', async () => {
    const states = (d: Awaited<ReturnType<typeof deviceFeatures>>) =>
      d.features.map((f) => `${f.id} ${f.state}`);
    expect(states(await deviceFeatures('Pixel_9'))).toEqual(['memory on', 'sound on', 'window on']);
    const kept = await setDeviceFeatures('Pixel_9', { keep: ['sound'] });
    expect(kept).toMatchObject({ id: 'Pixel_9', system: 'API 36', running: false });
    expect(states(kept)).toEqual(['memory off', 'sound on', 'window off']);
    expect(states(await setDeviceFeatures('Pixel_9', { on: ['window'], off: ['sound'] }))).toEqual([
      'memory off',
      'sound off',
      'window on',
    ]);
    await setDeviceFeatures('Pixel_9', { undo: true });
    expect(existsSync(join(avds, 'Pixel_9.avd/appdyno-lean'))).toBe(false);
  });

  it('is refused a name no device or no feature has, and a device that has none', async () => {
    await expect(deviceFeatures('Gone')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(setDeviceFeatures('Pixel_9', { off: ['siri'] })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
      hint: 'its features: memory, sound, window',
    });
    await expect(deviceFeatures('Far')).rejects.toMatchObject({ code: 'UNSUPPORTED' });
  });
});
