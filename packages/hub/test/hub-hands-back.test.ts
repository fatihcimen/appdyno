import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Device, DeviceProvider, Mirror, ViewerLink, ViewerMessage } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext, takenOver } from '@appdyno/ops';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { runHub } from '../src/hub.js';
import type { HubDevice } from '../src/hub-list.js';

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
  vi.stubEnv('APPDYNO_STATE_DIR', folder);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(folder, { recursive: true, force: true });
});

/** A hub over one simulator that runs and whose stream never comes, chosen in its window; and that window. */
async function hub() {
  const mirror: Mirror = {
    check: () => Promise.resolve({ ok: true, routes: ['test'] }),
    open: () => new Promise(() => undefined),
    keyframe: () => Promise.resolve(),
    input: () => Promise.resolve(),
    keyOf: () => undefined,
    close: () => Promise.resolve(),
    watch: () => () => undefined,
  };
  const hardware = () => Promise.resolve({ platform: 'ios', controls: [], model: 'iPhone 17' });
  const provider: DeviceProvider = {
    list: () => Promise.resolve([]),
    handles: () => true,
    open: (serial) =>
      ({
        serial,
        mirror,
        hardware,
        close: () => Promise.resolve(),
      }) as unknown as Device,
    virtual: {
      kind: 'simulator',
      platform: 'ios',
      startable: () =>
        Promise.resolve([
          { id: 'S', serial: 'S', name: 'iPhone 17 (iOS 27.2)', state: 'running' as const },
        ]),
      boot: (id) => Promise.resolve(id),
      shutdown: () => Promise.resolve(),
    },
  };
  // a window of its own is another command's, which here does nothing
  const ctx = new ServerContext(DEFAULT_POLICY, [provider], { mirrorCommand: ['true'] });
  const told: Record<string, unknown>[] = [];
  let say: (m: ViewerMessage) => void = () => undefined;
  let ended: (tail: string) => void = () => undefined;
  const link: ViewerLink = {
    send: (m) => told.push(m),
    onMessage: (l) => (say = l),
    onExit: (l) => (ended = l),
    kill: () => ended(''),
  };
  const done = runHub(ctx, { focus: false, log: () => undefined, viewer: () => link });
  const row = () => (told.findLast((m) => m.op === 'hub')?.devices as HubDevice[] | undefined)?.[0];
  await vi.waitFor(() => expect(row()?.id).toBe('S'));
  say({ op: 'hub', action: 'select', serial: 'S' });
  await vi.waitFor(() => expect(told.some((m) => m.stage === 'S')).toBe(true));
  return {
    row,
    say: (m: ViewerMessage) => say(m),
    /** What the device's own window was told of whose it is. */
    turns: () => told.filter((m) => m.op === 'taken').map((m) => m.on),
    toasts: () => told.filter((m) => m.op === 'toast' && m.stage === undefined).map((m) => m.text),
    leave: () => {
      say({ op: 'closed' });
      ended('');
      return done;
    },
  };
}

const TAKE: ViewerMessage = { op: 'control', name: 'takeOver', stage: 'S' };

it('says on the row that the person has the device as they take it, and gives it back from there', async () => {
  const { row, say, turns, toasts, leave } = await hub();
  expect(row()).not.toHaveProperty('taken');
  say(TAKE);
  // sooner than the list's next look, which is 2 s away
  await vi.waitFor(() => expect(row()?.taken).toBe(true), { timeout: 1_000 });
  say({ op: 'hub', action: 'handBack', serial: 'S' });
  await vi.waitFor(() => expect(takenOver('S')).toBeUndefined());
  await vi.waitFor(() => expect(row()).not.toHaveProperty('taken'), { timeout: 1_000 });
  await vi.waitFor(() => expect(turns()).toEqual([true, false]));
  // a person pressed it, and was told by the row and the window
  expect(toasts()).toEqual([]);
  expect(await leave()).toBe(0);
});

it('says that it handed a device back by itself, as its session ended with the person still having it', async () => {
  const { say, toasts, leave } = await hub();
  say(TAKE);
  await vi.waitFor(() => expect(takenOver('S')).toBeDefined());
  // it opens in a window of its own, a process of its own: the hub's session of it ends
  say({ op: 'hub', action: 'open', serial: 'S' });
  await vi.waitFor(() => expect(toasts()).toEqual(['Handed iPhone 17 back']));
  expect(takenOver('S')).toBeUndefined();
  expect(await leave()).toBe(0);
});

it('hands it back with no word as the person quits, whose window is gone', async () => {
  const { say, toasts, leave } = await hub();
  say(TAKE);
  await vi.waitFor(() => expect(takenOver('S')).toBeDefined());
  expect(await leave()).toBe(0);
  expect(takenOver('S')).toBeUndefined();
  expect(toasts()).toEqual([]);
});
