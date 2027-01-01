import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must, startOf, type Device, type Mirror, type ViewerLink } from '@appdyno/core';
import {
  bringForward,
  DEFAULT_POLICY,
  handedOver,
  liveMirror,
  type MirrorFile,
  ServerContext,
  writeMirrorFile,
} from '@appdyno/ops';
import { afterEach, beforeEach, expect, it, type Mock, vi } from 'vitest';
import { hubDevices } from '../src/hub-list.js';
import { movieWhenAsked } from '../src/movie-asked.js';
import { Parent } from '../src/parent.js';
import type { MovieEnd } from '../src/window-movie.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-state-')));
});
afterEach(() => vi.unstubAllEnvs());

/** A parent over devices whose streams never come, each with a window of its own that hears what it is told. */
function parentOf(shown = vi.fn(), over: Partial<ConstructorParameters<typeof Parent>[1]> = {}) {
  const mirror: Mirror = {
    check: () => Promise.resolve({ ok: true, routes: ['test'] }),
    // no stream comes: what counts is what the session was told before it asked for one
    open: () => new Promise(() => undefined),
    keyframe: () => Promise.resolve(),
    input: () => Promise.resolve(),
    keyOf: () => undefined,
    close: () => Promise.resolve(),
    watch: () => () => undefined,
    inSight: shown,
  };
  const hardware = vi.fn(() =>
    Promise.resolve({ platform: 'ios', controls: [], model: 'iPhone 17', name: 'iPhone 17' }),
  );
  const ctx = new ServerContext(DEFAULT_POLICY, []);
  vi.spyOn(ctx, 'deviceFor').mockImplementation(
    (serial) =>
      ({
        serial,
        mirror,
        hardware,
        close: vi.fn(),
      }) as unknown as Device,
  );
  /** What each window was told, by device. */
  const sent = new Map<string, Mock<ViewerLink['send']>>();
  /** Says to this side what a device's window says. */
  const says = new Map<string, Parameters<ViewerLink['onMessage']>[0]>();
  const log = vi.fn<(line: string) => void>();
  const linkOf = (serial: string): ViewerLink => {
    const send = vi.fn<ViewerLink['send']>();
    sent.set(serial, send);
    const onMessage = vi.fn((hear: Parameters<ViewerLink['onMessage']>[0]) => {
      says.set(serial, hear);
    });
    return { send, onMessage, onExit: vi.fn(), kill: vi.fn() };
  };
  const parent = new Parent(ctx, {
    serials: [],
    max: 2,
    options: { quality: 'auto' },
    headless: true,
    viewer: (serial) => () => Promise.resolve(linkOf(serial)),
    noInput: false,
    focus: false,
    inputOnClick: false,
    log,
    ...over,
  });
  /** Each device whose window was told to raise. */
  const raised = () =>
    [...sent]
      .filter(([, send]) => send.mock.calls.some(([m]) => m.op === 'raise'))
      .map(([serial]) => serial);
  return { parent, raised, sent, says, log, hardware };
}

it('opens a device the room keeps out of sight with its stream told so, and tells it again as it shows', async () => {
  const shown = vi.fn();
  const { parent } = parentOf(shown);
  // left while it opened: kept ready, out of sight
  parent.shown('S', false);
  await parent.open('S');
  expect(shown.mock.calls).toEqual([[false]]);
  parent.shown('S', true);
  expect(shown.mock.calls).toEqual([[false], [true]]);
  await parent.stopAll('done');
});

it('raises a device kept out of sight only where another process asked for that device, and tells the room', async () => {
  const { parent, raised, sent } = parentOf();
  const asked = vi.fn();
  parent.onAsk = asked;
  await parent.open('S');
  await parent.open('T');
  parent.shown('S', false);
  parent.raise();
  expect(raised()).toEqual(['T']);
  expect(asked).not.toHaveBeenCalled();
  // `mirror open` on S finds the hub's file in its name: S's ask, and the signal, which a child takes here
  const child = spawn('/bin/sleep', ['30']);
  const ended = new Promise((done) => child.on('exit', done));
  bringForward({ pid: must(child.pid, 'pid'), serial: 'S' } as MirrorFile);
  await ended;
  // T, which opened after it, was raised last, and the hub went straight back to T
  for (const send of sent.values()) send.mockClear();
  parent.raise();
  expect(raised()).toEqual(['S']);
  expect(asked).toHaveBeenCalledWith('S');
  await parent.stopAll('done');
});

it('gives a device it keeps to the hub that asks for it, and shows one it does not give', async () => {
  const { parent, raised } = parentOf();
  const gives = vi.fn(() => true);
  parent.onGive = gives;
  await parent.open('S');
  parent.shown('S', false);
  const ask = async () => {
    const child = spawn('/bin/sleep', ['30']);
    const ended = new Promise((done) => child.on('exit', done));
    void handedOver({ pid: must(child.pid, 'pid'), serial: 'S' } as MirrorFile, 0);
    await ended;
    parent.raise();
  };
  await ask();
  expect(gives).toHaveBeenCalledWith('S');
  expect(raised()).toEqual([]);
  // a capture runs on it
  gives.mockReturnValue(false);
  await ask();
  expect(raised()).toEqual(['S']);
  await parent.stopAll('done');
});

it('opens in the hub a device another hub keeps out of sight once that one let it go', async () => {
  const other = spawn('/bin/sleep', ['30']);
  const pid = must(other.pid, 'pid');
  const status = { state: 'paused' as const, since: 0, inputDropped: 0, inputFailed: 0 };
  const file = { pid, started: startOf(pid), session: 'other', serial: 'S', status, hub: true };
  writeMirrorFile({ ...file, kept: true });
  const { parent } = parentOf(undefined, { hub: true, nameOf: () => 'Pixel 9' });
  // the signal ends the one that held it, as its letting go would take its file away
  await parent.open('S');
  expect(parent.sessions.has('S')).toBe(true);
  await parent.stopAll('done');
});

it('says in the hub, by its name, that another window has a device, and brings that one forward for a person alone', async () => {
  const heard = vi.fn();
  const other = spawn(process.execPath, [
    '-e',
    "process.on('SIGUSR2', () => process.stdout.write('asked ')); process.stdout.write('up '); setInterval(() => undefined, 1000)",
  ]);
  other.stdout.on('data', (d: Buffer) => void heard(String(d)));
  const words = () => heard.mock.calls.flat().join('');
  await vi.waitFor(() => expect(words()).toBe('up '), { timeout: 5_000 });
  const pid = must(other.pid, 'pid');
  const status = { state: 'live' as const, since: 0, inputDropped: 0, inputFailed: 0 };
  writeMirrorFile({ pid, started: startOf(pid), session: 'other', serial: 'S', status });
  const { parent } = parentOf(undefined, { hub: true, nameOf: () => 'Pixel 9' });
  // tried again by itself
  await expect(parent.open('S', true)).rejects.toThrow(/another Appdyno window/);
  await new Promise((r) => setTimeout(r, 100));
  expect(words()).toBe('up ');
  await expect(parent.open('S')).rejects.toThrow(
    'Pixel 9 is open in another Appdyno window, which was brought forward',
  );
  await vi.waitFor(() => expect(words()).toBe('up asked '));
  other.kill();
});

it('logs a button of the window that no part of it takes, once by its name, and says nothing of one that is taken', async () => {
  const { parent, says, log } = parentOf();
  await parent.open('S');
  const say = must(says.get('S'), "the window's words");
  log.mockClear();
  say({ op: 'control', name: 'measureStop' });
  // as a window of another release would send it: before, the press came to nothing, with no word anywhere
  const other = { op: 'control', name: 'ofAnotherRelease' } as unknown as Parameters<typeof say>[0];
  say(other);
  say(other);
  expect(log.mock.calls).toEqual([
    ['S: the window sent "ofAnotherRelease", which nothing here takes'],
  ]);
  await parent.stopAll('done');
});

it('says in its file that it only records: it has no window for a person to go to', async () => {
  const { parent } = parentOf(undefined, { record: '/tmp/phone.mp4' });
  await parent.open('S');
  expect(liveMirror('S')).toMatchObject({ records: true });
  // what a hub lists of it, as another process's
  const file = must(liveMirror('S'), 'its file');
  writeMirrorFile({ ...file, pid: process.ppid, started: startOf(process.ppid) });
  const phone = { serial: 'S', state: 'device', ready: true };
  const ctx = new ServerContext(DEFAULT_POLICY, []);
  const listed = await hubDevices(
    ctx,
    () => Promise.resolve(undefined),
    Promise.resolve([]),
    Promise.resolve([phone]),
  );
  expect(listed).toMatchObject([{ id: 'S', mirrored: true, recorded: true }]);
  await parent.stopAll('done');
});

it('asks a device what it is only where the list does not know it: an iPhone takes over a second to say', async () => {
  const known = { platform: 'ios' as const, controls: [], name: 'Mine' };
  const { parent, hardware } = parentOf(undefined, {
    knownAs: (serial) => (serial === 'S' ? known : undefined),
  });
  await parent.open('S');
  expect(hardware).not.toHaveBeenCalled();
  await parent.open('T');
  expect(hardware).toHaveBeenCalledOnce();
  await parent.stopAll('done');
});

it('writes its file for what changed at once, and for the numbers of each second every 10 s', async () => {
  const { parent, says } = parentOf();
  await parent.open('S');
  const say = must(says.get('S'), "the window's words");
  const numbers = (shown: number) => say({ op: 'stats', decoded: 0, shown });
  const kept = () => liveMirror('S')?.status;
  let now = Date.now();
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
  try {
    // the first are told at once: a caller reads "no numbers yet" until then
    numbers(1);
    expect(kept()?.stats).toMatchObject({ shown: 1 });
    for (let s = 2; s <= 9; s++) {
      now += 1_000;
      numbers(s);
    }
    expect(kept()?.stats).toMatchObject({ shown: 1 });
    now += 2_000;
    numbers(11);
    expect(kept()?.stats).toMatchObject({ shown: 11 });
    // a person's touch is told with the second it was in, as it always was
    now += 1_000;
    say({ op: 'touch', p: 0, x: 0.5, y: 0.5 });
    numbers(12);
    expect(kept()).toMatchObject({ stats: { shown: 12 }, touchedAt: expect.any(Number) as number });
  } finally {
    clock.mockRestore();
    await parent.stopAll('done');
  }
});

it("says in its file where a device stands in the hub's window, which no other process may end for one device", async () => {
  const alone = parentOf().parent;
  await alone.open('S');
  expect(liveMirror('S')).not.toHaveProperty('hub');
  await alone.stopAll('done');
  const { parent } = parentOf(undefined, { hub: true });
  await parent.open('T');
  expect(liveMirror('T')).toMatchObject({ hub: true, pid: process.pid });
  await parent.stopAll('done');
});

it("makes a recorder's movie in the window that has the phone's one stream, and opens none of its own", async () => {
  // the window of another process, which streams the phone
  const at = { pid: process.ppid, started: startOf(process.ppid), session: 's', serial: 'S' };
  const status = { state: 'live', since: 0 } as unknown as MirrorFile['status'];
  writeMirrorFile({ ...at, status, hub: true });
  let itself: ((end: MovieEnd) => void) | undefined;
  const stop = vi.fn(() => Promise.resolve({ kept: true, what: '12 frames' }));
  const look = movieWhenAsked(
    'S',
    () => true,
    (_file, ended) => {
      itself = ended;
      return Promise.resolve(stop);
    },
  );
  const looks = setInterval(look, 10);
  // a signal to come forward would end the process that stands for the window here
  const kill = process.kill.bind(process);
  const signals = vi
    .spyOn(process, 'kill')
    .mockImplementation((pid, signal) => signal === 'SIGUSR2' || kill(pid, signal));
  try {
    const record = { headless: true, record: '/tmp/phone.mp4' };
    const one = parentOf(undefined, record);
    await one.parent.open('S');
    expect(one.log).toHaveBeenCalledWith('S: recording to /tmp/phone.mp4');
    expect(one.parent.sessions.size).toBe(0);
    await one.parent.stopAll('asked to stop');
    await one.parent.done.get('S');
    expect(one.log).toHaveBeenLastCalledWith('S: recorded 12 frames');
    expect(one.parent.failed).toBe(false);
    // one the window ended is over by itself, and says why once
    const two = parentOf(undefined, record);
    await two.parent.open('S');
    itself?.({ kept: true, what: '90 frames', why: 'the stream ended' });
    await two.parent.done.get('S');
    expect(two.log.mock.calls.map(([line]) => line)).toEqual([
      'S: recording to /tmp/phone.mp4',
      'S: recorded 90 frames: the stream ended',
    ]);
    // the window stayed where it was: nothing asked it to come forward
    expect(signals.mock.calls.filter(([, signal]) => signal === 'SIGUSR2')).toEqual([]);
  } finally {
    clearInterval(looks);
    signals.mockRestore();
  }
});
