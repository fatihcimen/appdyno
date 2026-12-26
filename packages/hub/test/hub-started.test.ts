import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type Device,
  type DeviceProvider,
  forgetClientCall,
  noteClientCall,
  notePromptTried,
  type ViewerOrder,
  type VirtualDevices,
} from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HubList } from '../src/hub-list.js';
import { openPath } from '../src/path-state.js';

const simulators: VirtualDevices = {
  kind: 'simulator',
  platform: 'ios',
  startable: () =>
    Promise.resolve([
      { id: 'L', name: 'Lean (iOS 27.2)', state: 'stopped', lean: true, made: 1_700_000_000_000 },
      { id: 'F', name: 'Full (iOS 27.2)', state: 'stopped' },
    ]),
  boot: (id) => Promise.resolve(id),
  shutdown: () => Promise.resolve(),
};

const provider: DeviceProvider = {
  list: () => Promise.resolve([]),
  handles: () => true,
  open: () => ({}) as Device,
  virtual: simulators,
};

/** The sidebar's list as the window is told it, each time it changes. */
function listed() {
  const told: Extract<ViewerOrder, { op: 'hub'; devices: unknown[] }>[] = [];
  const list = new HubList(new ServerContext(DEFAULT_POLICY, [provider]), {
    showing: () => undefined,
    windowUp: () => undefined,
    tell: (m) => {
      if (m.op === 'hub' && 'devices' in m) told.push(m);
    },
  });
  return { list, told };
}

describe("the hub's first steps, as its window's welcome ticks them", () => {
  let state: string;
  beforeEach(() => {
    state = mkdtempSync(join(tmpdir(), 'appdyno-started-'));
    process.env.APPDYNO_STATE_DIR = state;
  });
  afterEach(() => rmSync(state, { recursive: true, force: true }));

  it('carries which simulator is lean and when it was made, for the room to start the newest', async () => {
    const { list, told } = listed();
    await list.refresh();
    expect(told[0]?.devices).toEqual([
      expect.objectContaining({ id: 'L', lean: true, made: 1_700_000_000_000 }),
      expect.not.objectContaining({ lean: true }),
    ]);
  });

  it('ticks a client that called a tool here, and keeps it ticked once the client is taken out', async () => {
    const { list, told } = listed();
    await list.refresh();
    expect(told.at(-1)?.started).toEqual({ client: false, tried: false });
    noteClientCall({ name: 'Some Client' }, 'stdio');
    // a tick with the list unchanged is told all the same
    await list.refresh();
    expect(told.at(-1)?.started).toEqual({ client: true, tried: false });
    forgetClientCall({ name: 'Some Client', link: 'stdio' });
    await list.refresh();
    expect(told).toHaveLength(2);
  });

  it('ticks a prompt tried, as a call past the list notes it, in a file that holds its time alone', async () => {
    const { list, told } = listed();
    notePromptTried();
    await list.refresh();
    expect(told.at(-1)?.started).toEqual({ client: false, tried: true });
    expect(readFileSync(join(state, 'prompt-tried'), 'utf8')).toMatch(
      /^\d{4}-\d\d-\d\dT[\d:.]+Z\n$/,
    );
  });

  it('ticks a prompt tried by a goal opened, from a client, the command line or the window', async () => {
    const { list, told } = listed();
    await openPath('emulator-5554', { path: 'reproduce_bug', dir: join(state, 'repro') });
    await list.refresh();
    expect(told.at(-1)?.started).toEqual({ client: false, tried: true });
  });
});
