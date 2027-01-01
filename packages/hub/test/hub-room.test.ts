import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { deviceStateFile, must, startOf } from '@appdyno/core';
import {
  captures,
  DEFAULT_POLICY,
  FOCUS_SIGNAL,
  ServerContext,
  writeMirrorFile,
} from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HubRoom, type Kept } from '../src/hub-room.js';
import type { Parent } from '../src/parent.js';
import { closePath, openPath, pathOn } from '../src/path-state.js';

/** A device kept by no count, as every test kept to a room that ended each device left. */
const NONE_KEPT = {
  simulator: { most: 0, ms: 0, rests: 0 },
  emulator: { most: 0, ms: 0, rests: 0 },
  phone: { most: 0, ms: 0, rests: 0 },
};

/**
 * The room, over a parent that only says what it was asked to open, close and show; `close` and `opens`: how each goes,
 * `kept`: what is kept ready of each kind, none unless given, and `kindOf` each device's kind.
 */
function room(
  close = (_serial: string) => Promise.resolve(),
  opens = (_serial: string) => Promise.resolve(),
  kept: Record<'simulator' | 'emulator' | 'phone', Kept> = NONE_KEPT,
  kindOf = (_serial: string): 'simulator' | 'emulator' | 'phone' | undefined => 'simulator',
) {
  const sessions = new Set<string>();
  const parent = {
    pairing: false,
    sessions,
    done: new Map<string, Promise<unknown>>(),
    filming: new Map<string, () => boolean>(),
    onStatus: undefined as
      ((serial: string, status: { state: string; need?: string }) => void) | undefined,
    rest: vi.fn((_serial: string) => undefined),
    onAsk: undefined as ((serial: string) => void) | undefined,
    onGive: undefined as ((serial: string) => boolean) | undefined,
    shown: vi.fn((_serial: string, _on: boolean) => undefined),
    open: vi.fn(async (serial: string) => {
      await opens(serial);
      sessions.add(serial);
    }),
    close: vi.fn(async (serial: string, _why: string) => {
      await close(serial);
      sessions.delete(serial);
    }),
  };
  // what the room notes is a failure here, unless a test hears it
  let note = (e: Error): void => {
    throw e;
  };
  const r = new HubRoom(
    new ServerContext(DEFAULT_POLICY, []),
    parent as unknown as Parent,
    true,
    (e) => note(e),
    kindOf,
    kept,
  );
  const select = (serial?: string) =>
    r.select({ op: 'hub', action: 'select', ...(serial && { serial }) });
  const closed = () => parent.close.mock.calls.map(([serial]) => serial);
  const opened = () => parent.open.mock.calls.map(([serial]) => serial);
  const open = (serial: string) => r.open({ op: 'hub', action: 'open', serial });
  const pair = (serial: string, other: string) =>
    r.pair({ op: 'hub', action: 'pair', serial, with: other });
  /** Each device told out of sight, or shown again, in turn. */
  const shown = () =>
    parent.shown.mock.calls.map(([serial, on]) => `${serial} ${on ? 'shown' : 'kept'}`);
  const said = (serial: string, state: string, need?: string) =>
    parent.onStatus?.(serial, { state, ...(need && { need }) });
  /** Each device put to rest, in turn: its stream ended, and its session kept. */
  const rested = () => parent.rest.mock.calls.map(([serial]) => serial);
  const asked = (serial: string) => parent.onAsk?.(serial);
  const gives = (serial: string) => parent.onGive?.(serial);
  const noted = (heard: (e: Error) => void) => (note = heard);
  /** A mirror that came to its end by itself: it said so, and its session is gone. */
  const gaveUp = (serial: string, need?: string) => {
    said(serial, 'stopped', need);
    sessions.delete(serial);
  };
  const listed = (...ready: string[]) => r.listed(ready);
  const looked = (serial: string) => r.looked(serial);
  return {
    ...{ select, closed, opened, open, pair, shown, said, rested, asked, noted, sessions },
    ...{ gaveUp, listed, looked, gives },
    free: (serial: string) => r.free(serial),
    filming: parent.filming,
  };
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
    // kept ready as any device left, but its goal is its window's
    const t = room(undefined, undefined, KEEPS, () => 'emulator');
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

  it("lets go of a device whose goal is open for another runner's tests, and keeps the goal", async () => {
    const t = room(undefined, undefined, KEEPS, () => 'emulator');
    await t.select('emulator-5554');
    await openPath('emulator-5554', {
      path: 'check_slowdown',
      dir: mkdtempSync(join(tmpdir(), 'appdyno-repro-')),
    });
    await t.select();
    expect(t.closed()).toEqual([]);
    await t.free('emulator-5554');
    expect(t.closed()).toEqual(['emulator-5554']);
    expect(pathOn('emulator-5554')?.path).toBe('check_slowdown');
    // chosen again it opens anew, on the goal as it stands
    await t.select('emulator-5554');
    expect(t.opened()).toEqual(['emulator-5554', 'emulator-5554']);
    // one that does not stand here, or that no goal holds, is left as it is
    await t.free('emulator-5556');
    expect(t.closed()).toEqual(['emulator-5554']);
    closePath('emulator-5554');
  });
});

/** What a room keeps ready of each kind in these tests: two simulators, an emulator, and a phone for a second. */
const KEEPS = {
  simulator: { most: 2, ms: Infinity, rests: 0 },
  emulator: { most: 1, ms: 60_000, rests: 0 },
  phone: { most: 1, ms: 1_000, rests: 0 },
};
const turn = () => new Promise((r) => setTimeout(r, 0));

/** As `KEEPS`, where a phone and an emulator go to rest past that, two of them at most. */
const RESTS = {
  ...KEEPS,
  emulator: { ...KEEPS.emulator, rests: 2 },
  phone: { ...KEEPS.phone, rests: 2 },
};

describe("the hub's room, keeping ready the devices it left", () => {
  beforeEach(() => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-state-')));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('keeps a device left for another ready, and chosen again it opens and ends nothing', async () => {
    const t = room(undefined, undefined, KEEPS);
    await t.select('A');
    await t.select('B');
    await t.select('A');
    expect(t.opened()).toEqual(['A', 'B']);
    expect(t.closed()).toEqual([]);
    // out of sight each reads only its stream, and chosen again all a window reads
    expect(t.shown()).toEqual(['A shown', 'A kept', 'B shown', 'B kept', 'A shown']);
  });

  it('keeps as many of a kind as its cost allows, those left last, and ends the one left first', async () => {
    const t = room(undefined, undefined, KEEPS);
    for (const serial of ['A', 'B', 'C', 'D']) await t.select(serial);
    expect(t.closed()).toEqual(['A']);
    // chosen again, a kept one stands with its stream, and the one it leaves is kept in its place
    await t.select('B');
    expect(t.opened()).toEqual(['A', 'B', 'C', 'D']);
    expect(t.closed()).toEqual(['A']);
  });

  it('ends a kept phone once its time has run, where a simulator stays', async () => {
    vi.useFakeTimers();
    const t = room(undefined, undefined, KEEPS, (s) => (s.startsWith('P') ? 'phone' : 'simulator'));
    await t.select('P');
    await t.select('S');
    await t.select('T');
    await vi.advanceTimersByTimeAsync(999);
    expect(t.closed()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.closed()).toEqual(['P']);
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(t.closed()).toEqual(['P']);
  });

  it('puts a kept phone to rest once its time has run, for as long as it is left, and opens nothing as it is chosen again', async () => {
    vi.useFakeTimers();
    const t = room(undefined, undefined, RESTS, () => 'phone');
    await t.select('P');
    await t.select('Q');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(t.rested()).toEqual(['P']);
    await vi.advanceTimersByTimeAsync(12 * 3_600_000);
    expect(t.closed()).toEqual([]);
    await t.select('P');
    expect(t.opened()).toEqual(['P', 'Q']);
    expect(t.shown().at(-1)).toBe('P shown');
    // shown again it is at rest no more: what it says of itself then ends nothing
    t.said('P', 'waiting', 'asleep');
    await vi.advanceTimersByTimeAsync(1_000);
    expect([t.rested(), t.closed()]).toEqual([['P', 'Q'], []]);
  });

  it('keeps the stream of a phone left while an agent has a movie of it made here, and rests it once that ended', async () => {
    vi.useFakeTimers();
    const t = room(undefined, undefined, RESTS, () => 'phone');
    await t.select('P');
    const movie = { pid: process.pid, started: startOf(process.pid), tool: 'movie', since: 'now' };
    const asked = deviceStateFile('mirror-movie', 'P');
    mkdirSync(dirname(asked), { recursive: true });
    writeFileSync(asked, JSON.stringify({ ...movie, file: '/tmp/agent.mp4' }));
    // others are left after it, more than may stream, and its own time runs out
    for (const serial of ['Q', 'R', 'S']) await t.select(serial);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.rested()).not.toContain('P');
    expect(t.closed()).toEqual([]);
    rmSync(asked);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.rested()).toContain('P');
  });

  it('goes on with a movie a person began, as they look at another device', async () => {
    vi.useFakeTimers();
    const t = room(undefined, undefined, RESTS, () => 'phone');
    let records = true;
    await t.select('P');
    t.filming.set('P', () => records);
    for (const serial of ['Q', 'R', 'S']) await t.select(serial);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.rested()).not.toContain('P');
    expect(t.gives('P')).toBe(false);
    records = false;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.rested()).toContain('P');
  });

  it('puts a kept phone whose screen went off, or whose cable was pulled, to rest, and ends an emulator shut down', async () => {
    const t = room(undefined, undefined, RESTS, (s) => (s === 'E' ? 'emulator' : 'phone'));
    for (const serial of ['E', 'P', 'Q']) await t.select(serial);
    t.said('P', 'waiting', 'asleep');
    // at rest it says so, which is no reason to do more
    t.said('P', 'paused');
    t.said('E', 'waiting', 'emulator-off');
    await turn();
    expect([t.rested(), t.closed()]).toEqual([['P'], ['E']]);
    await t.select('P');
    t.said('Q', 'waiting', 'not-connected');
    await turn();
    expect([t.rested(), t.closed()]).toEqual([['P', 'Q'], ['E']]);
    // one that stopped has nothing to come back to
    t.said('Q', 'stopped');
    await turn();
    expect(t.closed()).toEqual(['E', 'Q']);
  });

  it('puts the phone left first to rest as more are left than may stream, and ends the one at rest longest past its count', async () => {
    const t = room(undefined, undefined, RESTS, () => 'phone');
    for (const serial of ['A', 'B', 'C', 'D']) await t.select(serial);
    expect([t.rested(), t.closed()]).toEqual([['A', 'B'], []]);
    await t.select('E');
    expect([t.rested(), t.closed()]).toEqual([['A', 'B', 'C'], ['A']]);
  });

  it('keeps a device it does not know as a phone is kept', async () => {
    const t = room(undefined, undefined, KEEPS, () => undefined);
    for (const serial of ['A', 'B', 'C']) await t.select(serial);
    expect(t.closed()).toEqual(['A']);
  });

  it('ends a kept device that is no longer live, and none that stands', async () => {
    const t = room(undefined, undefined, KEEPS);
    await t.select('A');
    await t.select('B');
    t.said('A', 'live');
    t.said('A', 'reconnecting');
    t.said('A', 'connecting');
    t.said('B', 'waiting');
    await turn();
    expect(t.closed()).toEqual([]);
    // a simulator shut down, or a phone asleep
    t.said('A', 'waiting');
    await turn();
    expect(t.closed()).toEqual(['A']);
  });

  it('opens again, once, a kept device whose stream ended as it was chosen again', async () => {
    const t = room(undefined, undefined, KEEPS);
    await t.select('A');
    await t.select('B');
    const again = t.select('A');
    t.said('A', 'waiting');
    await again;
    expect(t.opened()).toEqual(['A', 'B', 'A']);
    expect(t.closed()).toEqual(['A']);
    expect([...t.sessions]).toEqual(['B', 'A']);
  });

  it('keeps nothing of quick choices it never opened, and the device they started from stays kept', async () => {
    const t = room(undefined, undefined, KEEPS);
    await t.select('X');
    void t.select('A');
    void t.select('B');
    void t.select('C');
    await t.select('X');
    await turn();
    expect(t.opened()).toEqual(['X']);
    expect(t.closed()).toEqual([]);
  });

  it('keeps nothing of a device whose open failed', async () => {
    const t = room(
      undefined,
      (serial) => (serial === 'A' ? Promise.reject(new Error('no stream')) : Promise.resolve()),
      KEEPS,
    );
    // the room says what failed, as a note the window shows
    const failed = vi.fn();
    t.noted(failed);
    for (const serial of ['X', 'A', 'B', 'C']) await t.select(serial);
    await turn();
    // two simulators kept: X and B, and nothing of A counted
    expect(t.closed()).toEqual([]);
    expect(failed).toHaveBeenCalledOnce();
  });

  it('lets a kept device a question comes on go while a goal stands, and else leaves it to the window', async () => {
    const t = room(undefined, undefined, KEEPS, () => 'emulator');
    await t.select('emulator-5556');
    await t.select('emulator-5554');
    t.asked('emulator-5556');
    await turn();
    expect(t.closed()).toEqual([]);
    await openPath('emulator-5554', {
      path: 'reproduce_bug',
      dir: mkdtempSync(join(tmpdir(), 'appdyno-repro-')),
    });
    t.asked('emulator-5556');
    await turn();
    expect(t.closed()).toEqual(['emulator-5556']);
  });

  it('opens a device left while it opened once, and chosen again it stands on that stream', async () => {
    let opened = () => undefined as unknown;
    const t = room(
      undefined,
      (serial) =>
        serial === 'A' ? new Promise<void>((resolve) => (opened = resolve)) : Promise.resolve(),
      KEEPS,
    );
    void t.select('A');
    await turn();
    await t.select('B');
    const again = t.select('A');
    await turn();
    opened();
    await again;
    expect(t.opened()).toEqual(['A', 'B']);
    expect(t.closed()).toEqual([]);
  });

  it('ends every kept device before a pair opens, and keeps no side of a pair', async () => {
    const t = room(undefined, undefined, KEEPS);
    await t.select('A');
    await t.select('B');
    await t.pair('C', 'D');
    // a pair's sides stop with any session that ends: none is left to end under it
    expect(t.closed()).toEqual(['B', 'A']);
    await t.select('E');
    expect(t.closed()).toEqual(['B', 'A', 'C', 'D']);
  });

  it('ends a kept device that opens in a window of its own, and the device shown', async () => {
    const t = room(undefined, undefined, KEEPS);
    await t.select('A');
    await t.select('B');
    // this room's server has no command for a window: what was ended before it is what counts
    await t.open('A').catch(() => undefined);
    expect(t.closed()).toEqual(['A', 'B']);
  });

  it('keeps ready the device a place stands over, as one left for another device', async () => {
    const t = room(undefined, undefined, KEEPS);
    await t.select('A');
    await t.select();
    expect(t.closed()).toEqual([]);
    await t.select('A');
    expect(t.opened()).toEqual(['A']);
  });

  it('opens anew the device that stands here after its mirror gave up, as it is listed again or looked at again', async () => {
    const t = room(undefined, undefined, KEEPS);
    await t.select('A');
    t.listed('A');
    t.gaveUp('A');
    // its cable is pulled, and put back
    t.listed();
    t.listed('A');
    await vi.waitFor(() => expect(t.opened()).toEqual(['A', 'A']));
    t.gaveUp('A');
    t.looked('A');
    await vi.waitFor(() => expect(t.opened()).toEqual(['A', 'A', 'A']));
    // it stands and streams: a look at it opens nothing
    t.looked('A');
    t.listed();
    t.listed('A');
    await new Promise((r) => setTimeout(r, 20));
    expect(t.opened()).toHaveLength(3);
  });

  it('opens nothing anew of a device left since, one Try Again opened first, or one that waiting cannot help', async () => {
    const t = room(undefined, undefined, KEEPS);
    await t.select('A');
    t.gaveUp('A');
    await t.select('B');
    t.looked('A');
    t.gaveUp('B');
    // a person's Try Again was quicker
    t.sessions.add('B');
    t.looked('B');
    await new Promise((r) => setTimeout(r, 5));
    t.sessions.delete('B');
    t.gaveUp('B', 'no-hardware-decoder');
    t.looked('B');
    await new Promise((r) => setTimeout(r, 20));
    expect(t.opened()).toEqual(['A', 'B']);
  });

  it('opens a device whose open failed once it is looked at again, as another window had it', async () => {
    let held = true;
    const t = room(undefined, () =>
      held ? Promise.reject(new Error('another window has it')) : Promise.resolve(),
    );
    const heard = vi.fn();
    t.noted(heard);
    await t.select('A');
    expect(heard).toHaveBeenCalledOnce();
    held = false;
    t.looked('A');
    await vi.waitFor(() => expect(t.sessions.has('A')).toBe(true));
  });

  it('gives a device it keeps to the hub that asks for it, and keeps one with a capture or that it shows', async () => {
    const t = room(undefined, undefined, KEEPS);
    await t.select('A');
    await t.select('B');
    expect(t.gives('B')).toBe(false);
    const running = vi.spyOn(captures, 'read').mockReturnValue({} as never);
    expect(t.gives('A')).toBe(false);
    running.mockRestore();
    expect(t.gives('A')).toBe(true);
    await vi.waitFor(() => expect(t.closed()).toEqual(['A']));
  });
});
