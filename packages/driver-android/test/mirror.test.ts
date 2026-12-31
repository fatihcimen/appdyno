import { DeviceError, KEY_USAGES } from '@appdyno/protocol';
import type { UsbPhone } from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import type { Adb } from '../src/adb.js';
import type { AndroidAgentLauncher } from '../src/agent.js';
import { AndroidMirror } from '../src/mirror.js';

const SERIAL = 'phone-1';

function setup(
  o: { state?: string | undefined; sdk?: number; on?: boolean; connect?: Error } = {},
) {
  const calls: [string, unknown][] = [];
  const status = {
    active: 0,
    on: o.on ?? true,
    w: 720,
    h: 1600,
    rotation: 0,
    modes: [],
    dropped: 0,
  };
  const rpc = {
    closed: false,
    call: vi.fn((method: string, params: unknown) => {
      calls.push([method, params]);
      return Promise.resolve({ result: method === 'stream.status' ? status : {} });
    }),
    close: vi.fn(function (this: { closed: boolean }) {
      this.closed = true;
    }),
  };
  const exec = vi.fn((_serial: string, _command: string) => Promise.resolve(String(o.sdk ?? 34)));
  const adb = {
    port: 5037,
    devices: () =>
      Promise.resolve(
        'state' in o && o.state === undefined
          ? []
          : [{ serial: SERIAL, state: o.state ?? 'device', props: {} }],
      ),
    exec,
  } as unknown as Adb;
  const connect = vi.fn(() => {
    if (o.connect) return Promise.reject(o.connect);
    return Promise.resolve({ rpc, hello: {}, started: false });
  });
  const launcher = {
    connect,
    address: () => Promise.resolve({ socket: 'appdyno_x', token: 'the-token' }),
  } as unknown as AndroidAgentLauncher;
  return {
    mirror: new AndroidMirror(adb, SERIAL, launcher),
    exec,
    rpc,
    calls,
    status,
    launcher,
    connect,
  };
}

describe('an Android mirror', () => {
  it('says once for each picture that a device cannot keep up', async () => {
    vi.useFakeTimers();
    try {
      const { mirror, rpc } = setup();
      const said: unknown[] = [];
      await mirror.open({ quality: 'auto' }, undefined, (m) => said.push(m));
      const stop = mirror.watch(() => undefined);
      const answer = (behind: boolean) =>
        rpc.call.mockResolvedValue({ result: { on: true, behind } });
      answer(true);
      await vi.advanceTimersByTimeAsync(3_000);
      expect(said).toHaveLength(1);
      expect(said[0]).toMatchObject({
        op: 'note',
        text: expect.stringContaining('cannot keep up') as unknown,
      });
      answer(false);
      await vi.advanceTimersByTimeAsync(1_000);
      answer(true);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(said).toHaveLength(1);
      await mirror.open({ quality: 'auto' }, undefined, (m) => said.push(m));
      await vi.advanceTimersByTimeAsync(1_000);
      expect(said).toHaveLength(2);
      stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a network that goes silent reads as a cable pulled, once, and its return as a return', async () => {
    vi.useFakeTimers();
    try {
      const adb = { port: 5037 } as unknown as Adb;
      const { rpc, launcher } = setup();
      const mirror = new AndroidMirror(adb, '192.168.1.5:41111', launcher);
      await mirror.status();
      const seen: string[] = [];
      const stop = mirror.watch((s) => seen.push(s));
      rpc.call.mockRejectedValue(new Error('no answer'));
      await vi.advanceTimersByTimeAsync(3_000);
      expect(seen).toEqual(['not-connected']);
      rpc.call.mockResolvedValue({ result: { on: true } });
      await vi.advanceTimersByTimeAsync(1_000);
      expect(seen).toEqual(['not-connected', 'ok']);
      stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a cable with a slow answer stays as it is: its end is the socket', async () => {
    vi.useFakeTimers();
    try {
      const { mirror, rpc } = setup();
      await mirror.status();
      const seen: string[] = [];
      const stop = mirror.watch((s) => seen.push(s));
      rpc.call.mockRejectedValue(new Error('no answer'));
      await vi.advanceTimersByTimeAsync(3_000);
      expect(seen).toEqual([]);
      stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('says on an address that it goes by the network, and what that costs', async () => {
    const adb = {
      port: 5037,
      devices: () => Promise.resolve([{ serial: '192.168.1.5:41111', state: 'device', props: {} }]),
      exec: () => Promise.resolve('34'),
    } as unknown as Adb;
    const { launcher } = setup();
    const mirror = new AndroidMirror(adb, '192.168.1.5:41111', launcher);
    await expect(mirror.check()).resolves.toEqual({ ok: true, routes: ['agent', 'wifi'] });
    await expect(mirror.open({ quality: 'auto' })).resolves.toMatchObject({
      note: expect.stringContaining('On Wi-Fi') as unknown,
    });
  });

  it('says what stands in the way, in the words of the table', async () => {
    await expect(setup({ state: undefined }).mirror.check()).resolves.toMatchObject({
      need: 'not-connected',
    });
    await expect(setup({ state: 'offline' }).mirror.check()).resolves.toMatchObject({
      need: 'not-connected',
    });
    await expect(setup({ state: 'unauthorized' }).mirror.check()).resolves.toMatchObject({
      need: 'not-trusted',
    });
    await expect(setup({ sdk: 28 }).mirror.check()).resolves.toMatchObject({ need: 'os-too-old' });
    await expect(setup({ on: false }).mirror.check()).resolves.toMatchObject({ need: 'asleep' });
    await expect(setup().mirror.check()).resolves.toEqual({ ok: true, routes: ['agent'] });
  });

  it('says of an emulator that does not answer that it may be starting, where a phone hears of its cable', async () => {
    for (const state of ['offline', undefined]) {
      const adb = {
        port: 5037,
        devices: () =>
          Promise.resolve(state ? [{ serial: 'emulator-5554', state, props: {} }] : []),
      } as unknown as Adb;
      const mirror = new AndroidMirror(adb, 'emulator-5554', setup().launcher);
      await expect(mirror.check()).resolves.toEqual({ ok: false, need: 'emulator-off' });
    }
  });

  it('another tool on the device stops it, rather than wait', async () => {
    const { mirror } = setup({ connect: new DeviceError('AGENT_CONFLICT', 'held') });
    await expect(mirror.check()).rejects.toMatchObject({ fatal: true, message: 'held' });
    const gone = setup({ connect: new DeviceError('DEVICE_GONE', 'gone') });
    await expect(gone.mirror.check()).rejects.not.toHaveProperty('fatal');
  });

  it('gives the viewer the address and token, and what to ask for', async () => {
    const { mirror } = setup();
    await expect(mirror.open({ quality: 'high', codec: 'hevc' })).resolves.toEqual({
      kind: 'adb',
      encoded: true,
      serial: SERIAL,
      socket: 'appdyno_x',
      token: 'the-token',
      codec: 'hevc',
      start: { quality: 'high' },
    });
    await expect(mirror.open({ quality: 'auto' })).resolves.toMatchObject({ codec: 'h264' });
  });

  it('a touch goes as it came, in fractions, on its own connection', async () => {
    const { mirror, calls, connect } = setup();
    await mirror.input({ kind: 'touch', p: 0, x: 0.5, y: 0.25 });
    await mirror.input({ kind: 'touch', p: 1, x: 0.5, y: 0.25, x2: 0.1, y2: 0.2 });
    expect(calls).toEqual([
      ['touch', { p: 0, x: 0.5, y: 0.25 }],
      ['touch', { p: 1, x: 0.5, y: 0.25, x2: 0.1, y2: 0.2 }],
    ]);
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('a finger down or up waits for no answer, a move does, and a failure is said by the next', async () => {
    const { mirror, rpc } = setup();
    let answer!: (v: { result: object }) => void;
    rpc.call.mockImplementationOnce(() => new Promise((r) => (answer = r)) as never);
    await mirror.input({ kind: 'touch', p: 0, x: 0, y: 0 });
    rpc.call.mockImplementationOnce(() => new Promise((r) => (answer = r)) as never);
    let moved = false;
    const move = mirror.input({ kind: 'touch', p: 1, x: 0, y: 0 }).then(() => (moved = true));
    await new Promise((r) => setTimeout(r, 5));
    expect(moved).toBe(false);
    answer({ result: {} });
    await move;
    rpc.call.mockRejectedValueOnce(new DeviceError('AGENT_UNAVAILABLE', 'gone'));
    await mirror.input({ kind: 'touch', p: 2, x: 0, y: 0 });
    await new Promise((r) => setTimeout(r, 5));
    await expect(mirror.input({ kind: 'touch', p: 0, x: 0, y: 0 })).rejects.toThrow('gone');
    await expect(mirror.input({ kind: 'touch', p: 2, x: 0, y: 0 })).resolves.toBeUndefined();
  });

  it('a key goes down once, and each the agent has goes through', async () => {
    const { mirror, calls } = setup();
    await mirror.input({ kind: 'key', page: 7, usage: 0x28, state: 1 });
    await mirror.input({ kind: 'key', page: 7, usage: 0x28, state: 2 });
    await mirror.input({ kind: 'key', page: 7, usage: KEY_USAGES.arrowUp.usage, state: 1 });
    await mirror.input({ kind: 'key', page: 7, usage: KEY_USAGES.arrowLeft.usage, state: 1 });
    expect(calls.map(([, params]) => (params as { action: { key: string } }).action.key)).toEqual([
      'enter',
      'arrowUp',
      'arrowLeft',
    ]);
  });

  it('Esc is Back, and a key the agent does not have is passed over', async () => {
    const { mirror, calls } = setup();
    await mirror.input({ kind: 'key', page: 7, usage: KEY_USAGES.escape.usage, state: 1 });
    await mirror.input({ kind: 'key', page: 7, usage: 0x4a, state: 1 });
    expect(calls).toEqual([['act', { action: { kind: 'key', key: 'back' }, read: 'none' }]]);
  });

  it('text and buttons go by the agent paths that exist', async () => {
    const { mirror, calls } = setup();
    await mirror.input({ kind: 'text', s: 'ş' });
    await mirror.input({ kind: 'button', name: 'home' });
    await mirror.input({ kind: 'button', name: 'no-such' });
    expect(calls.map((c) => c[0])).toEqual(['text.set', 'act']);
    expect(calls[0]?.[1]).toMatchObject({ text: 'ş', focusTimeoutMs: 0 });
  });

  it('turns a dark screen on, and starts the timeout of a lit one again', async () => {
    const { mirror, calls, exec } = setup();
    await mirror.wake();
    expect(exec.mock.calls).toEqual([[SERIAL, 'input keyevent KEYCODE_WAKEUP']]);
    expect(calls.map(([method]) => method)).toEqual(['person.here', 'stream.status']);
  });

  it('has woken a screen once it is on, as the key comes back before, and waits a second for it at most', async () => {
    vi.useFakeTimers();
    try {
      const { mirror, status } = setup({ on: false });
      const woke = vi.fn();
      void mirror.wake().then(woke);
      await vi.advanceTimersByTimeAsync(300);
      expect(woke).not.toHaveBeenCalled();
      status.on = true;
      await vi.advanceTimersByTimeAsync(100);
      expect(woke).toHaveBeenCalledOnce();
      // one that stays dark, as a phone whose cover is shut, holds nothing up
      status.on = false;
      void mirror.wake().then(woke);
      await vi.advanceTimersByTimeAsync(1_200);
      expect(woke).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('asks for a keyframe', async () => {
    const { mirror, calls } = setup();
    await mirror.keyframe();
    expect(calls).toEqual([['stream.sync', {}]]);
  });

  it('close proves the streams gone, then lets go; twice is once', async () => {
    const { mirror, rpc, status } = setup();
    await mirror.keyframe();
    status.active = 1;
    setTimeout(() => (status.active = 0), 120);
    await mirror.close();
    expect(status.active).toBe(0);
    expect(rpc.close).toHaveBeenCalledTimes(1);
    await mirror.close();
    expect(rpc.close).toHaveBeenCalledTimes(1);
  });

  it('out of sight lets go of its own connection and of the one its device holds, and connects again when next asked', async () => {
    const { rpc, launcher, connect } = setup();
    const rest = vi.fn(() => Promise.resolve());
    const mirror = new AndroidMirror({} as Adb, SERIAL, launcher, rest);
    await mirror.keyframe();
    mirror.inSight(true);
    expect([rpc.close.mock.calls.length, rest.mock.calls.length]).toEqual([0, 0]);
    mirror.inSight(false);
    expect([rpc.close.mock.calls.length, rest.mock.calls.length]).toEqual([1, 1]);
    rpc.closed = false;
    await mirror.keyframe();
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('says why adb does not list a phone that is on the cable, and else that it is not connected', async () => {
    const { launcher } = setup();
    const on = (devices: () => Promise<never[]>, onCable?: () => Promise<UsbPhone[]>) =>
      new AndroidMirror(
        { devices } as unknown as Adb,
        SERIAL,
        launcher,
        undefined,
        onCable,
      ).check();
    const none = () => Promise.resolve([]);
    const noAdb = () => Promise.reject(new DeviceError('UNSUPPORTED', 'adb could not be started'));
    const cable = () => Promise.resolve([{ maker: 'other', name: 'P', serial: SERIAL } as const]);
    const heard = () =>
      Promise.resolve([{ maker: 'other', name: 'P', serial: SERIAL, adb: true } as const]);
    const other = () =>
      Promise.resolve([{ maker: 'other', name: 'Q', serial: 'phone-2' } as const]);
    expect(await on(none, cable)).toEqual({ ok: false, need: 'debugging-off' });
    expect(await on(noAdb, cable)).toEqual({ ok: false, need: 'no-adb' });
    expect(await on(none, heard)).toEqual({ ok: false, need: 'adb-silent' });
    expect(await on(none, other)).toEqual({ ok: false, need: 'not-connected' });
    expect(await on(none)).toEqual({ ok: false, need: 'not-connected' });
  });

  it('an agent gone at close is no failure', async () => {
    const { mirror, rpc } = setup();
    await mirror.keyframe();
    rpc.call.mockRejectedValueOnce(new DeviceError('AGENT_UNAVAILABLE', 'gone'));
    await expect(mirror.close()).resolves.toBeUndefined();
  });

  it('starts the timeout of a screen a person looks at again, and leaves one no one sees to go dark', async () => {
    vi.useFakeTimers();
    try {
      const { mirror, calls, status } = setup();
      await mirror.keyframe();
      const here = () => calls.splice(0).filter(([method]) => method === 'person.here').length;
      const off = mirror.watch(() => undefined);
      // the shortest timeout Android's Settings has is 15 s
      await vi.advanceTimersByTimeAsync(14_000);
      expect(here()).toBeGreaterThan(0);
      mirror.keepLit(false);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(here()).toBe(0);
      mirror.keepLit(true);
      await vi.advanceTimersByTimeAsync(14_000);
      expect(here()).toBeGreaterThan(0);
      // locked by a person, it is theirs to light
      status.on = false;
      await vi.advanceTimersByTimeAsync(2_000);
      here();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(here()).toBe(0);
      off();
    } finally {
      vi.useRealTimers();
    }
  });

  it('tells when the screen goes off and comes back, once each', async () => {
    vi.useFakeTimers();
    try {
      const { mirror, status } = setup();
      await mirror.keyframe();
      const seen: string[] = [];
      const off = mirror.watch((s) => seen.push(s));
      await vi.advanceTimersByTimeAsync(2_000);
      expect(seen).toEqual([]);
      status.on = false;
      await vi.advanceTimersByTimeAsync(3_000);
      expect(seen).toEqual(['asleep']);
      status.on = true;
      await vi.advanceTimersByTimeAsync(3_000);
      expect(seen).toEqual(['asleep', 'ok']);
      off();
      status.on = false;
      await vi.advanceTimersByTimeAsync(3_000);
      expect(seen).toEqual(['asleep', 'ok']);
    } finally {
      vi.useRealTimers();
    }
  });
});
