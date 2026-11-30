import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HubRoom } from '../src/hub-room.js';
import type { Parent } from '../src/parent.js';
import { closePath, openPath } from '../src/path-state.js';

/** The room, over a parent that only says what it was asked to open and close; `close`: how a close goes. */
function room(close = (_serial: string) => Promise.resolve()) {
  const parent = {
    pairing: false,
    open: vi.fn((_serial: string) => Promise.resolve()),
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
  return { select, closed, opened };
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
