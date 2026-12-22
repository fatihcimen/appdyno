import type { Device, DeviceProvider, Startable, ViewerOrder, VirtualDevices } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { DeviceError } from '@appdyno/protocol';
import { expect, it } from 'vitest';
import { hubDevices, HubList, problemOf, type HubDevice } from '../src/hub-list.js';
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
const SIM_DOWN = new DeviceError(
  'INTERNAL',
  "Simulators could not be listed: Xcode's license is not agreed to",
  'run `sudo xcodebuild -license accept` in a terminal',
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

it('keeps the phone, the emulator and the simulator it listed while their tool cannot say, as they have not left, and says why', async () => {
  const state = { down: false, simDown: false, phones: ['R58M'], simulators: ['SIM-1'] };
  const unless = <T>(down: boolean, why: DeviceError, found: () => T) =>
    down ? Promise.reject(why) : Promise.resolve(found());
  const unlessDown = <T>(found: () => T) => unless(state.down, DOWN, found);
  const unlessSimDown = <T>(found: () => T) => unless(state.simDown, SIM_DOWN, found);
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
      list: () => unlessSimDown(() => state.simulators.map(up)),
      handles: (serial) => serial.startsWith('SIM'),
      open,
      virtual: driver('simulator', () =>
        unlessSimDown(() =>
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
  /** Each row of the last list told, as its section has it: by its kind and the name it shows. */
  const shown = () =>
    told.at(-1)?.devices.map((d) => {
      const { id, kind, name } = d as HubDevice;
      return [id, kind, name];
    });
  expect(await rows()).toEqual(['R58M', 'emulator-5554', 'SIM-1']);
  state.down = true;
  state.simulators = [];
  expect(await rows()).toEqual(['R58M', 'emulator-5554']);
  // the emulator stays one, by its AVD's name, and not a phone of that serial
  expect(shown()).toEqual([
    ['R58M', 'phone', 'R58M'],
    ['emulator-5554', 'emulator', 'Pixel'],
  ]);
  expect(told.at(-1)?.kinds).toContainEqual({
    kind: 'emulator',
    problem: { said: DOWN.message, fix: DOWN.hint },
  });
  state.down = false;
  state.phones = [];
  expect(await rows()).toEqual(['emulator-5554']);
  // so does a simulator, where the tool that lists simulators cannot say
  state.simulators = ['SIM-1'];
  expect(await rows()).toEqual(['emulator-5554', 'SIM-1']);
  state.simDown = true;
  await list.refresh();
  expect(shown()).toEqual([
    ['emulator-5554', 'emulator', 'Pixel'],
    ['SIM-1', 'simulator', 'SIM-1'],
  ]);
  expect(told.at(-1)?.kinds).toContainEqual({
    kind: 'simulator',
    problem: { said: SIM_DOWN.message, fix: SIM_DOWN.hint },
  });
});
