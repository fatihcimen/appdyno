import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hostCan, decodePng, encodePng, inCall, must } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { Simctl } from '../src/simctl.js';
import { HelperProcess, HID_FIRST_ANSWER_MS } from '../src/simhelper.js';
import { onSurface, SimulatorMirror, turnsOf } from '../src/mirror-sim.js';
import { LEAN_LISTS } from '../src/lean-list.js';
import { launchdFiles } from '../src/sim-lean.js';
import { foldSent, SimulatorFold } from '../src/sim-fold.js';
import { hidKey, HID_MODIFIERS, usageOf } from '../src/simtouch.js';

const UDID = '11111111-2222-3333-4444-555555555555';

function setup(state = 'Booted', exec?: (args: string[]) => Promise<string>) {
  const calls: Record<string, unknown>[] = [];
  const helper = {
    closed: false,
    call: vi.fn((q: Record<string, unknown>) => {
      calls.push(q);
      return Promise.resolve({ ok: true });
    }),
    close: vi.fn(function (this: { closed: boolean }) {
      this.closed = true;
    }),
  };
  const start = vi.fn(() => Promise.resolve(helper as unknown as HelperProcess));
  const paste = vi.fn(() => Promise.resolve(undefined));
  const reader = {
    closed: false,
    orientation: 1,
    answer: true,
    call: vi.fn(function (this: { orientation: number; answer: boolean }) {
      return Promise.resolve({ ok: this.answer, orientation: this.orientation });
    }),
    close: vi.fn(function (this: { closed: boolean }) {
      this.closed = true;
    }),
  };
  const startReader = vi.fn(() => Promise.resolve(reader as unknown as HelperProcess));
  const mirror = new SimulatorMirror(
    UDID,
    { list: () => Promise.resolve([{ udid: UDID, state }]), exec } as unknown as Simctl,
    start,
    paste,
    startReader,
  );
  return { mirror, calls, helper, start, paste, reader, startReader };
}

describe('a simulator mirror', () => {
  it('says it is off, and offers the surface when booted', async () => {
    await expect(setup('Shutdown').mirror.check()).resolves.toEqual({
      ok: false,
      need: 'simulator-off',
    });
    await expect(setup().mirror.check()).resolves.toMatchObject({ ok: true });
    await expect(setup().mirror.open()).resolves.toMatchObject({ kind: 'surface', udid: UDID });
  });

  it("refuses with the reason of a helper that ended, which this Mac's does as it starts", async () => {
    const why = 'Failed to find service com.apple.coredevice.feature.remote.hid.digitizer';
    const start = () =>
      Promise.resolve(new HelperProcess('sh', ['-c', `echo "${why}" >&2; exit 3`]));
    const mirror = new SimulatorMirror(UDID, {} as Simctl, start, vi.fn(), vi.fn());
    for (const name of ['siri', 'appSwitch'])
      await expect(mirror.input({ kind: 'button', name })).rejects.toMatchObject({
        code: 'UNSUPPORTED',
        message: `the simulator's input helper ended: ${why}`,
      });
  });

  it("waits for the input helper's first answer longer than the helper waits for it", async () => {
    const { mirror, helper } = setup();
    await mirror.open();
    await vi.waitFor(() => expect(helper.call).toHaveBeenCalled());
    // a window opened again, as another helper of the simulator ends: the daemon's first answer came after 4 s
    expect(helper.call.mock.calls[0]).toEqual([{ op: 'ping' }, HID_FIRST_ANSWER_MS + 2_000]);
    await mirror.close();
  });

  it('readies the helper with the stream, and sends a touch with no wait for proof', async () => {
    const { mirror, calls, start } = setup();
    await mirror.open();
    await mirror.input({ kind: 'touch', p: 0, x: 0.25, y: 0.5 });
    expect(start).toHaveBeenCalledTimes(1);
    expect(calls).toEqual([
      { op: 'ping' },
      {
        op: 'touch',
        quick: true,
        events: [{ kind: 'touch', p: 0, x: 0.25, y: 0.5, at: 0 }],
      },
    ]);
  });

  it('starts one helper for many touches, and a new one after it ended', async () => {
    const { mirror, helper, start } = setup();
    await mirror.input({ kind: 'touch', p: 0, x: 0, y: 0 });
    await mirror.input({ kind: 'touch', p: 2, x: 0, y: 0 });
    expect(start).toHaveBeenCalledTimes(1);
    helper.closed = true;
    await mirror.input({ kind: 'touch', p: 0, x: 0, y: 0 });
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('a helper that refuses is a failed input, which the session counts', async () => {
    const { mirror, helper } = setup();
    helper.call.mockResolvedValueOnce({ ok: true });
    helper.call.mockResolvedValueOnce({ ok: false, error: 'dtuhidd did not answer' } as never);
    await expect(mirror.input({ kind: 'touch', p: 0, x: 0, y: 0 })).rejects.toThrow(/dtuhidd/);
  });

  it('types a US keyboard as keys, with shift where it needs it', async () => {
    const { mirror, calls } = setup();
    await mirror.input({ kind: 'text', s: 'aB' });
    expect(calls.slice(1)).toEqual([
      { op: 'keyboard', text: true },
      { op: 'keyState', page: 7, usage: 4, state: 1 },
      { op: 'keyState', page: 7, usage: 4, state: 2 },
      { op: 'keyState', page: 7, usage: 0xe1, state: 1 },
      { op: 'keyState', page: 7, usage: 5, state: 1 },
      { op: 'keyState', page: 7, usage: 5, state: 2 },
      { op: 'keyState', page: 7, usage: 0xe1, state: 2 },
    ]);
  });

  it('reaches a simulator pasteboard by the one way that checks its id', async () => {
    const pbcopy = vi.fn(() => Promise.resolve(undefined));
    const start = vi.fn(() => Promise.resolve(setup().helper as unknown as HelperProcess));
    const mirror = new SimulatorMirror(UDID, { pbcopy } as unknown as Simctl, start);
    await mirror.input({ kind: 'text', s: 'ş' });
    expect(pbcopy).toHaveBeenCalledWith(UDID, 'ş');
    await expect(new Simctl().pbcopy('x; rm', 'ş')).rejects.toThrow('not a simulator id');
  });

  it('types anything else by the pasteboard and command V', async () => {
    const { mirror, calls, paste } = setup();
    await mirror.input({ kind: 'text', s: 'şğ' });
    expect(paste).toHaveBeenCalledWith(UDID, 'şğ');
    // by the pasteboard, whatever the simulator's keyboard: none is given
    expect(calls[1]).toEqual({ op: 'keyState', page: 7, usage: 0xe3, state: 1 });
    expect(calls[2]).toEqual({ op: 'keyState', page: 7, usage: 0x19, state: 1 });
  });

  it('tells the window why a paste was refused, and presses no command V', async () => {
    const { mirror, calls, paste } = setup();
    const told: Record<string, unknown>[] = [];
    await mirror.open(undefined, undefined, (m) => told.push(m));
    const why = "Simulator's pasteboard sync would put this text on your Mac's clipboard";
    paste.mockRejectedValueOnce(new DeviceError('UNSUPPORTED', why));
    await expect(mirror.input({ kind: 'text', s: 'ş' })).rejects.toThrow(why);
    expect(told).toContainEqual({ op: 'note', text: why });
    expect(calls.filter((c) => c.op === 'keyState')).toEqual([]);
    await mirror.close();
  });

  it("gives the simulator the Mac's keyboard for keys and a US one for a text typed as keys, once a run", async () => {
    const { mirror, calls } = setup();
    const now = vi.spyOn(Date, 'now').mockReturnValue(10_000);
    await mirror.input({ kind: 'key', page: 7, usage: 4, state: 1 });
    await mirror.input({ kind: 'key', page: 7, usage: 4, state: 2 });
    now.mockReturnValue(10_900);
    await mirror.input({ kind: 'key', page: 7, usage: 5, state: 1 });
    // a paste in the run goes as US keys, and a key after it as the Mac's again
    await mirror.input({ kind: 'text', s: 'b' });
    await mirror.input({ kind: 'key', page: 7, usage: 6, state: 1 });
    // a button's key, as the home's, is no keyboard's
    await mirror.input({ kind: 'key', page: 12, usage: 0x40, state: 1 });
    now.mockReturnValue(12_000);
    await mirror.input({ kind: 'key', page: 7, usage: 7, state: 1 });
    now.mockRestore();
    expect(
      calls
        .slice(1)
        .map((c) =>
          c.op === 'keyState'
            ? `${String(c.usage)}:${String(c.state)}`
            : `${String(c.op)}${c.text ? ' text' : ''}`,
        ),
    ).toEqual([
      'keyboard',
      '4:1',
      '4:2',
      '5:1',
      'keyboard text',
      '5:1',
      '5:2',
      'keyboard',
      '6:1',
      '64:1',
      'keyboard',
      '7:1',
    ]);
  });

  it('types on where the language cannot be given', async () => {
    const { mirror, calls, helper } = setup();
    helper.call.mockResolvedValueOnce({ ok: true });
    helper.call.mockResolvedValueOnce({
      ok: false,
      error: "this Xcode's CoreSimulator gives a keyboard no language",
    } as never);
    await mirror.input({ kind: 'key', page: 7, usage: 4, state: 1 });
    expect(calls.at(-1)).toEqual({ op: 'keyState', page: 7, usage: 4, state: 1 });
  });

  it('passes a key as it came, up or down; a button by its name', async () => {
    const { mirror, calls } = setup();
    await mirror.input({ kind: 'key', page: 7, usage: 0x28, state: 1 });
    await mirror.input({ kind: 'button', name: 'home' });
    await mirror.input({ kind: 'button', name: 'no-such-button' });
    // a watch's crown: its press is home's, a turn the helper's own
    await mirror.input({ kind: 'button', name: 'crown' });
    await mirror.input({ kind: 'button', name: 'crownUp' });
    await mirror.input({ kind: 'button', name: 'crownDown' });
    expect(calls.slice(1)).toEqual([
      { op: 'keyboard' },
      { op: 'keyState', page: 7, usage: 0x28, state: 1 },
      { op: 'key', page: 12, usage: 0x40 },
      { op: 'key', page: 12, usage: 0x40 },
      { op: 'crown', delta: -20, count: 5 },
      { op: 'crown', delta: 20, count: 5 },
    ]);
  });

  it('says as Siri is pressed that it is off there, to the call and to the window, with the way back', async () => {
    const siri = LEAN_LISTS[27]?.off.find((g) => g.id === 'siri')?.jobs ?? [];
    const was = launchdFiles.folder;
    launchdFiles.folder = mkdtempSync(join(tmpdir(), 'appdyno-siri-launchd-'));
    const store = join(launchdFiles.folder, `com.apple.CoreSimulator.SimDevice.${UDID}`);
    const press = async () => {
      const { mirror, calls } = setup();
      const [notes, told] = [[] as string[], [] as unknown[]];
      await mirror.open(undefined, undefined, (m) => told.push(m));
      await inCall({ notes }, () => mirror.input({ kind: 'button', name: 'siri' }));
      await mirror.close();
      // it is pressed all the same, as a person would
      expect(calls.some((c) => c.op === 'key' || c.op === 'keyState')).toBe(true);
      return { notes, told };
    };
    try {
      expect((await press()).notes).toEqual([]);
      mkdirSync(store, { mode: 0o700 });
      writeFileSync(
        join(store, 'disabled.plist'),
        `<plist version="1.0"><dict>${siri.map((j) => `<key>${j}</key><true/>`).join('')}</dict></plist>`,
      );
      const text = `this simulator's Siri is off, so it does not answer: appdyno simulator features ${UDID} --on siri turns that on from its next boot`;
      const { notes, told } = await press();
      expect(notes).toEqual([text]);
      // the window is a person's: it names what they press, where the answer names the command
      expect(told).toContainEqual({
        op: 'note',
        text: "Siri is off on this simulator. Lighter… in its row's menu turns it on.",
      });
    } finally {
      launchdFiles.folder = was;
    }
  });

  it('closes what it started; twice is once', async () => {
    const { mirror, helper } = setup();
    await mirror.close();
    await mirror.input({ kind: 'touch', p: 0, x: 0, y: 0 });
    await mirror.close();
    await mirror.close();
    expect(helper.close).toHaveBeenCalledTimes(1);
  });
});

describe('a simulator that turns', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const check = () => vi.advanceTimersByTimeAsync(250);

  it('says to stand the picture up on a change only, and a next start begins turned', async () => {
    const { mirror, reader, startReader } = setup();
    const told: Record<string, unknown>[] = [];
    await expect(mirror.open(undefined, undefined, (m) => told.push(m))).resolves.toMatchObject({
      turns: 0,
    });
    await check();
    expect(told).toEqual([]);
    reader.orientation = 3;
    await check();
    await check();
    expect(told).toEqual([{ op: 'turns', turns: 1 }]);
    reader.orientation = 0;
    await check();
    expect(told).toHaveLength(1);
    await expect(mirror.open(undefined, undefined, (m) => told.push(m))).resolves.toMatchObject({
      turns: 1,
    });
    expect(startReader).toHaveBeenCalledTimes(1);
    await mirror.close();
    const asked = reader.call.mock.calls.length;
    await check();
    expect(reader.call.mock.calls.length).toBe(asked);
    expect(reader.close).toHaveBeenCalledTimes(1);
    await mirror.close();
  });

  it('asks nothing of its turns while no window shows it, and asks again once one does', async () => {
    const { mirror, reader, startReader } = setup();
    const told: Record<string, unknown>[] = [];
    // kept ready in the hub, out of sight: its stream goes on, and its turns were asked 4 times a second
    mirror.inSight(false);
    await mirror.open(undefined, undefined, (m) => told.push(m));
    reader.orientation = 3;
    await check();
    await check();
    expect(startReader).not.toHaveBeenCalled();
    expect(told).toEqual([]);
    mirror.inSight(true);
    await check();
    await check();
    expect(told).toEqual([{ op: 'turns', turns: 1 }]);
    await mirror.close();
  });

  it('a touch on the stood-up picture lands where the surface has that point', async () => {
    const { mirror, calls, reader } = setup();
    await mirror.open();
    reader.orientation = 3;
    await check();
    await mirror.input({ kind: 'touch', p: 0, x: 0.25, y: 0.5, x2: 1, y2: 0 });
    expect(calls.at(-1)).toMatchObject({
      events: [{ p: 0, x: 0.5, y: 0.25, x2: 1, y2: 1, at: 0 }],
    });
  });

  it('leaves a failed read helper alone for a while, keeps what it knew, and starts it again', async () => {
    const { mirror, reader, startReader } = setup();
    const told: Record<string, unknown>[] = [];
    await mirror.open(undefined, undefined, (m) => told.push(m));
    reader.orientation = 4;
    await check();
    expect(told).toEqual([{ op: 'turns', turns: 3 }]);
    reader.answer = false;
    reader.closed = true;
    reader.orientation = 0;
    await check();
    expect(startReader).toHaveBeenCalledTimes(2);
    await check();
    await check();
    expect(startReader).toHaveBeenCalledTimes(2);
    expect(told).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(startReader).toHaveBeenCalledTimes(3);
    await mirror.close();
  });

  it('a read helper that will not start costs nothing but the turn', async () => {
    const { mirror, startReader } = setup();
    startReader.mockRejectedValueOnce(new Error('no compiler'));
    await expect(mirror.open()).resolves.toMatchObject({ turns: 0 });
    await check();
    await check();
    expect(startReader).toHaveBeenCalledTimes(1);
    await mirror.close();
  });

  it('knows its orientations, and nothing else', () => {
    expect([1, 2, 3, 4].map(turnsOf)).toEqual([0, 2, 1, 3]);
    expect(turnsOf(0)).toBeUndefined();
    expect(turnsOf(5)).toBeUndefined();
  });

  it('goes from a stood-up point to the surface, and a quarter turn takes the corners round', () => {
    expect(onSurface(0.25, 0.75, 0)).toEqual({ x: 0.25, y: 0.75 });
    expect(onSurface(0, 0, 1)).toEqual({ x: 1, y: 0 });
    expect(onSurface(1, 0, 1)).toEqual({ x: 1, y: 1 });
    expect(onSurface(0, 0, 2)).toEqual({ x: 1, y: 1 });
    expect(onSurface(0, 0, 3)).toEqual({ x: 0, y: 1 });
    expect(onSurface(1, 0, 3)).toEqual({ x: 0, y: 0 });
  });
});

describe("a simulator's picture", () => {
  /** The surface as simctl gives it, two pixels across: red at the left, blue at the right. */
  const surface = encodePng({
    width: 2,
    height: 1,
    channels: 3,
    data: Uint8Array.from([255, 0, 0, 0, 0, 255]),
  });
  /** Its pixels top to bottom, left to right, by their colour. */
  const pixels = (png: Buffer) => {
    const image = must(decodePng(png), 'a picture');
    const at = Array.from({ length: image.width * image.height }, (_, i) =>
      image.data[i * image.channels] ? 'red' : 'blue',
    );
    return { w: image.width, h: image.height, at };
  };

  // macOS's sips turns the picture
  it.runIf(hostCan('iOS'))(
    'stands up as the app in front does, as the surface it is taken from does not turn',
    async () => {
      const exec = vi.fn((args: string[]) => {
        writeFileSync(must(args.at(-1), 'a file'), surface);
        return Promise.resolve('');
      });
      const { mirror, reader } = setup('Booted', exec);
      const shot = async () => pixels(must(await mirror.screenshot('png'), 'a picture').data);
      expect(await shot()).toEqual({ w: 2, h: 1, at: ['red', 'blue'] });
      // turned right, as a quarter turn to the left stands it up: its right edge goes to the top
      reader.orientation = 3;
      expect(await shot()).toEqual({ w: 1, h: 2, at: ['blue', 'red'] });
      reader.orientation = 4;
      expect(await shot()).toEqual({ w: 1, h: 2, at: ['red', 'blue'] });
      reader.orientation = 2;
      expect(await shot()).toEqual({ w: 2, h: 1, at: ['blue', 'red'] });
      // what will not say how it stands leaves the picture as it is
      reader.answer = false;
      expect(await shot()).toEqual({ w: 2, h: 1, at: ['red', 'blue'] });
      await mirror.close();
    },
  );

  it('pictures and touches the display a foldable shows: simctl asks which, and it comes as it stands', async () => {
    const asked: string[][] = [];
    const exec = vi.fn((args: string[]) => {
      asked.push(args);
      if (!args.some((a) => a.startsWith('--display=')))
        return Promise.reject(new Error('--display=1 LCD (primary) 1398x2034 Invalid argument'));
      writeFileSync(must(args.at(-1), 'a file'), surface);
      return Promise.resolve('');
    });
    const calls: Record<string, unknown>[] = [];
    const hid = {
      closed: false,
      call: (q: Record<string, unknown>) => (calls.push(q), Promise.resolve({ ok: true })),
      close: vi.fn(),
    };
    // open: the app in front lies on its side, and the system frame is not the cover's
    const reader = {
      closed: false,
      call: () =>
        Promise.resolve({ ok: true, orientation: 4, screen: [155.33, 226], main: [466, 678] }),
      close: vi.fn(),
    };
    const display = (id: number, active: boolean) => ({
      id,
      active,
      main: id === 1,
      w: 466,
      h: 678,
      px: '1398x2034',
      scale: 3,
    });
    const mirror = new SimulatorMirror(
      UDID,
      { exec } as unknown as Simctl,
      () => Promise.resolve(hid as unknown as HelperProcess),
      vi.fn(),
      () => Promise.resolve(reader as unknown as HelperProcess),
      () => Promise.resolve([display(1, false), display(3, true)]),
    );
    const shot = pixels(must(await mirror.screenshot('png'), 'a picture').data);
    // not turned again, as the app's orientation would have it
    expect(shot).toEqual({ w: 2, h: 1, at: ['red', 'blue'] });
    expect(asked.map((a) => a.filter((w) => w.startsWith('--display=')))).toEqual([
      [],
      ['--display=3'],
    ]);
    const told: unknown[] = [];
    await mirror.open(undefined, undefined, (m) => told.push(m));
    // with the display's own size: a window opened on a still screen has no frame to find it by
    await vi.waitFor(() => expect(told).toEqual([{ op: 'turns', turns: 3, w: 1398, h: 2034 }]), {
      timeout: 3_000,
    });
    await mirror.input({ kind: 'touch', p: 0, x: 40 / 951, y: 129 / 669 });
    const touch = must(
      calls.find((q) => q.op === 'touch'),
      'a touch',
    ) as { target?: number; events: { x: number; y: number }[] };
    expect(touch.target).toBe(3);
    expect(touch.events[0]?.x).toBeCloseTo(0.193, 3);
    expect(touch.events[0]?.y).toBeCloseTo(0.958, 3);
    await mirror.close();
  });
});

describe("a foldable simulator's window", () => {
  const DUO = '99999999-2222-3333-4444-555555555555';
  /** A Duo as its read helper and devicectl tell it, open or closed as a case sets it, and a mirror of it. */
  const duo = () => {
    const now = { open: false, reads: [] as Record<string, unknown>[] };
    const reader = {
      closed: false,
      call: () =>
        Promise.resolve(
          now.reads.shift() ??
            (now.open
              ? { ok: true, orientation: 4, screen: [951, 669], main: [466, 678] }
              : { ok: true, orientation: 1, screen: [466, 678], main: [466, 678] }),
        ),
      close: vi.fn(),
    };
    const hid = { closed: false, call: () => Promise.resolve({ ok: true }), close: vi.fn() };
    const display = (id: number) => ({
      id,
      active: (id === 3) === now.open,
      main: id === 1,
      w: id === 1 ? 466 : 669,
      h: id === 1 ? 678 : 951,
      px: id === 1 ? '1398x2034' : '2007x2853',
      scale: 3,
    });
    const mirror = () =>
      new SimulatorMirror(
        DUO,
        {} as unknown as Simctl,
        () => Promise.resolve(hid as unknown as HelperProcess),
        vi.fn(),
        () => Promise.resolve(reader as unknown as HelperProcess),
        () => Promise.resolve([display(1), display(3)]),
      );
    return { now, mirror, displays: () => Promise.resolve([display(1), display(3)]) };
  };
  const COVER = { op: 'turns', turns: 0, w: 1398, h: 2034 };
  const INNER = { op: 'turns', turns: 3, w: 2007, h: 2853 };

  it('names the display shown and its turns in one word, the cover as well as the inner one', async () => {
    const { now, mirror } = duo();
    const m = mirror();
    const told: unknown[] = [];
    await m.open(undefined, undefined, (x) => told.push(x));
    await vi.waitFor(() => expect(told).toEqual([COVER]));
    now.open = true;
    await vi.waitFor(() => expect(told).toEqual([COVER, INNER]));
    // closed again: the cover by its size, or a present of the inner display going dark would take the window
    now.open = false;
    await vi.waitFor(() => expect(told).toEqual([COVER, INNER, COVER]));
    await m.close();
  });

  it('names the cover as the inner display stands up while it closes, as devicectl has it, and an inner display held so as one', async () => {
    const { now, mirror } = duo();
    now.open = true;
    const m = mirror();
    const told: unknown[] = [];
    await m.open(undefined, undefined, (x) => told.push(x));
    await vi.waitFor(() => expect(told).toEqual([INNER]));
    // closing: the app stands up on the inner display, under the fixture's Dialog for 3.9 to 4.1 s after the cover took
    // over; devicectl has the cover from the first such read, and the cover is named then
    const standing = { ok: true, orientation: 1, screen: [669, 951], main: [466, 678] };
    now.reads.push(...Array<typeof standing>(16).fill(standing));
    now.open = false;
    await new Promise((r) => setTimeout(r, 800));
    expect(told).toEqual([INNER, COVER]);
    await new Promise((r) => setTimeout(r, 600));
    expect(told).toEqual([INNER, COVER]);
    now.reads.splice(0);
    // opened again and held upright: devicectl still lists the inner display, and the turn is taken
    now.open = true;
    await vi.waitFor(() => expect(told).toEqual([INNER, COVER, INNER]));
    now.reads.push(standing, standing, standing, standing);
    const held = { op: 'turns', turns: 0, w: 2007, h: 2853 };
    await vi.waitFor(() => expect(told).toEqual([INNER, COVER, INNER, held]));
    await m.close();
  });

  it('tells its window of each fold sent here as it goes out, and of none once closed', async () => {
    const m = duo().mirror();
    const told: unknown[] = [];
    await m.open(undefined, undefined, (x) => told.push(x));
    await foldSent(DUO);
    await m.close();
    await foldSent(DUO);
    expect(told.filter((x) => (x as { op: string }).op === 'tick')).toEqual([
      { op: 'tick', fold: true },
    ]);
  });

  it('takes the inner display upright, read as an app on the cover starts again, as no change while devicectl has the cover', async () => {
    const { now, mirror } = duo();
    const m = mirror();
    const told: unknown[] = [];
    await m.open(undefined, undefined, (x) => told.push(x));
    await vi.waitFor(() => expect(told).toEqual([COVER]));
    // the app stopped on the closed device: a read says the inner display, upright, which the window showed for 0.2 s
    const standing = { ok: true, orientation: 1, screen: [669, 951], main: [466, 678] };
    now.reads.push(standing, standing);
    await new Promise((r) => setTimeout(r, 800));
    expect(told).toEqual([COVER]);
    // opened and held upright: devicectl lists the inner display, and it is taken with its turn
    now.open = true;
    now.reads.push(standing, standing, standing, standing);
    await vi.waitFor(() =>
      expect(told.slice(0, 2)).toEqual([COVER, { op: 'turns', turns: 0, w: 2007, h: 2853 }]),
    );
    await m.close();
  });

  it('starts a window opened after a fold set with none open on the display the fold left shown', async () => {
    const { now, mirror, displays } = duo();
    now.open = true;
    const m = mirror();
    const told: unknown[] = [];
    await m.open(undefined, undefined, (x) => told.push(x));
    await vi.waitFor(() => expect(told).toEqual([INNER]));
    await m.close();
    // the session ends, and puts the fold back as it found it: chosen again, the window starts on the cover
    now.open = false;
    await new SimulatorFold(DUO, displays, (_degrees, done) => done().then(() => undefined)).set(
      'closed',
    );
    await expect(m.open()).resolves.toMatchObject({ turns: 0, w: 1398, h: 2034 });
    await m.close();
  });

  it('opens a window again on the display last shown, by its size, and tells it again at its first look', async () => {
    const { now, mirror } = duo();
    now.open = true;
    const m = mirror();
    const told: unknown[] = [];
    await m.open(undefined, undefined, (x) => told.push(x));
    await vi.waitFor(() => expect(told).toEqual([INNER]));
    await m.close();
    // Try Again and Reconnect: the same mirror, with its screen still, which presents nothing to find it by
    await expect(m.open(undefined, undefined, (x) => told.push(x))).resolves.toMatchObject({
      turns: 3,
      w: 2007,
      h: 2853,
    });
    await vi.waitFor(() => expect(told).toEqual([INNER, INNER]));
    await m.close();
    // another session's, as a device chosen again in the hub
    const other = mirror();
    await expect(other.open()).resolves.toMatchObject({ turns: 3, w: 2007, h: 2853 });
    await other.close();
  });
});

describe('a US keyboard', () => {
  it('knows its characters, and only those', () => {
    expect(usageOf('z')).toEqual({ usage: 0x1d, shift: false });
    expect(usageOf('Z')).toEqual({ usage: 0x1d, shift: true });
    expect(usageOf('1')).toEqual({ usage: 0x1e, shift: false });
    expect(usageOf('!')).toEqual({ usage: 0x1e, shift: true });
    expect(usageOf('0')).toEqual({ usage: 0x27, shift: false });
    expect(usageOf(')')).toEqual({ usage: 0x27, shift: true });
    expect(usageOf('/')).toEqual({ usage: 0x38, shift: false });
    expect(usageOf('?')).toEqual({ usage: 0x38, shift: true });
    expect(usageOf('ş')).toBeUndefined();
  });

  it('presses a letter, a digit or a named key, and holds what a shortcut holds', () => {
    expect(hidKey('a')).toEqual({ page: 7, usage: 0x04 });
    expect(hidKey('0')).toEqual({ page: 7, usage: 0x27 });
    expect(hidKey('arrowUp')).toEqual({ page: 7, usage: 0x52 });
    expect(hidKey('back')).toBeUndefined();
    expect(HID_MODIFIERS.command).toBe(0xe3);
  });
});
