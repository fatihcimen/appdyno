import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Device, DeviceProvider, ListedDevice, Startable } from '@appdyno/core';
import { handoffRequest, takenOver, takeOver } from '@appdyno/ops';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { writeState, deviceStateFile } from '@appdyno/core';
import { devicesCommand } from '../src/setup.js';

// requests and hands of their own: another test's devices are not this one's
let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-menu-'));
  vi.stubEnv('APPDYNO_STATE_DIR', state);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** A driver that lists these, each saying it is what `named` has for it, and its emulators by the names they were given. */
const lists = (
  listed: ListedDevice[],
  o: {
    named?: Record<string, { name?: string; model?: string }>;
    started?: Startable[];
    need?: DeviceProvider['need'];
  } = {},
): DeviceProvider => ({
  list: () => Promise.resolve(listed),
  handles: (serial) => listed.some((d) => d.serial === serial),
  open: (serial) =>
    ({
      hardware: () =>
        o.named?.[serial]
          ? Promise.resolve({ platform: 'android', controls: [], ...o.named[serial] })
          : Promise.reject(new Error('it does not answer')),
    }) as unknown as Device,
  ...(o.need && { need: o.need }),
  ...(o.started && {
    virtual: {
      kind: 'emulator',
      platform: 'android',
      startable: () => Promise.resolve(o.started ?? []),
      boot: () => Promise.reject(new Error('none is started')),
      shutdown: () => Promise.reject(new Error('none is shut down')),
    },
  }),
});

/** What the menu bar's item reads: the last line, as a tool may say something before it. */
const read = async (...providers: DeviceProvider[]) => {
  const out: string[] = [];
  vi.spyOn(console, 'log').mockImplementation((line: string) => void out.push(line));
  await devicesCommand(['--json'], providers, () => undefined);
  return JSON.parse(out.at(-1) ?? '') as { devices: Record<string, unknown>[]; handoff: string };
};

const usb = { state: 'device', ready: true, link: 'USB' as const };

it('lists each device by the name its row in the hub has, and a phone once', async () => {
  const { devices } = await read(
    lists(
      [
        { serial: 'R58M', ...usb, model: 'SM_S931B' },
        { serial: '10.0.0.7:5555', ...usb, link: 'Wi-Fi', sameAs: 'R58M' },
        { serial: 'R59N', ...usb, model: 'SM_S921B' },
        { serial: 'emulator-5554', state: 'device', ready: true, model: 'sdk_gphone64_arm64' },
      ],
      {
        named: { R58M: { name: 'My Galaxy', model: 'SM-S931B' } },
        started: [
          { id: 'emulator-5554', serial: 'emulator-5554', name: 'Pixel_9', state: 'running' },
        ],
      },
    ),
    lists([
      {
        serial: 'SIM',
        state: 'booted',
        ready: true,
        model: 'iOS simulator iPhone 17 Pro',
        name: 'iPhone 17 Pro',
      },
    ]),
  );
  expect(devices).toEqual([
    { serial: 'R58M', name: 'My Galaxy', kind: 'phone', link: 'USB' },
    // one that does not answer is there by its model
    { serial: 'R59N', name: 'SM_S921B', kind: 'phone', link: 'USB' },
    { serial: 'emulator-5554', name: 'Pixel_9', kind: 'emulator' },
    { serial: 'SIM', name: 'iPhone 17 Pro', kind: 'simulator' },
  ]);
});

it('tells two simulators of one name apart by their system, and gives one alone its name', async () => {
  const sim = (serial: string, name: string) => ({ serial, state: 'booted', ready: true, name });
  const simulators = lists([sim('S1', 'iPhone 17'), sim('S2', 'iPhone 17'), sim('S3', 'My phone')]);
  const started = ['S1', 'S2', 'S3'].map((serial, i) => ({
    id: serial,
    serial,
    name: `${i < 2 ? 'iPhone 17' : 'My phone'} (iOS 2${6 + i}.0)`,
    state: 'running' as const,
  }));
  const { devices } = await read({
    ...simulators,
    virtual: {
      kind: 'simulator',
      platform: 'ios',
      startable: () => Promise.resolve(started),
      boot: () => Promise.reject(new Error('none is started')),
      shutdown: () => Promise.reject(new Error('none is shut down')),
    },
  });
  expect(devices.map((d) => d.name)).toEqual([
    'iPhone 17 (iOS 26.0)',
    'iPhone 17 (iOS 27.0)',
    'My phone',
  ]);
});

it('says of each device who needs the person there, that they have it, and what a phone waits for', async () => {
  takeOver('A');
  writeState(deviceStateFile('handoff', 'B'), {
    id: 'r1',
    reason: 'Sign in with the test account',
    until: Date.now() + 60_000,
    client: 'Acme Agent',
  });
  expect(handoffRequest('B')).toBeDefined();
  const { devices } = await read(
    lists(
      [
        { serial: 'A', ...usb },
        { serial: 'B', ...usb },
        { serial: 'C', state: 'unauthorized', ready: false, link: 'USB' },
      ],
      { need: () => Promise.resolve('not-trusted') },
    ),
  );
  expect(devices).toEqual([
    { serial: 'A', name: 'A', kind: 'phone', link: 'USB', taken: true },
    {
      serial: 'B',
      name: 'B',
      kind: 'phone',
      link: 'USB',
      asks: { reason: 'Sign in with the test account', client: 'Acme Agent' },
    },
    {
      serial: 'C',
      name: 'C',
      kind: 'phone',
      link: 'USB',
      need: 'The device does not trust this Mac',
    },
  ]);
});

it('says where a request for the person is put, a folder that is there to be watched before the first one', async () => {
  const { handoff } = await read(lists([]));
  expect(handoff).toBe(join(state, 'handoff'));
  expect(existsSync(handoff)).toBe(true);
});

it('gives a device back that the person has, asking no driver, and leaves one they have not', async () => {
  const none: DeviceProvider = {
    list: () => Promise.reject(new Error('it was listed')),
    handles: () => true,
    open: () => {
      throw new Error('it was opened');
    },
  };
  takeOver('A');
  const said: string[] = [];
  expect(await devicesCommand(['--hand-back', 'A'], [none], (l) => said.push(l))).toBe(0);
  expect(takenOver('A')).toBeUndefined();
  expect(await devicesCommand(['--hand-back', 'B'], [none], (l) => said.push(l))).toBe(0);
  expect(said).toEqual([]);
});
