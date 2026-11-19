import { mkdirSync } from 'node:fs';
import type { DeviceProvider, PathTold } from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { DEFAULT_POLICY, flightFolder, ServerContext } from '@appdyno/ops';
import { describe, expect, it } from 'vitest';
import { hubPaths } from '../src/hub-paths.js';
import { closePath, pathOn } from '../src/path-state.js';
import { nextSerial, serialsFrom } from './window-setup.js';

serialsFrom(7600);

function setup() {
  const device = new FakeDevice(nextSerial());
  device.pid = '100';
  device.appPid = device.fakePid;
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  };
  const ctx = new ServerContext(DEFAULT_POLICY, [provider]);
  const told: PathTold[] = [];
  const paths = hubPaths(ctx, (m) => told.push(m));
  const ask = (m: Omit<Parameters<typeof paths.ask>[0], 'action' | 'serial'>) =>
    paths.ask({ action: 'path', serial: device.serial, ...m });
  const ticks = () =>
    Object.fromEntries((told.at(-1)?.view?.steps ?? []).map((st) => [st.id, st.done]));
  return { device, paths, told, ask, ticks };
}

describe("the hub window's goals", () => {
  it('tells the goal of the device the window shows, and none where it has none', async () => {
    const t = setup();
    await t.paths.watch(t.device.serial);
    expect(t.told).toEqual([{ op: 'path', serial: t.device.serial }]);
    await t.paths.watch(undefined);
    await t.paths.refresh();
    expect(t.told).toHaveLength(1);
    // the window asks for a device's goal as the other of two takes its bar: that one is watched from then on
    await t.ask({ do: 'state' });
    await t.ask({ do: 'open', path: 'reproduce_bug' });
    const told = t.told.length;
    await Promise.all([t.paths.refresh(), t.paths.refresh()]);
    expect(t.told).toHaveLength(told);
    closePath(t.device.serial);
    await t.paths.refresh();
    expect(t.told.at(-1)).toEqual({ op: 'path', serial: t.device.serial });
  });

  it('opens a goal, and ticks its steps only from what the device and the folder come to hold', async () => {
    const t = setup();
    await t.paths.watch(t.device.serial);
    await t.ask({ do: 'open', path: 'reproduce_bug', app: 'dev.app' });
    const view = t.told.at(-1)?.view;
    expect(view).toMatchObject({ path: 'reproduce_bug', title: 'Reproduce a bug' });
    expect(view?.dir).toMatch(/appdyno-repro/);
    expect(view?.steps[0]).toMatchObject({
      id: 'start',
      pane: 'apps',
      done: false,
      seen: { what: 'driving the app', verified: true },
    });
    expect(view?.steps.find((st) => st.id === 'record')?.pane).toBe('flow');
    // a click on a step is no tick: it is read again, and nothing changed
    await t.ask({ do: 'step', path: 'reproduce_bug', step: 'start' });
    expect(t.ticks()).toMatchObject({ start: false, keep: false });
    const before = t.told.length;
    await t.paths.refresh();
    expect(t.told).toHaveLength(before);
    // the app started again, and a flight recorder began: two steps, each by what is there
    t.device.pid = '200';
    await t.paths.refresh();
    expect(t.ticks()).toMatchObject({ start: true, keep: false });
    mkdirSync(flightFolder(t.device.serial), { recursive: true });
    await t.paths.refresh();
    expect(t.ticks()).toMatchObject({ start: true, keep: true, record: false });
    closePath(t.device.serial);
  });

  it('opens nothing over another goal, says which is open, and closes it when asked', async () => {
    const t = setup();
    await t.ask({ do: 'open', path: 'reproduce_bug' });
    await t.ask({ do: 'open', path: 'make_regression_test', flow: 'flows/pay.flow' });
    expect(t.told.at(-1)).toMatchObject({
      other: 'reproduce_bug',
      view: { path: 'reproduce_bug' },
    });
    await t.ask({ do: 'close' });
    expect(t.told.at(-1)).toEqual({ op: 'path', serial: t.device.serial });
    await t.ask({ do: 'open', path: 'make_regression_test', flow: 'flows/pay.flow' });
    expect(t.told.at(-1)?.view?.path).toBe('make_regression_test');
    await expect(t.ask({ do: 'open', path: 'nothing' })).rejects.toThrow('no goal nothing');
    closePath(t.device.serial);
    await t.ask({ do: 'open', path: 'check_slowdown', measure: 'flows/pay.flow' });
    expect(t.told.at(-1)?.view?.steps[0]).toMatchObject({ id: 'what', done: true });
    closePath(t.device.serial);
  });

  it("opens on the app in front, where it is a person's own: the window knows its name alone", async () => {
    // the window sent the app's name as its id, and no goal opened
    for (const [own, app] of [
      [['dev.app'], 'dev.app'],
      [[], undefined],
    ] as const) {
      const t = setup();
      t.device.apps = {
        listApps: () => Promise.resolve(own.map((id) => ({ id }))),
      } as unknown as FakeDevice['apps'];
      await t.ask({ do: 'open', path: 'reproduce_bug' });
      expect(pathOn(t.device.serial)?.app).toBe(app);
      closePath(t.device.serial);
    }
  });
});
