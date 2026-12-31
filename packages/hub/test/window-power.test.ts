import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type Device,
  type DeviceProvider,
  type Mirror,
  type MirrorStatus,
  type ViewerLink,
  type ViewerMessage,
  type VirtualDevices,
} from '@appdyno/core';
import { flush } from '@appdyno/testing/mirror-fakes.js';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { windowPower } from '../src/device-starts.js';
import { Parent } from '../src/parent.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-state-')));
});
afterEach(() => vi.unstubAllEnvs());

/** A simulator's driver that lists `A` and shuts down what it is asked to. */
function simulators() {
  return {
    kind: 'simulator',
    platform: 'ios',
    startable: () => Promise.resolve([{ id: 'A', name: 'iPhone 17', state: 'running' as const }]),
    boot: vi.fn(() => Promise.resolve('A')),
    shutdown: vi.fn(() => Promise.resolve()),
    create: vi.fn(() => Promise.resolve('A')),
  } satisfies VirtualDevices;
}

function contextOf(driver: VirtualDevices) {
  const provider: DeviceProvider = {
    list: () => Promise.resolve([]),
    handles: () => true,
    open: () => {
      throw new Error('not opened here');
    },
    virtual: driver,
  };
  return new ServerContext(DEFAULT_POLICY, [provider]);
}

/** A window's session that waits for its simulator, which is shut down. */
function waits() {
  const tell = vi.fn();
  const status = { state: 'waiting', need: 'simulator-off' } as MirrorStatus;
  return { tell, status };
}

describe("a device's own window's Start and Shut Down", () => {
  it('starts the device its card says is shut down, by its driver, and once for two clicks', async () => {
    const driver = simulators();
    const session = waits();
    const power = windowPower(contextOf(driver), () => session);
    expect(power.onWindow({ op: 'hub', action: 'start', id: 'A' })).toBe(true);
    expect(power.onWindow({ op: 'hub', action: 'start', id: 'A' })).toBe(true);
    await vi.waitFor(() => expect(driver.boot).toHaveBeenCalledWith('A'));
    await flush();
    expect(driver.boot).toHaveBeenCalledTimes(1);
    expect(session.tell).not.toHaveBeenCalled();
  });

  it('says why a start failed, and that it is shut down still, with its Start', async () => {
    const driver = simulators();
    driver.boot.mockRejectedValue(new Error('this Mac has no room left'));
    const session = waits();
    windowPower(contextOf(driver), () => session).onWindow({
      op: 'hub',
      action: 'start',
      id: 'A',
    });
    await vi.waitFor(() => expect(session.tell).toHaveBeenCalledTimes(2));
    expect(session.tell.mock.calls).toEqual([
      [{ op: 'note', text: 'this Mac has no room left' }],
      [
        {
          op: 'status',
          state: 'waiting',
          title: 'It is shut down',
          fix: 'Start it to see its screen, network and speed.',
          need: 'simulator-off',
        },
      ],
    ]);
  });

  it('stops the device as the hub stops it, by its driver, and leaves every other message to the rest', async () => {
    const driver = simulators();
    const { tell, status } = waits();
    const power = windowPower(contextOf(driver), () => ({ tell, status }));
    expect(power.onWindow({ op: 'control', name: 'screenshot' })).toBe(false);
    expect(power.onWindow({ op: 'hub', action: 'select' })).toBe(false);
    expect(power.onWindow({ op: 'hub', action: 'stop', id: 'A' })).toBe(true);
    await vi.waitFor(() => expect(driver.shutdown).toHaveBeenCalledWith('A'));
    expect(tell).not.toHaveBeenCalled();
  });

  it('says in the window why a device no driver lists was not stopped', async () => {
    const driver = simulators();
    const { tell, status } = waits();
    windowPower(contextOf(driver), () => ({ tell, status })).onWindow({
      op: 'hub',
      action: 'stop',
      id: 'R5C',
    });
    await vi.waitFor(() =>
      expect(tell).toHaveBeenCalledWith({ op: 'note', text: 'no such device: R5C' }),
    );
    expect(driver.shutdown).not.toHaveBeenCalled();
  });

  it("reaches the driver from the window's own message, through its session", async () => {
    const driver = simulators();
    const ctx = contextOf(driver);
    const mirror: Mirror = {
      check: () => Promise.resolve({ ok: true, routes: ['test'] }),
      open: () => new Promise(() => undefined),
      keyframe: () => Promise.resolve(),
      input: () => Promise.resolve(),
      keyOf: () => undefined,
      close: () => Promise.resolve(),
      watch: () => () => undefined,
    };
    const hardware = { platform: 'ios', controls: [], model: 'iPhone 17', name: 'iPhone 17' };
    vi.spyOn(ctx, 'deviceFor').mockImplementation(
      (serial) =>
        ({
          serial,
          mirror,
          hardware: () => Promise.resolve(hardware),
          close: vi.fn(),
        }) as unknown as Device,
    );
    const listeners: ((m: ViewerMessage) => void)[] = [];
    const link: ViewerLink = {
      send: () => undefined,
      onMessage: (l) => listeners.push(l),
      onExit: () => undefined,
      kill: vi.fn(),
    };
    const parent = new Parent(ctx, {
      serials: [],
      max: 1,
      options: { quality: 'auto' },
      headless: true,
      viewer: () => () => Promise.resolve(link),
      noInput: false,
      focus: false,
      inputOnClick: false,
      log: () => undefined,
    });
    await parent.open('A');
    await vi.waitFor(() => expect(listeners.length).toBeGreaterThan(0));
    for (const l of listeners) l({ op: 'hub', action: 'stop', id: 'A' });
    await vi.waitFor(() => expect(driver.shutdown).toHaveBeenCalledWith('A'));
    await parent.stopAll('done');
  });
});
