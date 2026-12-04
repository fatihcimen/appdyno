import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must, startOf } from '@appdyno/core';
import { DEFAULT_POLICY, FOCUS_SIGNAL, ServerContext, writeMirrorFile } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HubRoom } from '../src/hub-room.js';
import type { Parent } from '../src/parent.js';
import { closePath, openPath } from '../src/path-state.js';

/** The room, over a parent that only says what it was asked to open and close; `close` and `opens`: how each goes. */
function room(
  close = (_serial: string) => Promise.resolve(),
  opens = (_serial: string) => Promise.resolve(),
) {
  const parent = {
    pairing: false,
    open: vi.fn(opens),
    close: vi.fn((serial: string, _why: string) => close(serial)),
  };
  const r = new HubRoom(
    new ServerContext(DEFAULT_POLICY, []),
    parent as unknown as Parent,
    true,
    (e) => {
      throw e;
    },
  );
  const select = (serial?: string) =>
    r.select({ op: 'hub', action: 'select', ...(serial && { serial }) });
  const closed = () => parent.close.mock.calls.map(([serial]) => serial);
  const opened = () => parent.open.mock.calls.map(([serial]) => serial);
  const open = (serial: string) => r.open({ op: 'hub', action: 'open', serial });
  return { select, closed, opened, open };
}

describe("the hub's room", () => {
  beforeEach(() => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-state-')));
  });
  afterEach(() => {
    closePath('emulator-5554');
    vi.unstubAllEnvs();
  });

  it('ends the stream of a device a place stands over, as another device would', async () => {
    const t = room();
    await t.select('emulator-5554');
    await t.select();
    expect(t.closed()).toEqual(['emulator-5554']);
  });

  it('goes on to the next device while the one before it is still ending, and opens a device again only once it has ended', async () => {
    const ends = new Map<string, () => void>();
    const t = room(
      (serial) =>
        new Promise<void>((resolve) => {
          ends.set(serial, resolve);
        }),
    );
    await t.select('A');
    await t.select('B');
    // A's goodbye goes on: C opens all the same
    await t.select('C');
    expect(t.opened()).toEqual(['A', 'B', 'C']);
    const again = t.select('A');
    await new Promise((r) => setTimeout(r, 10));
    expect(t.opened()).toEqual(['A', 'B', 'C']);
    ends.get('A')?.();
    await again;
    expect(t.opened()).toEqual(['A', 'B', 'C', 'A']);
    expect(t.closed()).toEqual(['A', 'B', 'C']);
  });

  it('opens the device chosen while the one chosen before it is still opening, and closes that one once it opens', async () => {
    // a phone slow to say what it is, or an emulator still booting
    let opened = () => undefined as unknown;
    const t = room(undefined, (serial) =>
      serial === 'A' ? new Promise<void>((resolve) => (opened = resolve)) : Promise.resolve(),
    );
    void t.select('A');
    // its open has begun
    await new Promise((r) => setTimeout(r, 0));
    await t.select('B');
    expect(t.opened()).toEqual(['A', 'B']);
    // a close before its open would find no stream to end, and leave it running unseen
    expect(t.closed()).toEqual([]);
    opened();
    await new Promise((r) => setTimeout(r, 10));
    expect(t.closed()).toEqual(['A']);
  });

  it('opens only the last of quick choices whose turn came after it, and ends each stream before it once', async () => {
    // a stream's end takes a while: the choices after it come before their turn
    const t = room(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
    await t.select('A');
    await t.select('B');
    void t.select('A');
    void t.select('B');
    await t.select('A');
    expect(t.opened()).toEqual(['A', 'B', 'A']);
  });

  it('brings forward the window a device has of its own, and starts no second one', async () => {
    const window = spawn('sleep', ['30'], { stdio: 'ignore' });
    // one that did not start has no pid, and a signal to pid 0 goes to this run's whole process group
    const pid = must(window.pid, 'the window');
    const signalled = new Promise((r) => window.on('exit', (_code, signal) => r(signal)));
    writeMirrorFile({
      pid,
      started: startOf(pid),
      session: 'window',
      serial: 'R58M',
      status: { state: 'live', since: 0, inputDropped: 0, inputFailed: 0 },
    });
    // this room's server has no command for a window: a second one asked for would throw
    await room().open('R58M');
    expect(await signalled).toBe(FOCUS_SIGNAL);
  });

  it('keeps the stream of a device whose goal is open behind a place, and comes back to it as it was', async () => {
    const t = room();
    await t.select('emulator-5554');
    await openPath('emulator-5554', {
      path: 'reproduce_bug',
      dir: mkdtempSync(join(tmpdir(), 'appdyno-repro-')),
    });
    // its flight recorder and its recording are the window's session's, which a place over it leaves running
    await t.select();
    expect(t.closed()).toEqual([]);
    await t.select('emulator-5554');
    expect(t.opened()).toEqual(['emulator-5554']);
    // another device stands where it stood: that one's goal ends with its window, as a closed window's does
    await t.select('emulator-5556');
    expect(t.closed()).toEqual(['emulator-5554']);
  });
});
