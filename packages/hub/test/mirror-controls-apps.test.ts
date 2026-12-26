import type { Device } from '@appdyno/core';
import { DEFAULT_POLICY } from '@appdyno/ops';
import { describe, expect, it, vi } from 'vitest';
import { fixture, mocks, WAIT } from './mirror-controls-setup.js';

describe("a window's Apps pane", () => {
  const apps = {
    listApps: vi.fn((all: boolean) =>
      Promise.resolve([
        { id: 'a.b', name: 'App' },
        ...(all ? [{ id: 'com.apple.Preferences', name: 'Settings' }] : []),
      ]),
    ),
    uninstall: vi.fn(() => Promise.resolve(undefined)),
    icons: () => Promise.resolve({ 'a.b': '/apps/App.app/AppIcon60x60@3x.png' }),
  };

  it("lists them, the person's own told apart from the system's", async () => {
    const { controls, told } = fixture('ios', { apps } as unknown as Partial<Device>);
    controls.onWindow({ op: 'app', action: 'list' });
    await vi.waitFor(
      () =>
        expect(told).toContainEqual({
          op: 'apps',
          apps: [
            { id: 'a.b', name: 'App', own: true, icon: '/apps/App.app/AppIcon60x60@3x.png' },
            { id: 'com.apple.Preferences', name: 'Settings' },
          ],
        }),
      WAIT,
    );
  });

  it("lists no test runner as an app of the person's, appdyno's own or another app's tests", async () => {
    const withRunners = {
      ...apps,
      listApps: (all: boolean) =>
        Promise.resolve([
          { id: 'a.b', name: 'App' },
          { id: 'a.b.test', test: true },
          { id: 'dev.appdyno.runner.xctrunner', name: 'appdyno' },
          ...(all ? [{ id: 'com.apple.Preferences', name: 'Settings' }] : []),
        ]),
    };
    const { controls, told } = fixture('ios', { apps: withRunners } as unknown as Partial<Device>);
    controls.onWindow({ op: 'app', action: 'list' });
    await vi.waitFor(() => expect(told.some((m) => m.op === 'apps')).toBe(true), WAIT);
    const listed = told.find((m) => m.op === 'apps')?.apps as { id: string }[];
    expect(listed.map((a) => a.id)).toEqual(['a.b', 'com.apple.Preferences']);
  });

  it('launches and quits, on a device made ready for it', async () => {
    const { controls, device } = fixture('ios', { apps } as unknown as Partial<Device>);
    controls.onWindow({ op: 'app', action: 'launch', id: 'a.b' });
    controls.onWindow({ op: 'app', action: 'quit', id: 'a.b' });
    await vi.waitFor(() => {
      expect(mocks(device).launch).toHaveBeenCalledWith('a.b');
      expect(mocks(device).terminate).toHaveBeenCalledWith('a.b');
    }, WAIT);
    expect(mocks(device).open).toHaveBeenCalledOnce();
  });

  it('says what became of a launch or a quit, by the name of the app', async () => {
    const { controls, told } = fixture('ios', { apps } as unknown as Partial<Device>);
    controls.onWindow({ op: 'app', action: 'launch', id: 'a.b' });
    await vi.waitFor(
      () =>
        expect(told).toContainEqual(expect.objectContaining({ op: 'apps', note: 'Launched App' })),
      WAIT,
    );
    controls.onWindow({ op: 'app', action: 'quit', id: 'a.b' });
    await vi.waitFor(
      () => expect(told).toContainEqual(expect.objectContaining({ op: 'apps', note: 'Quit App' })),
      WAIT,
    );
  });

  it('says of a launch whose app ended as it started that it closed, not that it launched', async () => {
    const ended = { apps, appRunning: () => Promise.resolve(false) };
    const { controls, told } = fixture('ios', ended as unknown as Partial<Device>);
    controls.onWindow({ op: 'app', action: 'launch', id: 'a.b' });
    await vi.waitFor(() => expect(told.some((m) => m.op === 'apps')).toBe(true), WAIT);
    // and as a caution, not under the mark of a thing done
    expect(told.find((m) => m.op === 'apps')).toMatchObject({
      note: 'App closed as it started',
      caution: true,
    });
  });

  it('removes an app and shows the list without it', async () => {
    apps.uninstall.mockClear();
    const { controls, told } = fixture('ios', { apps } as unknown as Partial<Device>);
    controls.onWindow({ op: 'app', action: 'remove', id: 'a.b' });
    await vi.waitFor(() => expect(told.some((m) => m.op === 'apps')).toBe(true), WAIT);
    expect(apps.uninstall).toHaveBeenCalledWith('a.b');
  });

  it("lists them again after an agent's call puts an app on the device or takes one off, and after no other", async () => {
    const { controls, told } = fixture('ios', { apps } as unknown as Partial<Device>);
    const call = (tool: string, action: string, ok = true) =>
      controls.heard({ at: 0, tool, ms: 1, ok, args: { action } });
    call('manage_app', 'state');
    call('manage_app', 'install', false);
    call('tap_screen', 'install');
    await new Promise((r) => setTimeout(r, 50));
    expect(told.filter((m) => m.op === 'apps')).toEqual([]);
    for (const action of ['install', 'uninstall', 'build_and_run']) call('manage_app', action);
    await vi.waitFor(() => expect(told.filter((m) => m.op === 'apps')).toHaveLength(3), WAIT);
  });

  it('keeps to --allow-apps, as the Links and Push panes do: another app is not launched, quit or removed', async () => {
    apps.uninstall.mockClear();
    const only = { ...DEFAULT_POLICY, apps: ['dev.app'] };
    const { controls, device, told } = fixture(
      'ios',
      { apps } as unknown as Partial<Device>,
      false,
      only,
    );
    for (const action of ['launch', 'quit', 'remove'] as const)
      controls.onWindow({ op: 'app', action, id: 'a.b' });
    await vi.waitFor(
      () =>
        expect(
          told.filter(
            (m) => m.op === 'note' && String(m.text).includes('a.b is not an allowed app'),
          ),
        ).toHaveLength(3),
      WAIT,
    );
    expect(mocks(device).launch).not.toHaveBeenCalled();
    expect(mocks(device).terminate).not.toHaveBeenCalled();
    expect(apps.uninstall).not.toHaveBeenCalled();
  });
});
