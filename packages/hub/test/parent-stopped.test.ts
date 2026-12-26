import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type Device,
  type DeviceState,
  type Mirror,
  must,
  type ViewerLink,
  type ViewerMessage,
} from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Parent } from '../src/parent.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-state-')));
});
afterEach(() => vi.unstubAllEnvs());

/** One window a device was opened in, as the hub's room holds a stage: what it was told, and its words back. */
type Held = { sent: Record<string, unknown>[]; say: (m: ViewerMessage) => void; exit: () => void };

/**
 * A parent whose devices' streams never come, unless `refused` says an open fails: each device's windows, in the order
 * they were opened, and the hand that says a device's state.
 */
function parentOf(refused: (serial: string, opens: number) => Error | undefined = () => undefined) {
  const windows = new Map<string, Held[]>();
  const states = new Map<string, (s: DeviceState) => void>();
  const mirrorOf = (serial: string): Mirror => {
    let opens = 0;
    return {
      check: () => Promise.resolve({ ok: true, routes: ['test'] }),
      open: () => {
        const e = refused(serial, ++opens);
        return e ? Promise.reject(e) : new Promise(() => undefined);
      },
      keyframe: () => Promise.resolve(),
      input: () => Promise.resolve(),
      keyOf: () => undefined,
      close: () => Promise.resolve(),
      watch: (push) => {
        states.set(serial, push);
        return () => undefined;
      },
    };
  };
  const hardware = { platform: 'ios', controls: [], model: 'iPhone 17', name: 'iPhone 17' };
  const ctx = new ServerContext(DEFAULT_POLICY, []);
  const mirrors = new Map<string, Mirror>();
  vi.spyOn(ctx, 'deviceFor').mockImplementation((serial) => {
    if (!mirrors.has(serial)) mirrors.set(serial, mirrorOf(serial));
    return {
      serial,
      mirror: mirrors.get(serial),
      hardware: () => Promise.resolve(hardware),
      close: vi.fn(),
    } as unknown as Device;
  });
  const linkOf = (serial: string): ViewerLink => {
    const listeners: ((m: ViewerMessage) => void)[] = [];
    const exits: ((tail: string) => void)[] = [];
    const sent: Record<string, unknown>[] = [];
    windows.set(serial, [
      ...(windows.get(serial) ?? []),
      {
        sent,
        say: (m) => {
          for (const l of listeners) l(m);
        },
        exit: () => {
          for (const l of exits) l('');
        },
      },
    ]);
    return {
      send: (m) => sent.push(m),
      onMessage: (l) => listeners.push(l),
      onExit: (l) => exits.push(l),
      kill: vi.fn(),
    };
  };
  const parent = new Parent(ctx, {
    serials: [],
    max: 8,
    options: { quality: 'auto' },
    headless: true,
    viewer: (serial) => () => Promise.resolve(linkOf(serial)),
    noInput: false,
    focus: false,
    inputOnClick: false,
    log: () => undefined,
  });
  const windowOf = (serial: string, k = 0) => must(windows.get(serial)?.[k], `${serial}'s window`);
  /** What a device's windows were told of a stop. */
  const stops = (serial: string) =>
    (windows.get(serial) ?? []).flatMap((w) =>
      w.sent.filter((m) => m.op === 'status' && m.state === 'stopped'),
    );
  const stateOf = (serial: string) => must(states.get(serial), `${serial}'s state`);
  return { parent, windows, windowOf, stops, stateOf };
}

it('says why a device stopped by itself, and what to do, where it stood; its Try Again opens it anew', async () => {
  // another tool holds the device at the first open, and lets go of it after
  const held = Object.assign(
    new DeviceError('AGENT_CONFLICT', 'another tool holds UI automation'),
    { fatal: true },
  );
  const { parent, windows, windowOf, stops } = parentOf((_, opens) =>
    opens === 1 ? held : undefined,
  );
  await parent.open('S');
  await parent.done.get('S');
  expect(stops('S')).toEqual([
    { op: 'status', state: 'stopped', title: 'Stopped', fix: 'another tool holds UI automation' },
  ]);
  expect(parent.sessions.has('S')).toBe(false);
  windowOf('S').say({ op: 'control', name: 'reconnect' });
  await vi.waitFor(() => expect(parent.sessions.get('S')?.status.state).toBe('connecting'));
  expect(windows.get('S')).toHaveLength(2);
  await parent.stopAll('done');
});

it('says no stop for what a person or the room did: switching away, parking, closing, a device off, quitting', async () => {
  const { parent, windowOf, stops, stateOf } = parentOf();
  for (const serial of ['away', 'parked', 'closed', 'off', 'left']) await parent.open(serial);
  // switching away from it: the room ends its stream
  await parent.close('away', 'another device was chosen');
  // a device left is parked out of sight, and its stream goes on
  parent.shown('parked', false);
  // its window closed by the person
  windowOf('closed').say({ op: 'closed' });
  windowOf('closed').exit();
  await parent.done.get('closed');
  // turned off from the hub's own Stop: it waits for the device, and the room ends it
  stateOf('off')('simulator-off');
  await vi.waitFor(() => expect(parent.sessions.get('off')?.status.state).toBe('waiting'));
  await parent.close('off', 'it went waiting');
  expect(parent.sessions.get('parked')?.status.state).toBe('connecting');
  // the hub quits
  await parent.stopAll('the hub was closed');
  expect(['away', 'parked', 'closed', 'off', 'left'].flatMap(stops)).toEqual([]);
});
