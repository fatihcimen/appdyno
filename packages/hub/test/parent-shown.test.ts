import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must, type Device, type Mirror, type ViewerLink } from '@appdyno/core';
import {
  bringForward,
  DEFAULT_POLICY,
  liveMirror,
  type MirrorFile,
  ServerContext,
} from '@appdyno/ops';
import { afterEach, beforeEach, expect, it, type Mock, vi } from 'vitest';
import { Parent } from '../src/parent.js';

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
  return { parent, raised, says, log, hardware };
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
  const { parent, raised } = parentOf();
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
  parent.raise();
  expect(raised()).toEqual(['S', 'T']);
  expect(asked).toHaveBeenCalledWith('S');
  await parent.stopAll('done');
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
