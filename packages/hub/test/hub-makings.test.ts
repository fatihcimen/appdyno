import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  callSignal,
  type Device,
  type DeviceProvider,
  type NewDevice,
  reportProgress,
  type ViewerLink,
  type ViewerMessage,
  type VirtualDevices,
} from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runHub } from '../src/hub.js';

/**
 * An emulator's driver whose system downloads until it is told to end: each one asked for says how far it is, and
 * ends as the test says, or at its Stop.
 */
function downloads() {
  const ends = new Map<string, (id: string) => void>();
  const driver = {
    kind: 'emulator',
    platform: 'android',
    startable: () =>
      Promise.resolve([{ id: 'Pixel_Old', name: 'Pixel Old', state: 'stopped' as const }]),
    boot: vi.fn((id: string) => Promise.resolve(id)),
    shutdown: vi.fn(() => Promise.resolve()),
    create: vi.fn(
      (d: NewDevice) =>
        new Promise<string>((resolve, reject) => {
          reportProgress('downloading the system image: 210 of 840 MB', 0.25);
          ends.set(d.name, resolve);
          callSignal()?.addEventListener('abort', () =>
            reject(new Error('cancelled by the client')),
          );
        }),
    ),
  } satisfies VirtualDevices;
  return { driver, ends };
}

/** The window's Download and Create, by the name it gives this making, or none as an older window sent it. */
const ask = (name: string, said?: string): ViewerMessage => ({
  op: 'hub',
  action: 'new',
  kind: 'emulator',
  name,
  model: 'pixel_9',
  system: 'android-36',
  fetch: true,
  ...(said && { ask: said }),
});

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

async function hubOn(driver: VirtualDevices) {
  const told: Record<string, unknown>[] = [];
  let say: (m: ViewerMessage) => void = () => undefined;
  let ended: (tail: string) => void = () => undefined;
  const link: ViewerLink = {
    send: (m) => told.push(m),
    onMessage: (l) => (say = l),
    onExit: (l) => (ended = l),
    kill: () => ended(''),
  };
  const provider: DeviceProvider = {
    list: () => Promise.resolve([]),
    handles: () => true,
    open: () => ({}) as Device,
    virtual: driver,
  };
  const done = runHub(new ServerContext(DEFAULT_POLICY, [provider]), {
    focus: false,
    log: () => undefined,
    viewer: () => link,
  });
  await vi.waitFor(() => expect(told.some((m) => m.op === 'hub')).toBe(true));
  const close = async () => {
    say({ op: 'closed' });
    ended('');
    expect(await done).toBe(0);
  };
  return { told, say: (m: ViewerMessage) => say(m), close };
}

describe("the hub's window asking what a device has off", () => {
  it('is told each feature as it stands, by the id and the name it asked by, and what its own change came to', async () => {
    const { driver } = downloads();
    const stands = (state: 'on' | 'off') => ({
      id: 'emulator-5554',
      name: 'Pixel_Old',
      running: true,
      features: [
        { id: 'sound', name: 'Sound', stops: 'none is heard', saves: 'unmeasured' as const, state },
      ],
    });
    const features = vi.fn(() => Promise.resolve(stands('on')));
    const setFeatures = vi.fn(() => Promise.resolve(stands('off')));
    const hub = await hubOn({ ...driver, features, setFeatures });
    hub.say({ op: 'hub', action: 'features', id: 'Pixel_Old', ask: 'a' });
    await vi.waitFor(() =>
      expect(hub.told).toContainEqual({
        op: 'hub',
        features: { ...stands('on'), id: 'Pixel_Old', ask: 'a' },
      }),
    );
    expect(setFeatures).not.toHaveBeenCalled();
    hub.say({ op: 'hub', action: 'features', id: 'Pixel_Old', off: ['sound'], ask: 'b' });
    await vi.waitFor(() =>
      expect(hub.told).toContainEqual({
        op: 'hub',
        features: { ...stands('off'), id: 'Pixel_Old', ask: 'b' },
      }),
    );
    expect(setFeatures).toHaveBeenCalledWith('Pixel_Old', { off: ['sound'] });
    // one that cannot is said in the list that asked, not as the window's own trouble
    setFeatures.mockRejectedValueOnce(new Error('its folder cannot be written'));
    hub.say({ op: 'hub', action: 'features', id: 'Pixel_Old', on: ['sound'], ask: 'c' });
    await vi.waitFor(() =>
      expect(hub.told).toContainEqual({
        op: 'hub',
        features: { id: 'Pixel_Old', ask: 'c', problem: { said: 'its folder cannot be written' } },
      }),
    );
    expect(hub.told.filter((m) => m.op === 'note')).toEqual([]);
    await hub.close();
  });
});

describe('the hub making devices whose systems download, each on its row', () => {
  it('says how far each is by the name the window gave it, and stops only the one whose Stop was pressed', async () => {
    const { driver, ends } = downloads();
    const hub = await hubOn(driver);
    hub.say(ask('Pixel A', 'a1'));
    hub.say(ask('Pixel B', 'b2'));
    await vi.waitFor(() => expect(driver.create).toHaveBeenCalledTimes(2));
    for (const said of ['a1', 'b2'])
      expect(hub.told).toContainEqual({
        op: 'hub',
        making: {
          kind: 'emulator',
          ask: said,
          said: 'downloading the system image: 210 of 840 MB',
          done: 0.25,
        },
      });
    hub.say({ op: 'hub', action: 'cancel', kind: 'emulator', ask: 'a1' });
    await vi.waitFor(() =>
      expect(hub.told).toContainEqual({
        op: 'hub',
        made: { kind: 'emulator', ask: 'a1', stopped: true },
      }),
    );
    // the other goes on, is made by its own name, and starts
    ends.get('Pixel B')?.('Pixel_B');
    await vi.waitFor(() =>
      expect(hub.told).toContainEqual({
        op: 'hub',
        made: { kind: 'emulator', ask: 'b2', id: 'Pixel_B' },
      }),
    );
    await vi.waitFor(() => expect(driver.boot).toHaveBeenCalledWith('Pixel_B'));
    expect(driver.boot).toHaveBeenCalledOnce();
    expect(hub.told.filter((m) => m.op === 'note')).toEqual([]);
    await hub.close();
  });

  it('answers the window while a download goes on: another sheet opens, and another device starts', async () => {
    const { driver, ends } = downloads();
    const hub = await hubOn(driver);
    hub.say(ask('Pixel A', 'a1'));
    await vi.waitFor(() => expect(driver.create).toHaveBeenCalledOnce());
    hub.say({ op: 'hub', action: 'choices', kind: 'emulator' });
    await vi.waitFor(() => expect(hub.told.some((m) => m.choices)).toBe(true));
    hub.say({ op: 'hub', action: 'start', id: 'Pixel_Old' });
    await vi.waitFor(() => expect(driver.boot).toHaveBeenCalledWith('Pixel_Old'));
    // nothing was said of the one downloading meanwhile but how far it is
    expect(hub.told.filter((m) => m.made)).toEqual([]);
    ends.get('Pixel A')?.('Pixel_A');
    await vi.waitFor(() =>
      expect(hub.told).toContainEqual({
        op: 'hub',
        made: { kind: 'emulator', ask: 'a1', id: 'Pixel_A' },
      }),
    );
    await hub.close();
  });

  it("stops a sheet's making by its kind where the window gave it no name, as before", async () => {
    const { driver } = downloads();
    const hub = await hubOn(driver);
    hub.say(ask('Pixel A'));
    await vi.waitFor(() => expect(driver.create).toHaveBeenCalledOnce());
    hub.say({ op: 'hub', action: 'cancel', kind: 'emulator' });
    await vi.waitFor(() =>
      expect(hub.told).toContainEqual({ op: 'hub', made: { kind: 'emulator', stopped: true } }),
    );
    expect(driver.boot).not.toHaveBeenCalled();
    await hub.close();
  });

  it("hands the driver the sheet's Lighter as it was, full where it was unchecked, with what stays on where it was", async () => {
    const driver = {
      kind: 'simulator',
      platform: 'ios',
      startable: () => Promise.resolve([]),
      boot: vi.fn((id: string) => Promise.resolve(id)),
      shutdown: vi.fn(() => Promise.resolve()),
      create: vi.fn((d: NewDevice) => Promise.resolve(d.full ? 'FULL' : 'LEAN')),
    } satisfies VirtualDevices;
    const hub = await hubOn(driver);
    const sheet = {
      op: 'hub',
      action: 'new',
      kind: 'simulator',
      name: 'iPhone',
      model: 'm',
      system: 's',
    } as const;
    hub.say({ ...sheet, full: true });
    await vi.waitFor(() => expect(driver.boot).toHaveBeenCalledWith('FULL'));
    hub.say(sheet);
    await vi.waitFor(() => expect(driver.boot).toHaveBeenCalledWith('LEAN'));
    hub.say({ ...sheet, full: false, keep: ['siri', 'maps'] });
    await vi.waitFor(() => expect(driver.create).toHaveBeenCalledTimes(3));
    expect(driver.create.mock.calls.map(([d]) => [d.full, d.keep])).toEqual([
      [true, undefined],
      [undefined, undefined],
      [false, ['siri', 'maps']],
    ]);
    await hub.close();
  });
});
