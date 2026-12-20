import type { Device, DeviceProvider, Startable, ViewerOrder, VirtualDevices } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { DeviceError } from '@appdyno/protocol';
import { expect, it } from 'vitest';
import { hubDevices, HubList, problemOf } from '../src/hub-list.js';
import { hubPool } from '../src/hub-pool.js';

const driver = (kind: 'simulator' | 'emulator', startable: () => Promise<Startable[]>) =>
  ({
    kind,
    platform: kind === 'simulator' ? 'ios' : 'android',
    startable,
  }) as unknown as VirtualDevices;
const DOWN = new DeviceError(
  'INTERNAL',
  "adb's server did not start",
  'run `adb start-server` in a terminal: it says why',
);

it('keeps the simulators that could start in the sidebar and the Pool where adb cannot list, and says why of its own kind', async () => {
  const providers: DeviceProvider[] = [
    {
      list: () => Promise.reject(DOWN),
      handles: () => true,
      open: () => ({}) as Device,
      virtual: driver('emulator', () => Promise.reject(DOWN)),
    },
    {
      list: () => Promise.resolve([]),
      handles: () => false,
      open: () => ({}) as Device,
      virtual: driver('simulator', () =>
        Promise.resolve([{ id: 'SIM-1', name: 'iPhone 17 Pro (iOS 27)', state: 'stopped' }]),
      ),
    },
  ];
  const ctx = new ServerContext(DEFAULT_POLICY, providers);
  const rows = await hubDevices(ctx, () => Promise.resolve(undefined));
  expect(rows.map((d) => [d.id, d.state])).toEqual([['SIM-1', 'stopped']]);
  expect((await hubPool(ctx)).bases.map((d) => d.id)).toEqual(['SIM-1']);
  expect(problemOf(DOWN)).toEqual({ said: DOWN.message, fix: DOWN.hint });
});

it('keeps the phone and the emulator it listed while adb cannot say, as they have not left, and says why', async () => {
  const state = { down: false, phones: ['R58M'], simulators: ['SIM-1'] };
  const unlessDown = <T>(found: () => T) =>
    state.down ? Promise.reject(DOWN) : Promise.resolve(found());
  const open = () => ({ hardware: () => Promise.resolve(undefined) }) as unknown as Device;
  const up = (serial: string) => ({ serial, state: 'device', ready: true });
  const providers: DeviceProvider[] = [
    {
      list: () => unlessDown(() => [...state.phones, 'emulator-5554'].map(up)),
      handles: () => true,
      open,
      virtual: driver('emulator', () =>
        unlessDown(() => [
          { id: 'emulator-5554', name: 'Pixel', state: 'running', serial: 'emulator-5554' },
        ]),
      ),
    },
    {
      list: () => Promise.resolve(state.simulators.map(up)),
      handles: (serial) => serial.startsWith('SIM'),
      open,
      virtual: driver('simulator', () =>
        Promise.resolve(
          state.simulators.map((id) => ({ id, name: id, state: 'running', serial: id })),
        ),
      ),
    },
  ];
  const told: Extract<ViewerOrder, { op: 'hub'; devices: unknown[] }>[] = [];
  const list = new HubList(new ServerContext(DEFAULT_POLICY, providers), {
    showing: () => undefined,
    windowUp: () => undefined,
    tell: (m) => {
      if (m.op === 'hub' && 'devices' in m) told.push(m);
    },
  });
  const rows = async () => {
    await list.refresh();
    return told.at(-1)?.devices.map((d) => (d as { id: string }).id);
  };
  expect(await rows()).toEqual(['R58M', 'emulator-5554', 'SIM-1']);
  state.down = true;
  state.simulators = [];
  expect(await rows()).toEqual(['R58M', 'emulator-5554']);
  expect(told.at(-1)?.kinds).toContainEqual({
    kind: 'emulator',
    problem: { said: DOWN.message, fix: DOWN.hint },
  });
  state.down = false;
  state.phones = [];
  expect(await rows()).toEqual(['emulator-5554']);
});
