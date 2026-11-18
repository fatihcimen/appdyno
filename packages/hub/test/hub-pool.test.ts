import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { changePool, type DeviceProvider, type VirtualDevices } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hubPool } from '../src/hub-pool.js';

const was = process.env.APPDYNO_STATE_DIR;
let state: string;
beforeAll(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-hub-pool-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterAll(() => {
  process.env.APPDYNO_STATE_DIR = was;
  rmSync(state, { recursive: true, force: true });
});

const BASE = '0A000000-0000-4000-8000-000000000001';
const CLONE = '0C000000-0000-4000-8000-000000000001';
const MINE = '0B000000-0000-4000-8000-000000000001';

/** A person's simulator shut down, one running, and a clone of the pool's, running. */
const simulators: VirtualDevices = {
  kind: 'simulator',
  platform: 'ios',
  startable: () =>
    Promise.resolve([
      { id: BASE, name: 'iPhone 17 (iOS 27.2)', state: 'stopped' },
      { id: MINE, name: 'iPhone Air (iOS 27.2)', state: 'running', serial: MINE },
      { id: CLONE, name: 'appdyno-pool-1', state: 'running', serial: CLONE },
    ]),
  boot: (id) => Promise.resolve(id),
  shutdown: () => Promise.resolve(),
  // a simulator's clone is kept when it stops, and so stays the pool's
  remove: () => Promise.resolve(),
};

const provider: DeviceProvider = {
  list: () =>
    Promise.resolve([MINE, CLONE].map((serial) => ({ serial, state: 'booted', ready: true }))),
  handles: () => true,
  open: (serial) => new FakeDevice(serial),
  virtual: simulators,
};

describe('the pool, as the hub shows it', () => {
  it('says what pool status says, what can be copied, and what runs', async () => {
    changePool(() => [
      { serial: CLONE, platform: 'ios', name: 'appdyno-pool-1', from: BASE, made: '2026-11-18' },
    ]);
    const shown = await hubPool(new ServerContext(DEFAULT_POLICY, [provider]));
    expect(shown.devices.map((d) => [d.name, d.state])).toEqual([['appdyno-pool-1', 'running']]);
    expect(shown.host.cores).toBeGreaterThan(0);
    // what runs is no copy, nor is the pool's own
    expect(shown.bases).toEqual([{ id: BASE, name: 'iPhone 17 (iOS 27.2)', platform: 'ios' }]);
    expect(shown.running).toEqual([
      { serial: MINE, name: 'iPhone Air (iOS 27.2)' },
      { serial: CLONE, name: 'appdyno-pool-1' },
    ]);
  });

  it('names only the devices this hub may drive', async () => {
    const policy = { ...DEFAULT_POLICY, devices: new RegExp(`^${MINE}$`) };
    const shown = await hubPool(new ServerContext(policy, [provider]));
    expect([shown.running.map((d) => d.serial), shown.bases]).toEqual([[MINE], []]);
  });
});
