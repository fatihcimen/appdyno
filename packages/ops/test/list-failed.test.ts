import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  changePool,
  poolDevices,
  type DeviceProvider,
  type ListedDevice,
  type PoolDevice,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { onHost } from '@appdyno/testing/fake-host.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_POLICY, opsFor, poolStatus, ServerContext, textOf } from '../src/index.js';

const provider = (list: DeviceProvider['list'], handles = /./): DeviceProvider => ({
  list,
  handles: (serial) => handles.test(serial),
  open: (serial) => new FakeDevice(serial),
});
const SIMULATOR = /^SIM/;
const has = (...devices: ListedDevice[]) => provider(() => Promise.resolve(devices));
const broken = (message: string, hint: string, handles?: RegExp) =>
  provider(() => Promise.reject(new DeviceError('INTERNAL', message, hint)), handles);

const ADB = "Android devices could not be listed: adb's server did not start";
const ADB_FIX = 'run `adb start-server` in a terminal: it says why';
const SIMCTL = "Simulators could not be listed: Xcode's license is not agreed to";
const SIMCTL_FIX = 'run `sudo xcodebuild -license accept` in a terminal';
const adbDown = broken(ADB, ADB_FIX);
const simctlDown = broken(SIMCTL, SIMCTL_FIX, SIMULATOR);
const emulator = has({ serial: 'emulator-5554', state: 'device', ready: true, model: 'pixel' });
const simulator = provider(
  () => Promise.resolve([{ serial: 'SIM-1', state: 'booted', ready: true, model: 'iPhone' }]),
  SIMULATOR,
);

const list = (...providers: DeviceProvider[]) =>
  onHost('darwin', async () => {
    const op = opsFor(new ServerContext(DEFAULT_POLICY, providers)).list_devices;
    if (!op) throw new Error('no list_devices');
    const { blocks, data } = await op.handler({});
    return {
      said: textOf(blocks),
      serials: (data as { devices: { serial: string }[] }).devices.map((d) => d.serial),
    };
  });
const chosen = (...providers: DeviceProvider[]) =>
  new ServerContext(DEFAULT_POLICY, providers).defaultSerial();

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-failed-')));
});
afterEach(() => vi.unstubAllEnvs());

describe('a driver that could not list its devices', () => {
  it('is no empty list: with both well, none is none', async () => {
    const none = await list(has(), has());
    expect(none).toEqual({ said: 'no device connected, and no simulator booted', serials: [] });
  });

  it("leaves the other's devices listed and drivable, and is said with one thing to do", async () => {
    expect(await list(adbDown, simulator)).toEqual({
      said: `SIM-1 booted iPhone (simulator)\n${ADB} (fix: ${ADB_FIX})`,
      serials: ['SIM-1'],
    });
    expect(await chosen(adbDown, simulator)).toBe('SIM-1');
    expect(await list(emulator, simctlDown)).toEqual({
      said: `emulator-5554 device pixel (emulator)\n${SIMCTL} (fix: ${SIMCTL_FIX})`,
      serials: ['emulator-5554'],
    });
    expect(await chosen(emulator, simctlDown)).toBe('emulator-5554');
  });

  it('is a refusal where nothing else is listed: that no device is there was never read', async () => {
    const refusal = { code: 'INTERNAL', message: ADB, hint: ADB_FIX };
    await expect(list(adbDown, has())).rejects.toMatchObject(refusal);
    await expect(chosen(adbDown, has())).rejects.toMatchObject(refusal);
  });

  it('leaves the devices the server reads for itself to the drivers that could list them', async () => {
    const devices = (...providers: DeviceProvider[]) =>
      new ServerContext(DEFAULT_POLICY, providers).devices();
    expect((await devices(adbDown, simulator)).map((d) => d.serial)).toEqual(['SIM-1']);
    await expect(devices(adbDown, has())).rejects.toMatchObject({
      code: 'INTERNAL',
      message: ADB,
      hint: ADB_FIX,
    });
  });

  it("leaves a listed phone's own reason to list_devices, which says both", async () => {
    const phone = has({ serial: 'R58M', state: 'unauthorized', ready: false });
    await expect(chosen(phone, simctlDown)).rejects.toMatchObject({
      message: 'no connected device this server may drive (appdyno devices)',
    });
  });

  it('is named with each other one where none could list', async () => {
    const both = { message: `${ADB}. ${SIMCTL}`, hint: `${ADB_FIX}; ${SIMCTL_FIX}` };
    await expect(list(adbDown, simctlDown)).rejects.toMatchObject(both);
    await expect(chosen(adbDown, simctlDown)).rejects.toMatchObject(both);
  });

  it('refuses a device by its serial with why, and not as one that is not there', async () => {
    const ctx = new ServerContext(DEFAULT_POLICY, [adbDown, simulator]);
    expect(await ctx.holdings.reach('SIM-1')).toBe('SIM-1');
    await expect(ctx.holdings.reach('emulator-5554')).rejects.toMatchObject({ message: ADB });
    // its own driver listed, and it is not there
    await expect(ctx.holdings.reach('SIM-9')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it("forgets no running instance of the pool, and reads another platform's pool as it stands", async () => {
    const virtual = (platform: 'ios' | 'android') =>
      ({
        platform,
        startable: () => Promise.resolve([]),
        ...(platform === 'ios' && { remove: () => Promise.resolve() }),
      }) as unknown as NonNullable<DeviceProvider['virtual']>;
    const ctx = new ServerContext(DEFAULT_POLICY, [
      { ...adbDown, virtual: virtual('android') },
      { ...provider(() => Promise.resolve([]), SIMULATOR), virtual: virtual('ios') },
    ]);
    const copy: PoolDevice = { serial: 'SIM-2', platform: 'ios', name: 'p-1', from: 'i', made: '' };
    changePool(() => [copy]);
    expect((await poolStatus(ctx)).devices.map((d) => d.state)).toEqual(['stopped']);
    changePool(() => [copy, { ...copy, serial: 'emulator-5554', platform: 'android' }]);
    await expect(poolStatus(ctx)).rejects.toMatchObject({ message: ADB });
    expect(poolDevices().map((d) => d.serial)).toEqual(['SIM-2', 'emulator-5554']);
  });

  it('ends the call where the client gave it up, whatever the other listed', async () => {
    const gone = provider(() => Promise.reject(new DeviceError('CANCELLED', 'given up')));
    await expect(list(gone, simulator)).rejects.toMatchObject({ code: 'CANCELLED' });
  });
});
