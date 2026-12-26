import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
  Device,
  DeviceProvider,
  NewDevice,
  Startable,
  ViewerLink,
  ViewerMessage,
  ViewerStart,
  VirtualCatalog,
  VirtualDevices,
} from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callSignal, MirrorSession, must, NEEDS, reportProgress, startOf } from '@appdyno/core';
import { FakeClock, FakeMirror, flush } from '@appdyno/testing/mirror-fakes.js';
import { hubArgs, runHub, type Stage, stageHeard, stageLink } from '../src/hub.js';
import { CREATE_REFUSED, hubDevices, type HubDevice } from '../src/hub-list.js';
import { Parent } from '../src/parent.js';
import {
  DEFAULT_POLICY,
  FOCUS_SIGNAL,
  noticesOn,
  removeMirrorFile,
  ServerContext,
  writeMirrorFile,
} from '@appdyno/ops';

class Simulated implements VirtualDevices {
  readonly kind = 'simulator';
  readonly platform = 'ios';
  all: Startable[] = [
    { id: 'A', name: 'iPhone 17', state: 'stopped', model: 'iPhone 17' },
    { id: 'B', name: 'iPad Air', state: 'running', serial: 'B', model: 'iPad Air' },
  ];
  boot = vi.fn((id: string) => Promise.resolve(id));
  shutdown = vi.fn(() => Promise.resolve(undefined));
  startable = () => Promise.resolve(this.all);
  catalog = vi.fn((): Promise<VirtualCatalog | undefined> =>
    Promise.resolve({ models: [{ id: 'm', name: 'M' }], systems: [] }),
  );
  create = vi.fn((d: NewDevice) => Promise.resolve(d.name));
}

const phone = { serial: 'R58M', state: 'device', ready: true, model: 'SM-S918B' };

function context(
  virtual: VirtualDevices,
  connected = [phone],
  mirrorCommand?: string[],
  policy = DEFAULT_POLICY,
) {
  const provider: DeviceProvider = {
    list: () => Promise.resolve(connected),
    handles: () => true,
    open: () =>
      ({
        hardware: () =>
          Promise.resolve({
            platform: 'android',
            controls: [],
            model: 'SM-S918B',
            name: 'Galaxy S23 Ultra',
          }),
      }) as unknown as Device,
    virtual,
  };
  return new ServerContext(policy, [provider], { ...(mirrorCommand && { mirrorCommand }) });
}

/** A hub's window, as a test holds it. */
function window() {
  let listener: (m: ViewerMessage) => void = () => undefined;
  let ended: (tail: string) => void = () => undefined;
  const told: Record<string, unknown>[] = [];
  const link: ViewerLink = {
    send: (m) => told.push(m),
    onMessage: (l) => (listener = l),
    onExit: (l) => (ended = l),
    kill: () => ended(''),
  };
  return {
    link,
    told,
    say: (m: ViewerMessage) => listener(m),
    die: () => ended('it crashed'),
    close: () => {
      listener({ op: 'closed' });
      ended('');
    },
  };
}

const lastList = (told: Record<string, unknown>[]) =>
  told.findLast((m) => m.op === 'hub')?.devices as HubDevice[] | undefined;

describe('the hub', () => {
  let state: string;
  beforeEach(() => {
    state = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
    process.env.APPDYNO_STATE_DIR = state;
  });
  afterEach(() => rmSync(state, { recursive: true, force: true }));

  it('lists a phone as a person calls it, and each virtual device with its own state', async () => {
    const ctx = context(new Simulated());
    const devices = await hubDevices(ctx, async (s) => ctx.deviceFor(s).hardware());
    expect(devices.map((d) => [d.name, d.kind, d.state])).toEqual([
      ['Galaxy S23 Ultra', 'phone', 'running'],
      ['iPhone 17', 'simulator', 'stopped'],
      ['iPad Air', 'simulator', 'running'],
    ]);
  });

  it('asks each list at once, and keeps one order whichever answers first', async () => {
    const answer = new Map<string, () => void>();
    const held =
      <T>(what: string, value: T) =>
      () =>
        new Promise<T>((done) => answer.set(what, () => done(value)));
    const virtual = (kind: 'simulator' | 'emulator', id: string): VirtualDevices => ({
      kind,
      platform: kind === 'emulator' ? 'android' : 'ios',
      startable: held(kind, [{ id, name: id, state: 'stopped' }]),
      boot: (booted) => Promise.resolve(booted),
      shutdown: () => Promise.resolve(undefined),
    });
    const provider = (kind: 'simulator' | 'emulator', id: string): DeviceProvider => ({
      list: held(`${kind} list`, kind === 'emulator' ? [phone] : []),
      handles: () => true,
      open: () => ({ hardware: () => Promise.resolve(undefined) }) as unknown as Device,
      virtual: virtual(kind, id),
    });
    const ctx = new ServerContext(DEFAULT_POLICY, [
      provider('emulator', 'Pixel'),
      provider('simulator', 'iPhone'),
    ]);
    const rows = hubDevices(ctx, () => Promise.resolve(undefined));
    await vi.waitFor(() => expect(answer.size).toBe(4));
    for (const what of [...answer.keys()].reverse()) {
      must(answer.get(what), what)();
      await new Promise((settled) => setImmediate(settled));
    }
    expect((await rows).map((d) => d.id)).toEqual(['R58M', 'Pixel', 'iPhone']);
  });

  it('does not list a running virtual device twice', async () => {
    const ctx = context(new Simulated(), [
      { serial: 'B', state: 'booted', ready: true, model: '' },
    ]);
    const devices = await hubDevices(ctx, () => Promise.resolve(undefined));
    expect(devices.filter((d) => d.serial === 'B')).toHaveLength(1);
  });

  it('is one row for one phone, by its cable while it has one, and says how it is joined', async () => {
    const onCable = { serial: 'R58M', state: 'device', ready: true, link: 'USB' as const };
    const onWifi = {
      serial: 'adb-R58M-Ab._adb-tls-connect._tcp',
      state: 'device',
      ready: true,
      link: 'Wi-Fi' as const,
      sameAs: 'R58M',
    };
    const rows = (list: (typeof onCable | typeof onWifi)[], policy = DEFAULT_POLICY) =>
      hubDevices(
        new ServerContext(policy, [
          {
            list: () => Promise.resolve(list),
            handles: () => true,
            open: () => ({ hardware: () => Promise.resolve(undefined) }) as unknown as Device,
          },
        ]),
        () => Promise.resolve(undefined),
      ).then((devices) => devices.map((d) => [d.id, d.link, d.detail, d.sameAs]));
    expect(await rows([onCable, onWifi])).toEqual([['R58M', 'USB', '', undefined]]);
    // the sidebar knows it for the phone whose cable row went
    expect(await rows([onWifi])).toEqual([[onWifi.serial, 'Wi-Fi', 'Wi-Fi', 'R58M']]);
    // as a Samsung was, after its Wi-Fi went and came back
    const again = { ...onWifi, serial: 'adb-R58M-Ab (2)._adb-tls-connect._tcp' };
    expect(await rows([again, onWifi])).toEqual([[again.serial, 'Wi-Fi', 'Wi-Fi', 'R58M']]);
    expect(await rows([{ ...again, state: 'offline', ready: false }, onWifi])).toEqual([
      [onWifi.serial, 'Wi-Fi', 'Wi-Fi', 'R58M'],
    ]);
    const onlyItsName = { ...DEFAULT_POLICY, devices: /^adb-R58M-Ab\._adb-tls-connect\._tcp$/ };
    expect(await rows([again, onWifi], onlyItsName)).toEqual([
      [onWifi.serial, 'Wi-Fi', 'Wi-Fi', 'R58M'],
    ]);
  });

  it("says a phone's need in core's words, as its card does, for its row", async () => {
    const waiting = { serial: 'R58M', state: 'unauthorized', ready: false, link: 'USB' as const };
    const ctx = new ServerContext(DEFAULT_POLICY, [
      {
        list: () => Promise.resolve([waiting]),
        handles: () => true,
        need: () => Promise.resolve('not-trusted' as const),
        open: () => ({ hardware: () => Promise.resolve(undefined) }) as unknown as Device,
      },
    ]);
    const [row] = await hubDevices(ctx, () => Promise.resolve(undefined));
    expect([row?.need, row?.needSaid]).toEqual(['not-trusted', NEEDS['not-trusted'].title]);
  });

  it('leaves out what this server may not drive', async () => {
    const provider = new Simulated();
    const allowed = new ServerContext({ ...DEFAULT_POLICY, devices: /^R58M$/ }, [
      {
        list: () => Promise.resolve([phone]),
        handles: () => true,
        open: () => ({ hardware: () => Promise.resolve(undefined) }) as unknown as Device,
        virtual: provider,
      },
    ]);
    const devices = await hubDevices(allowed, () => Promise.resolve(undefined));
    expect(devices.map((d) => d.id)).toEqual(['R58M']);
  });

  it('asks nothing of what this server may not drive, as that refuses', async () => {
    const provider: DeviceProvider = {
      list: () => Promise.resolve([phone]),
      handles: () => true,
      open: () => ({ hardware: () => Promise.resolve(undefined) }) as unknown as Device,
      virtual: new Simulated(),
    };
    const ctx = new ServerContext({ ...DEFAULT_POLICY, devices: /^B$/ }, [provider]);
    const devices = await hubDevices(ctx, async (s) => ctx.deviceFor(s).hardware());
    expect(devices.map((d) => d.id)).toEqual(['B']);
  });

  it('starts, stops and makes what a person asks, by the driver it belongs to', async () => {
    const virtual = new Simulated();
    const { link, told, say, close } = window();
    const done = runHub(context(virtual), {
      focus: false,
      log: () => undefined,
      viewer: () => link,
    });
    await vi.waitFor(() => expect(lastList(told)).toBeDefined());
    say({ op: 'hub', action: 'start', id: 'A' });
    await vi.waitFor(() => expect(virtual.boot).toHaveBeenCalledWith('A'));
    say({ op: 'hub', action: 'stop', id: 'B' });
    await vi.waitFor(() => expect(virtual.shutdown).toHaveBeenCalledWith('B'));
    say({ op: 'hub', action: 'new', kind: 'simulator', name: 'n', model: 'm', system: 's' });
    await vi.waitFor(() => expect(virtual.create).toHaveBeenCalledOnce());
    close();
    expect(await done).toBe(0);
  });

  it("keeps the app's switch for notices where every server reads it, and starts its window showing it", async () => {
    const { link, told, say, close } = window();
    const done = runHub(context(new Simulated()), {
      focus: false,
      log: () => undefined,
      viewer: () => link,
    });
    await vi.waitFor(() => expect(lastList(told)).toBeDefined());
    expect(hubArgs({ focus: false })).toEqual(['--hub']);
    say({ op: 'hub', action: 'notices', on: false });
    await vi.waitFor(() => expect(noticesOn()).toBe(false));
    expect(hubArgs({ focus: false, behind: true })).toEqual(['--hub', '--notices-off', '--behind']);
    say({ op: 'hub', action: 'notices', on: true });
    await vi.waitFor(() => expect(noticesOn()).toBe(true));
    close();
    expect(await done).toBe(0);
  });

  it('makes no simulator under an allow list, as a new one could not be on it, and says why', async () => {
    const virtual = new Simulated();
    const { link, told, say, close } = window();
    const done = runHub(
      context(virtual, [phone], undefined, { ...DEFAULT_POLICY, devices: /^emulator-5554$/ }),
      { focus: false, log: () => undefined, viewer: () => link },
    );
    await vi.waitFor(() => expect(lastList(told)).toBeDefined());
    say({ op: 'hub', action: 'new', kind: 'simulator', name: 'n', model: 'm', system: 's' });
    await vi.waitFor(() =>
      expect(told).toContainEqual({
        op: 'hub',
        made: {
          kind: 'simulator',
          problem: expect.objectContaining({
            said: 'create is off while this server has a device allow list',
          }) as unknown,
        },
      }),
    );
    expect(virtual.create).not.toHaveBeenCalled();
    close();
    expect(await done).toBe(0);
  });

  it('passes what a place asks to what serves it, says its answer, and ends it with itself', async () => {
    const { link, told, say, close } = window();
    const end = vi.fn(() => Promise.resolve(undefined));
    const services = {
      act: vi.fn((m: Record<string, unknown>, tell: (said: Record<string, unknown>) => void) =>
        tell({ heard: m.do }),
      ),
      end,
    };
    const done = runHub(context(new Simulated()), {
      focus: false,
      log: () => undefined,
      viewer: () => link,
      services,
    });
    await vi.waitFor(() => expect(lastList(told)).toBeDefined());
    say({ op: 'hub', action: 'clients', do: 'list' });
    await vi.waitFor(() => expect(told).toContainEqual({ op: 'clients', heard: 'list' }));
    expect(end).not.toHaveBeenCalled();
    close();
    await done;
    expect(end).toHaveBeenCalledOnce();
  });

  it('ends on a stop that comes while it first lists the devices, as a phone slow to answer holds that up', async () => {
    const slow = new Simulated();
    let listed: (() => void) | undefined;
    slow.startable = () => new Promise((r) => (listed = () => r(slow.all)));
    const { link } = window();
    const done = runHub(context(slow), { focus: false, log: () => undefined, viewer: () => link });
    await vi.waitFor(() => expect(listed).toBeDefined());
    process.emit('SIGTERM');
    listed?.();
    expect(await done).toBe(0);
  });

  it('outlives another process asking for a window that stands in it', async () => {
    const { link, told, close } = window();
    const before = process.listenerCount(FOCUS_SIGNAL);
    const done = runHub(context(new Simulated()), {
      focus: false,
      log: () => undefined,
      viewer: () => link,
    });
    await vi.waitFor(() => expect(lastList(told)).toBeDefined());
    // a process with no handler of this signal is ended by it, and a client's `mirror open` sends it to a hub's pid
    expect(process.listenerCount(FOCUS_SIGNAL)).toBe(before + 1);
    close();
    await done;
    expect(process.listenerCount(FOCUS_SIGNAL)).toBe(before);
  });

  it('closes its streams beside what its services hold, not behind it', async () => {
    const { link, told, close } = window();
    const stopAll = vi.spyOn(Parent.prototype, 'stopAll');
    let held: () => void = () => undefined;
    const end = () => new Promise<void>((done) => (held = done));
    const services = { act: vi.fn(), end };
    const done = runHub(context(new Simulated()), {
      focus: false,
      log: () => undefined,
      viewer: () => link,
      services,
    });
    await vi.waitFor(() => expect(lastList(told)).toBeDefined());
    close();
    await vi.waitFor(() => expect(stopAll).toHaveBeenCalledOnce());
    held();
    await done;
    stopAll.mockRestore();
  });

  it('opens a window of its own as a process of its own', async () => {
    const said = join(state, 'args');
    const command = ['/bin/sh', '-c', `echo "$@" > ${said}.next && mv ${said}.next ${said}`, 'sh'];
    const { link, told, say, close } = window();
    const ctx = context(new Simulated(), [phone], command);
    const done = runHub(ctx, { focus: false, log: () => undefined, viewer: () => link });
    await vi.waitFor(() => expect(lastList(told)).toBeDefined());
    say({ op: 'hub', action: 'open', serial: 'R58M' });
    await vi.waitFor(() => expect(existsSync(said)).toBe(true));
    expect(readFileSync(said, 'utf8').trim()).toBe('--device R58M');
    close();
    await done;
  });

  it('leaves a device alone while its own window is on its way', async () => {
    const { link, told, say, close } = window();
    const ctx = context(new Simulated(), [phone], ['/usr/bin/true']);
    const open = vi.spyOn(ctx, 'deviceFor');
    const done = runHub(ctx, { focus: false, log: () => undefined, viewer: () => link });
    await vi.waitFor(() => expect(lastList(told)).toBeDefined());
    say({ op: 'hub', action: 'open', serial: 'R58M' });
    await new Promise((r) => setTimeout(r, 50));
    open.mockClear();
    say({ op: 'hub', action: 'select', serial: 'R58M' });
    await new Promise((r) => setTimeout(r, 50));
    expect(open).not.toHaveBeenCalled();
    close();
    await done;
  });

  it('tells the goal of the device chosen, and opens and closes one as the window asks', async () => {
    const { link, told, say, close } = window();
    const done = runHub(context(new Simulated()), {
      focus: false,
      log: () => undefined,
      viewer: () => link,
    });
    await vi.waitFor(() => expect(lastList(told)).toBeDefined());
    const goals = () => told.filter((m) => m.op === 'path');
    say({ op: 'hub', action: 'select', serial: 'R58M' });
    await vi.waitFor(() => expect(goals()).toEqual([{ op: 'path', serial: 'R58M' }]));
    say({ op: 'hub', action: 'path', do: 'open', serial: 'R58M', path: 'reproduce_bug' });
    await vi.waitFor(() => expect(goals().at(-1)?.view).toMatchObject({ path: 'reproduce_bug' }));
    say({ op: 'hub', action: 'path', do: 'close', serial: 'R58M' });
    await vi.waitFor(() => expect(goals().at(-1)).toEqual({ op: 'path', serial: 'R58M' }));
    close();
    await done;
  });

  it('tells every stream it holds that the Mac sleeps and wakes, which its window says once for them all', async () => {
    const { link, told, say, close } = window();
    const heard: Record<string, string[]> = {};
    // a stream as its session stands in the window: what its stage hears is all the session is told
    const open = vi.spyOn(Parent.prototype, 'open').mockImplementation(async function (
      this: Parent,
      serial: string,
    ) {
      const { viewer } = (this as unknown as { o: { viewer: (s: string) => ViewerStart } }).o;
      const stage = await viewer(serial)();
      stage.onMessage((m) => (heard[serial] ??= []).push(m.op));
    });
    const done = runHub(context(new Simulated()), {
      focus: false,
      log: () => undefined,
      viewer: () => link,
    });
    await vi.waitFor(() => expect(lastList(told)).toBeDefined());
    say({ op: 'hub', action: 'pair', serial: 'R58M', with: 'B' });
    await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(2));
    say({ op: 'sleep' });
    say({ op: 'wake' });
    say({ op: 'ready', stage: 'B' });
    expect(heard).toEqual({ R58M: ['sleep', 'wake'], B: ['sleep', 'wake', 'ready'] });
    close();
    await done;
    open.mockRestore();
  });

  it('says at once that a stage has ended once its window has, as a limit would hold the hub up for nothing', () => {
    let gone = false;
    const stage = stageLink(
      () => window().link,
      'R58M',
      new Map<string, Stage>(),
      () => gone,
      new Map<string, Stage[]>(),
    );
    const early = vi.fn();
    stage.onExit(early);
    expect(early).not.toHaveBeenCalled();
    gone = true;
    const late = vi.fn();
    stage.onExit(late);
    expect(late).toHaveBeenCalledOnce();
  });

  it('leaves the stage of a device chosen again to its new stream, where the one left before its picture would close it', async () => {
    const { link, told } = window();
    const stages = new Map<string, Stage>();
    const leaving = new Map<string, Stage[]>();
    const clock = new FakeClock();
    const stream = () =>
      new MirrorSession({
        mirror: new FakeMirror(),
        viewer: () =>
          Promise.resolve(
            stageLink(
              () => link,
              'A',
              stages,
              () => false,
              leaving,
            ),
          ),
        options: { quality: 'auto' },
        title: 'A',
        clock,
      });
    // left before its picture: the window had no stage to close, and says nothing of it
    const left = stream();
    await left.start();
    await left.stop('another device was chosen');
    const again = stream();
    await again.start();
    await flush();
    told.length = 0;
    await clock.advance(10_000);
    expect(told.filter((m) => m.op === 'quit')).toEqual([]);
  });

  it("gives a stage's goodbye to the stream that told it to quit, where the device's next stream took it for its own end", async () => {
    const { link, told } = window();
    const stages = new Map<string, Stage>();
    const leaving = new Map<string, Stage[]>();
    const clock = new FakeClock();
    const stream = () =>
      new MirrorSession({
        mirror: new FakeMirror(),
        viewer: () =>
          Promise.resolve(
            stageLink(
              () => link,
              'A',
              stages,
              () => false,
              leaving,
            ),
          ),
        options: { quality: 'auto' },
        title: 'A',
        clock,
      });
    const left = stream();
    await left.start();
    await flush();
    // its picture came: the window made its stage, which says goodbye once told to quit
    expect(told.some((m) => m.op === 'attach')).toBe(true);
    await left.stop('another device was chosen');
    const again = stream();
    await again.start();
    await flush();
    told.length = 0;
    stageHeard({ op: 'closed', stage: 'A' }, 'A', stages, leaving);
    await flush();
    expect(told.filter((m) => m.op === 'quit' || m.op === 'detach')).toEqual([]);
  });

  it('takes a device back as soon as its own window has come and gone', async () => {
    const started = join(state, 'started');
    const { link, told, say, close } = window();
    const ctx = context(new Simulated(), [phone], ['/bin/sh', '-c', `touch ${started}`, 'sh']);
    const done = runHub(ctx, { focus: false, log: () => undefined, viewer: () => link });
    await vi.waitFor(() => expect(lastList(told)).toBeDefined());
    say({ op: 'hub', action: 'open', serial: 'R58M' });
    // the window comes once it was started: one there before the open is brought forward, and this run is its pid
    await vi.waitFor(() => expect(existsSync(started)).toBe(true));
    writeMirrorFile({
      pid: process.ppid,
      started: startOf(process.ppid),
      session: 's',
      serial: 'R58M',
      status: { state: 'live', since: 1, inputDropped: 0, inputFailed: 0 },
    });
    await vi.waitFor(() => expect(lastList(told)?.[0]?.mirrored).toBe(true), { timeout: 5_000 });
    removeMirrorFile('R58M');
    // a stream of the fake is no matter here: only that it is asked for
    const open = vi.spyOn(ctx, 'deviceFor').mockRejectedValue(new Error('no stream here'));
    say({ op: 'hub', action: 'select', serial: 'R58M' });
    await vi.waitFor(() => expect(open).toHaveBeenCalled());
    close();
    await done;
  });

  it('comes back for a device chosen while its window was on its way, when that is over', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'], shouldAdvanceTime: true });
    const { link, told, say, close } = window();
    const ctx = context(new Simulated(), [phone], ['/usr/bin/true']);
    const open = vi.spyOn(ctx, 'deviceFor');
    const done = runHub(ctx, { focus: false, log: () => undefined, viewer: () => link });
    await vi.waitFor(() => expect(lastList(told)).toBeDefined());
    say({ op: 'hub', action: 'open', serial: 'R58M' });
    await vi.advanceTimersByTimeAsync(50);
    open.mockClear();
    // being asked is the point here: this phone has no stream to open
    open.mockImplementation(() => {
      throw new Error('no stream here');
    });
    say({ op: 'hub', action: 'select', serial: 'R58M' });
    await vi.advanceTimersByTimeAsync(50);
    expect(open).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(21_000);
    expect(open).toHaveBeenCalledWith('R58M');
    vi.useRealTimers();
    close();
    await done;
  });

  it('brings a window that died back, and stops after three in a minute', async () => {
    const windows = [window(), window(), window(), window()];
    const made = [...windows];
    const ctx = context(new Simulated());
    const done = runHub(ctx, {
      focus: false,
      log: () => undefined,
      viewer: () => must(made.shift(), 'a window').link,
    });
    const w = (i: number) => must(windows[i], `window ${i}`);
    await vi.waitFor(() => expect(lastList(w(0).told)).toBeDefined());
    w(0).die();
    await vi.waitFor(() => expect(lastList(w(1).told)).toBeDefined());
    w(1).die();
    w(2).die();
    w(3).die();
    expect(await done).toBe(0);
  });

  it('says why a thing asked could not be done, and goes on', async () => {
    const virtual = new Simulated();
    virtual.boot.mockRejectedValueOnce(new Error('no runtime'));
    const { link, told, say, close } = window();
    const done = runHub(context(virtual), {
      focus: false,
      log: () => undefined,
      viewer: () => link,
    });
    await vi.waitFor(() => expect(lastList(told)).toBeDefined());
    say({ op: 'hub', action: 'start', id: 'A' });
    await vi.waitFor(() => expect(told).toContainEqual({ op: 'note', text: 'no runtime' }));
    close();
    await done;
  });

  /** A hub run on `virtual`, its window, and what it says once it has listed. */
  async function hubOn(virtual: VirtualDevices, policy = DEFAULT_POLICY) {
    const win = window();
    const done = runHub(context(virtual, [phone], undefined, policy), {
      focus: false,
      log: () => undefined,
      viewer: () => win.link,
    });
    await vi.waitFor(() => expect(lastList(win.told)).toBeDefined());
    const choices = async (kind: string) => {
      win.say({ op: 'hub', action: 'choices', kind });
      const told = await vi.waitFor(() =>
        must(
          win.told.findLast((m) => m.choices),
          'its choices',
        ),
      );
      return (told.choices as Record<string, unknown>)[kind];
    };
    return { ...win, done, choices };
  }

  it('offers what can be made as the sheet opens, asking each time, as a tool may answer now that failed before', async () => {
    const virtual = new Simulated();
    virtual.catalog.mockRejectedValueOnce(
      Object.assign(new Error('No iOS runtime is installed'), {
        hint: 'Xcode, Settings, Components: get iOS, then try again',
      }),
    );
    const hub = await hubOn(virtual);
    expect(virtual.catalog).not.toHaveBeenCalled();
    expect(await hub.choices('simulator')).toEqual({
      problem: {
        said: 'No iOS runtime is installed',
        fix: 'Xcode, Settings, Components: get iOS, then try again',
      },
    });
    hub.told.length = 0;
    expect(await hub.choices('simulator')).toMatchObject({ models: [{ id: 'm' }] });
    hub.close();
    await hub.done;
  });

  it('says in the sheet why it makes none under a device allow list, before Create is pressed', async () => {
    const hub = await hubOn(new Simulated(), { ...DEFAULT_POLICY, devices: /^B$/ });
    expect(await hub.choices('simulator')).toMatchObject({
      models: [{ id: 'm' }],
      refused: CREATE_REFUSED,
    });
    hub.close();
    await hub.done;
  });

  it('says what it made, lists it, and starts it; and why not, to the sheet', async () => {
    const virtual = new Simulated();
    virtual.create.mockRejectedValueOnce(new Error('Incompatible device'));
    const hub = await hubOn(virtual);
    const ask = {
      op: 'hub',
      action: 'new',
      kind: 'simulator',
      name: 'C',
      model: 'm',
      system: 's',
    } as const;
    hub.say(ask);
    await vi.waitFor(() =>
      expect(hub.told).toContainEqual({
        op: 'hub',
        made: { kind: 'simulator', problem: { said: 'Incompatible device' } },
      }),
    );
    virtual.create.mockImplementationOnce((d: NewDevice) => {
      virtual.all = [...virtual.all, { id: d.name, name: d.name, state: 'stopped' }];
      return Promise.resolve(d.name);
    });
    hub.say(ask);
    await vi.waitFor(() => expect(virtual.boot).toHaveBeenCalledWith('C'));
    const made = hub.told.findIndex((m) => (m.made as { id?: string } | undefined)?.id === 'C');
    expect(made).toBeGreaterThan(-1);
    // listed before it is started, so the window can choose it
    expect(lastList(hub.told.slice(made))?.map((d) => d.id)).toContain('C');
    hub.close();
    await hub.done;
  });

  it("tells the sheet how far along one being made is, as its download goes, with the person's yes to that", async () => {
    const virtual = new Simulated();
    virtual.create.mockImplementationOnce((d: NewDevice) => {
      reportProgress('downloading the emulator: 210 of 421 MB', 0.5);
      return Promise.resolve(d.name);
    });
    const hub = await hubOn(virtual);
    hub.say({
      op: 'hub',
      action: 'new',
      kind: 'simulator',
      name: 'C',
      model: 'm',
      system: 's',
      fetch: true,
    });
    await vi.waitFor(() =>
      expect(hub.told).toContainEqual({
        op: 'hub',
        making: { kind: 'simulator', said: 'downloading the emulator: 210 of 421 MB', done: 0.5 },
      }),
    );
    expect(virtual.create).toHaveBeenCalledWith(expect.objectContaining({ fetch: true }));
    hub.close();
    await hub.done;
  });

  it('stops what the sheet makes at its Cancel, download and all, says it stopped, and makes and starts none', async () => {
    const virtual = new Simulated();
    virtual.create.mockImplementationOnce(
      () =>
        new Promise<string>((_, reject) => {
          callSignal()?.addEventListener('abort', () =>
            reject(new Error('cancelled by the client')),
          );
        }),
    );
    const hub = await hubOn(virtual);
    hub.say({
      op: 'hub',
      action: 'new',
      kind: 'simulator',
      name: 'C',
      model: 'm',
      system: 's',
      fetch: true,
    });
    await vi.waitFor(() => expect(virtual.create).toHaveBeenCalledOnce());
    hub.say({ op: 'hub', action: 'cancel', kind: 'simulator' });
    await vi.waitFor(() =>
      expect(hub.told).toContainEqual({
        op: 'hub',
        made: { kind: 'simulator', stopped: true },
      }),
    );
    expect(virtual.boot).not.toHaveBeenCalled();
    hub.close();
    await hub.done;
  });

  it('says why a kind has nothing, and that a slow tool is still asked, keeping every other list', async () => {
    const virtual = new Simulated();
    let answer: (found: Startable[]) => void = () => undefined;
    const startable = vi.spyOn(virtual, 'startable');
    startable.mockRejectedValueOnce(
      Object.assign(new Error("Xcode's license is not agreed to"), {
        hint: 'run `sudo xcodebuild -license accept` in a terminal, or open Xcode once and agree',
      }),
    );
    const hub = await hubOn(virtual);
    const kinds = () => hub.told.findLast((m) => m.kinds)?.kinds;
    expect(kinds()).toEqual([
      {
        kind: 'simulator',
        problem: {
          said: "Xcode's license is not agreed to",
          fix: 'run `sudo xcodebuild -license accept` in a terminal, or open Xcode once and agree',
        },
      },
    ]);
    // the phone is listed all the same
    expect(lastList(hub.told)?.map((d) => d.id)).toEqual(['R58M']);
    startable.mockImplementationOnce(() => new Promise((done) => (answer = done)));
    // what it said last stands meanwhile
    await vi.waitFor(() => expect(kinds()).toMatchObject([{ kind: 'simulator', waiting: true }]), {
      timeout: 10_000,
    });
    answer([]);
    virtual.catalog.mockResolvedValueOnce(undefined);
    await vi.waitFor(
      () =>
        expect(kinds()).toEqual([
          {
            kind: 'simulator',
            problem: { said: 'Xcode is not installed', fix: 'install Xcode from the App Store' },
          },
        ]),
      { timeout: 10_000 },
    );
    hub.close();
    await hub.done;
  }, 20_000);
});
