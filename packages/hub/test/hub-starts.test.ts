import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  callSignal,
  type Device,
  type DeviceProvider,
  type ViewerLink,
  type ViewerMessage,
  type VirtualDevices,
} from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deviceStarts } from '../src/device-starts.js';
import { runHub } from '../src/hub.js';

/** A simulator's driver whose boot goes on until it is cut short, as one of a minute does, and what it did, in order. */
function slowBoots() {
  const did: string[] = [];
  const driver = {
    kind: 'simulator',
    platform: 'ios',
    startable: () => Promise.resolve([{ id: 'A', name: 'iPhone 17', state: 'stopped' as const }]),
    boot: vi.fn(
      (id: string) =>
        new Promise<string>((_, reject) => {
          did.push(`boot ${id}`);
          callSignal()?.addEventListener('abort', () => {
            did.push('boot cut short');
            reject(new Error('simctl bootstatus: cancelled by the client'));
          });
        }),
    ),
    shutdown: vi.fn((id: string) => {
      did.push(`shut down ${id}`);
      return Promise.resolve();
    }),
    create: vi.fn(() => Promise.resolve('A')),
  } satisfies VirtualDevices;
  return { driver, did };
}

describe("a device's start", () => {
  it('ends at its Stop, then its driver shuts it down, and the stop is no failure', async () => {
    const { driver, did } = slowBoots();
    const starts = deviceStarts();
    const started = starts.start('A', () => Promise.resolve(driver));
    await vi.waitFor(() => expect(did).toEqual(['boot A']));
    // the driver that started it, which the list may no longer name it by
    await starts.stop('A', () => Promise.reject(new Error('looked for again')));
    await expect(started).resolves.toBeUndefined();
    expect(did).toEqual(['boot A', 'boot cut short', 'shut down A']);
  });

  it('says why one that was not stopped failed, and shuts down one not starting by its own driver', async () => {
    const { driver } = slowBoots();
    driver.boot.mockRejectedValueOnce(new Error('no runtime'));
    const starts = deviceStarts();
    await expect(starts.start('A', () => Promise.resolve(driver))).rejects.toThrow('no runtime');
    await starts.stop('B', () => Promise.resolve(driver));
    expect(driver.shutdown).toHaveBeenCalledWith('B');
  });
});

describe('the hub asked by its window to stop a device starting', () => {
  let state: string;
  beforeEach(() => {
    state = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
    process.env.APPDYNO_STATE_DIR = state;
  });
  afterEach(() => rmSync(state, { recursive: true, force: true }));

  const asks: [string, ViewerMessage][] = [
    ['one started', { op: 'hub', action: 'start', id: 'A' }],
    [
      'one made, then started',
      { op: 'hub', action: 'new', kind: 'simulator', name: 'n', model: 'm', system: 's' },
    ],
  ];

  it.each(asks)('%s: ends its start, shuts it down, and says no failure', async (_, ask) => {
    const { driver, did } = slowBoots();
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
    say(ask);
    await vi.waitFor(() => expect(did).toEqual(['boot A']));
    say({ op: 'hub', action: 'stop', id: 'A' });
    await vi.waitFor(() => expect(did).toEqual(['boot A', 'boot cut short', 'shut down A']));
    say({ op: 'closed' });
    ended('');
    expect(await done).toBe(0);
    expect(told.filter((m) => m.op === 'note')).toEqual([]);
  });
});
