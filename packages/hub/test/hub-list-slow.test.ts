import type { Device, DeviceProvider, ListedDevice, ViewerOrder } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { expect, it } from 'vitest';
import { type HubDevice, HubList } from '../src/hub-list.js';

type Hardware = Awaited<ReturnType<Device['hardware']>>;

const never = <T>() => new Promise<T>(() => undefined);
const up = (serial: string): ListedDevice => ({ serial, state: 'device', ready: true });
const android = (name: string): Hardware => ({ platform: 'android', controls: [], name });

/** A hub's sidebar over these drivers, and the rows it was told last, each with its name. */
function sidebar(providers: DeviceProvider[]) {
  let rows: [string, string][] = [];
  const list = new HubList(new ServerContext(DEFAULT_POLICY, providers), {
    showing: () => undefined,
    windowUp: () => undefined,
    tell: (m: ViewerOrder) => {
      if (m.op === 'hub' && 'devices' in m)
        rows = m.devices.map((d) => [(d as HubDevice).id, (d as HubDevice).name]);
    },
  });
  return { list, rows: () => rows };
}

const opens = (hardware: (serial: string) => Promise<Hardware>) => (serial: string) =>
  ({ hardware: () => hardware(serial) }) as unknown as Device;

it('lists the other phones while one does not say what it is', async () => {
  const { list, rows } = sidebar([
    {
      list: () => Promise.resolve([up('STUCK'), up('R58M')]),
      handles: () => true,
      open: opens((serial) => (serial === 'STUCK' ? never() : Promise.resolve(android('Galaxy')))),
    },
  ]);
  void list.refresh();
  await expect.poll(rows, { timeout: 4_500 }).toEqual([
    ['STUCK', 'STUCK'],
    ['R58M', 'Galaxy'],
  ]);
});

it('lists the Android phones while the tool that lists iPhones does not answer', async () => {
  const { list, rows } = sidebar([
    {
      list: () => Promise.resolve([up('R58M')]),
      handles: () => true,
      open: opens(() => Promise.resolve(android('Galaxy'))),
    },
    {
      list: () => never(),
      handles: (serial) => serial.startsWith('0000'),
      open: opens(() => never()),
    },
  ]);
  void list.refresh();
  await expect.poll(rows, { timeout: 4_500 }).toEqual([['R58M', 'Galaxy']]);
});

it('asks a phone again what it is once it can say, where it could not at first', async () => {
  let allowed = false;
  const { list, rows } = sidebar([
    {
      list: () => Promise.resolve([{ ...up('R58M'), ready: allowed }]),
      handles: () => true,
      open: opens(() =>
        Promise.resolve(allowed ? android('Galaxy') : { platform: 'android', controls: [] }),
      ),
    },
  ]);
  await list.refresh();
  expect(rows()).toEqual([['R58M', 'R58M']]);
  allowed = true;
  await list.refresh();
  expect(rows()).toEqual([['R58M', 'Galaxy']]);
});
