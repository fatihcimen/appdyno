import type { DeviceProvider, ListedDevice } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeCloud } from '@appdyno/testing/fake-cloud.js';
import { devicesCommand } from '../src/setup.js';
import { fakeServices, PIXEL } from './fake-services.js';

const provider = (list: DeviceProvider['list']): DeviceProvider => ({
  list,
  handles: () => true,
  open: () => {
    throw new Error('none is opened');
  },
});
const has = (...devices: ListedDevice[]) => provider(() => Promise.resolve(devices));
const phone: ListedDevice = { serial: 'R58M', state: 'device', ready: true };
const down = provider(() =>
  Promise.reject(new DeviceError('INTERNAL', 'Simulators could not be listed', 'open Xcode once')),
);

afterEach(() => vi.restoreAllMocks());

const ran = async (args: string[], ...providers: DeviceProvider[]) => {
  const out: string[] = [];
  const err: string[] = [];
  vi.spyOn(console, 'log').mockImplementation((line: string) => void out.push(line));
  const code = await devicesCommand(args, providers, (line) => err.push(line));
  return { code, out, err };
};
const FAILED = ['Simulators could not be listed', '     fix: open Xcode once'];

describe('appdyno devices', () => {
  it('says which driver could not list, apart from what the others listed', async () => {
    expect(await ran([], has(phone), down)).toEqual({
      code: 0,
      out: ['R58M\tdevice\t'],
      err: FAILED,
    });
  });

  it('exits 1 where nothing is listed and one could not say, and 0 where none is there', async () => {
    expect(await ran([], has(), down)).toEqual({ code: 1, out: [], err: FAILED });
    expect(await ran([], has(), has())).toEqual({ code: 0, out: [], err: [] });
  });

  it('says with --cloud what the device services offer, each as --device takes it, and reaches no device here', async () => {
    const fake = await FakeCloud.start();
    const services = fakeServices(fake.url);
    expect(await ran(['--cloud', 'pixel 16'], down, services)).toEqual({
      code: 0,
      out: [`${PIXEL} (android)`, 'testmu:Pixel 9-16 (android)'],
      err: [],
    });
    expect((await ran(['--cloud', 'no such phone'], services)).out).toEqual([
      'none offered by the words no such phone',
    ]);
    await expect(ran(['--cloud', 'pixel'], fakeServices(fake.url, {}))).rejects.toMatchObject({
      code: 'PERMISSION_REQUIRED',
      message: expect.stringContaining(
        'BROWSERSTACK_USERNAME and BROWSERSTACK_ACCESS_KEY',
      ) as string,
    });
    await fake.stop();
  });

  it('has why beside its empty list in JSON, its last line still the JSON the menu bar reads', async () => {
    const { code, out } = await ran(['--json'], has(), down);
    expect(code).toBe(1);
    expect(JSON.parse(out.at(-1) ?? '')).toMatchObject({
      devices: [],
      failed: [{ said: 'Simulators could not be listed', fix: 'open Xcode once' }],
    });
    const well = await ran(['--json'], has(phone));
    expect(JSON.parse(well.out.at(-1) ?? '')).not.toHaveProperty('failed');
  });
});
