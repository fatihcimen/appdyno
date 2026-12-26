import type { Device, DeviceProvider, ListedDevice, ViewerOrder } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { expect, it } from 'vitest';
import { HubList } from '../src/hub-list.js';

it('lists once at a time, and once more after it for all asked meanwhile, so that an older list is never told last', async () => {
  let phones = ['R58M'];
  let begun = 0;
  let ended = 0;
  let most = 0;
  let open: () => void = () => undefined;
  // the first list is slow, as adb is at times: a phone plugged in meanwhile is in a later one
  let slow = new Promise<void>((done) => (open = done));
  const providers: DeviceProvider[] = [
    {
      list: async (): Promise<ListedDevice[]> => {
        begun++;
        most = Math.max(most, begun - ended);
        const asOf = [...phones];
        await slow;
        ended++;
        return asOf.map((serial) => ({ serial, state: 'device', ready: true }));
      },
      handles: () => true,
      open: () => ({ hardware: () => Promise.resolve(undefined) }) as unknown as Device,
    },
  ];
  const told: string[][] = [];
  const list = new HubList(new ServerContext(DEFAULT_POLICY, providers), {
    showing: () => undefined,
    windowUp: () => undefined,
    tell: (m: ViewerOrder) => {
      if (m.op === 'hub' && 'devices' in m)
        told.push(m.devices.map((d) => (d as { id: string }).id));
    },
  });
  const first = list.refresh();
  phones = ['R58M', 'R9K'];
  slow = Promise.resolve();
  // the timer, a window's ask and a device just made, all while the first list is under way
  const asked = [list.refresh(), list.refresh(), list.refresh()];
  await new Promise((r) => setTimeout(r, 20));
  open();
  await Promise.all([first, ...asked]);
  expect(told.at(-1)).toEqual(['R58M', 'R9K']);
  expect(most).toBe(1);
  expect(begun).toBe(2);
});
