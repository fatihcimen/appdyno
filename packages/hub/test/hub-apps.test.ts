import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AppEntry, Device, ViewerMessage } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hubApps, hubPlaces } from '../src/hub-apps.js';
import { runHub } from '../src/hub.js';

/** A device's apps as the App menu of Tests hears of them, and how often each was asked. */
function setup(front = 'com.acme.shop') {
  const own: AppEntry[] = [
    { id: 'com.acme.shop', name: 'Acme Shop' },
    { id: 'com.acme.shop.test', test: true },
    { id: 'com.acme.news', name: 'Acme News' },
  ];
  const all = [
    ...own,
    { id: 'com.system.settings', name: 'Settings' },
    // a part of the system with no name is none a person opens
    { id: 'com.system.provider' },
  ];
  const listApps = vi.fn((every: boolean) => Promise.resolve(every ? all : own));
  const device = {
    serial: 'A',
    foreground: vi.fn(() => Promise.resolve(front)),
    apps: { listApps },
    close: vi.fn(),
  };
  const told: Record<string, unknown>[] = [];
  const ask = hubApps(
    () => device as unknown as Device,
    (m) => told.push(m),
  );
  return { device, listApps, told, ask };
}

afterEach(() => void vi.restoreAllMocks());

describe("a device's apps, for the App menu of Tests", () => {
  it('are the one in front, the person’s own and the rest, each by its name', async () => {
    const t = setup();
    await t.ask('A');
    expect(t.told.at(-1)).toEqual({
      apps: {
        of: 'A',
        front: 'com.acme.shop',
        own: [
          { id: 'com.acme.shop', name: 'Acme Shop' },
          { id: 'com.acme.news', name: 'Acme News' },
        ],
        listed: [{ id: 'com.system.settings', name: 'Settings' }],
      },
    });
  });

  it('names no app in front that is not the person’s own, as the home screen', async () => {
    const t = setup('com.system.home');
    await t.ask('A');
    expect(t.told.at(-1)?.apps).not.toHaveProperty('front');
  });

  it('come before the rest does, where that takes a phone seconds', async () => {
    const t = setup();
    let rest: (apps: AppEntry[]) => void = () => undefined;
    const { listApps } = t;
    const own = await listApps(false);
    t.device.apps.listApps = vi.fn((every: boolean) =>
      every ? new Promise<AppEntry[]>((done) => (rest = done)) : Promise.resolve(own),
    );
    const asked = t.ask('A');
    await vi.waitFor(() => expect(t.told).toHaveLength(1));
    expect(t.told[0]?.apps).toMatchObject({ of: 'A', own: [{}, {}], more: true });
    rest([{ id: 'com.system.settings', name: 'Settings' }]);
    await asked;
    expect(t.told.at(-1)?.apps).toMatchObject({ own: [{}, {}], listed: [{}] });
    expect(t.told.at(-1)?.apps).not.toHaveProperty('more');
  });

  it('are read once for asks that come together, and said not to be read where the device went', async () => {
    const t = setup();
    await Promise.all([t.ask('A'), t.ask('A')]);
    expect(t.listApps).toHaveBeenCalledTimes(2);
    t.device.apps.listApps = vi.fn(() => Promise.reject(new Error('the device went')));
    await t.ask('A');
    expect(t.told.at(-1)).toEqual({ apps: { of: 'A', unread: true } });
    // the rest alone could not be read: the person's own are there all the same
    const own = await t.listApps(false);
    t.device.apps.listApps = vi.fn((every: boolean) =>
      every ? Promise.reject(new Error('too slow')) : Promise.resolve(own),
    );
    await t.ask('A');
    expect(t.told.at(-1)?.apps).toMatchObject({ own: [{}, {}], listed: [] });
  });

  // a connection left open kept an Android's one UI automation for as long as the hub ran: no measure could begin
  it('let go of the device once all are read, or where they could not be', async () => {
    const t = setup();
    let rest: (apps: AppEntry[]) => void = () => undefined;
    const own = await t.listApps(false);
    t.device.apps.listApps = vi.fn((every: boolean) =>
      every ? new Promise<AppEntry[]>((done) => (rest = done)) : Promise.resolve(own),
    );
    const asked = t.ask('A');
    await vi.waitFor(() => expect(t.told).toHaveLength(1));
    expect(t.device.close).not.toHaveBeenCalled();
    rest([]);
    await asked;
    expect(t.device.close.mock.calls).toEqual([[true]]);
    t.device.apps.listApps = vi.fn(() => Promise.reject(new Error('the device went')));
    await t.ask('A');
    expect(t.device.close.mock.calls).toEqual([[true], [true]]);
  });

  it('are read by the hub itself as its window asks, and its services are not asked', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
    vi.stubEnv('APPDYNO_STATE_DIR', folder);
    const { device } = setup();
    const phone = { serial: 'A', state: 'device', ready: true, model: 'SM-S918B' };
    const open = () =>
      Object.assign(device, {
        hardware: () => Promise.resolve({ platform: 'android', controls: [], model: 'SM-S918B' }),
      }) as unknown as Device;
    const ctx = new ServerContext(
      DEFAULT_POLICY,
      [{ list: () => Promise.resolve([phone]), handles: () => true, open }],
      { mirrorCommand: ['true'] },
    );
    const told: Record<string, unknown>[] = [];
    let say: (m: ViewerMessage) => void = () => undefined;
    let ended: (tail: string) => void = () => undefined;
    const act = vi.fn();
    const done = runHub(ctx, {
      focus: false,
      log: () => undefined,
      viewer: () => ({
        send: (m) => told.push(m),
        onMessage: (l) => (say = l),
        onExit: (l) => (ended = l),
        kill: () => ended(''),
      }),
      services: { act, end: () => Promise.resolve(undefined) },
    });
    await vi.waitFor(() => expect(told.some((m) => m.op === 'hub')).toBe(true));
    say({ op: 'hub', action: 'clients', do: 'apps', device: 'A' });
    const apps = { of: 'A', front: 'com.acme.shop' };
    await vi.waitFor(() =>
      expect(told).toContainEqual({
        op: 'clients',
        apps: expect.objectContaining(apps) as unknown,
      }),
    );
    expect(act).not.toHaveBeenCalled();
    say({ op: 'closed' });
    ended('');
    await done;
    vi.unstubAllEnvs();
    rmSync(folder, { recursive: true, force: true });
  });
});

describe('what a place of the window asks its services', () => {
  it("lets go of a device before a measure around a person's own tests, and for nothing else", () => {
    const happened: string[] = [];
    const act = vi.fn((m: { do: string; name?: string }) => void happened.push(m.name ?? m.do));
    const ask = hubPlaces(
      new ServerContext(DEFAULT_POLICY, []),
      { act, end: () => Promise.resolve(undefined) },
      () => undefined,
      { free: (serial) => void happened.push(`free ${serial}`) },
    );
    const run = (asked: Record<string, unknown>) =>
      ask({ op: 'hub', action: 'clients', do: 'run', ...asked });
    run({ name: 'flows', device: 'A', folder: '/f' });
    run({ name: 'measure', device: 'A', app: 'com.acme.shop' });
    run({ name: 'measure', stop: true });
    expect(happened).toEqual(['flows', 'free A', 'measure', 'measure']);
  });

  it('begins the measure and gives its asker what went wrong where the device could not be let go of', async () => {
    const act = vi.fn();
    const ask = hubPlaces(
      new ServerContext(DEFAULT_POLICY, []),
      { act, end: () => Promise.resolve(undefined) },
      () => undefined,
      { free: () => Promise.reject(new Error('its goal cannot be read')) },
    );
    const asked = {
      op: 'hub',
      action: 'clients',
      do: 'run',
      name: 'measure',
      device: 'A',
    } as const;
    await expect(ask(asked)).rejects.toThrow('its goal cannot be read');
    expect(act).toHaveBeenCalledOnce();
  });
});
