import { describe, expect, it } from 'vitest';
import { iphoneProvider } from '../src/phone-provider.js';
import { DeviceError } from '@appdyno/protocol';
import { listedOrNone, simulatorProvider } from '../src/provider.js';
import { newestRuntimeOf } from '../src/simctl.js';
import { xcodeNotReady } from '../src/xcode-said.js';

const udid = '75505767-61E2-40F2-8FC6-8AFE20EE25C9';
const phone = '00001234-0123456789ABCDEF';
const watch = '75505767-61E2-40F2-8FC6-8AFE20EE25CA';
const RUNTIMES = 'com.apple.CoreSimulator.SimRuntime.';

describe('the simulator provider', () => {
  it('lists booted simulators, and has nothing that blocks one', async () => {
    const p = simulatorProvider(() =>
      Promise.resolve([
        { udid, name: 'appdyno-iphone', state: 'Booted', runtime: 'iOS-27-0' },
        { udid: watch, name: 'appdyno-watch', state: 'Booted', runtime: `${RUNTIMES}watchOS-27-2` },
      ]),
    );
    expect(await p.list()).toEqual([
      {
        serial: udid,
        state: 'booted',
        ready: true,
        model: 'iOS simulator appdyno-iphone',
        name: 'appdyno-iphone',
      },
      {
        serial: watch,
        state: 'booted',
        ready: true,
        model: 'watchOS simulator appdyno-watch',
        name: 'appdyno-watch',
      },
    ]);
    expect(p).not.toHaveProperty('need');
  });

  it("takes simulator ids, and none of an iPhone's or adb's, as the iPhone provider takes none of its", () => {
    const simulators = simulatorProvider(() => Promise.resolve([]));
    const phones = iphoneProvider({ phones: () => Promise.resolve([]) });
    const serials = [udid, phone, 'a'.repeat(40), 'emulator-5554', 'EXAMPLE0SERIAL00'];
    expect(serials.filter((s) => simulators.handles(s))).toEqual([udid]);
    expect(serials.filter((s) => phones.handles(s))).toEqual([phone, 'a'.repeat(40)]);
  });
});

describe('simulators that cannot be listed', () => {
  const failing = (e: Error) => listedOrNone(() => Promise.reject(e));
  const said = (line: string) => xcodeNotReady(line) ?? new DeviceError('INTERNAL', line);

  it('are none on a Mac set up for Android alone, which has no Xcode', async () => {
    expect(await failing(said('xcrun: error: unable to find utility "simctl"'))()).toEqual([]);
  });

  it('are said where Xcode is there and cannot answer, with what to do', async () => {
    await expect(
      simulatorProvider(failing(said('You have not agreed to the Xcode license'))).list(),
    ).rejects.toMatchObject({
      message: "Simulators could not be listed: Xcode's license is not agreed to",
      hint: 'run `sudo xcodebuild -license accept` in a terminal, or open Xcode once and agree',
    });
    const raw =
      'simctl list: CoreSimulatorService connection became invalid.\nSimulator services will no longer be available.';
    await expect(
      simulatorProvider(failing(new DeviceError('INTERNAL', raw))).list(),
    ).rejects.toMatchObject({
      message: 'Simulators could not be listed: CoreSimulatorService connection became invalid',
      hint: 'run `xcrun simctl list devices` in a terminal: it says why',
    });
  });
});

describe('iPhones that cannot be listed', () => {
  it('are said, and not read as none on a cable', async () => {
    const gone = new DeviceError('DEVICE_GONE', 'the USB multiplexer is not reachable: EPERM');
    const phones = iphoneProvider({ phones: () => Promise.reject(gone) });
    await expect(phones.list()).rejects.toMatchObject({
      code: 'DEVICE_GONE',
      message: 'iPhones could not be listed: the USB multiplexer is not reachable: EPERM',
      hint: 'restart this Mac: its USB service lists the iPhones on a cable',
    });
  });

  it('are each still asked what stands in their way', async () => {
    const listed = { connectionProperties: { pairingState: 'unpaired' } };
    const phones = iphoneProvider({
      phones: () => Promise.reject(new Error('gone')),
      devicectl: () => ({
        listed: () => Promise.resolve(listed),
        lockState: () => Promise.resolve({ passcodeRequired: false }),
      }),
    });
    expect(await phones.need?.({ serial: phone, state: 'usb' })).toBe('not-trusted');
  });
});

describe('a model on a runtime', () => {
  const runtime = (version: string, names: string[], isAvailable = true) => ({
    identifier: `iOS-${version}`,
    version,
    platform: 'iOS',
    isAvailable,
    supportedDeviceTypes: names.map((name) => ({ name })),
  });

  it('takes the newest that runs it, as a point release may run few', () => {
    const all = [
      runtime('26.5', ['iPhone 17']),
      runtime('27.2', ['iPhone 17']),
      runtime('27.10', ['iPhone Duo']),
      runtime('28.0', ['iPhone 17'], false),
    ];
    expect(newestRuntimeOf(all, 'iPhone 17')?.version).toBe('27.2');
    expect(newestRuntimeOf(all, 'iPhone Duo')?.version).toBe('27.10');
    expect(newestRuntimeOf(all, 'Nokia 3310')).toBeUndefined();
    const watch = { ...runtime('27.2', ['Apple Watch Series 11 (46mm)']), platform: 'watchOS' };
    expect(newestRuntimeOf([...all, watch], 'Apple Watch Series 11 (46mm)')).toBe(watch);
  });
});
