import { PassThrough } from 'node:stream';
import type { DeviceProvider, DeviceSettings, SettingName, VirtualDevices } from '@appdyno/core';
import { conditions, DEFAULT_POLICY, PUT_BACK_TOOL, ServerContext } from '@appdyno/ops';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { callerOf } from '@appdyno/testing/calls.js';
import { endWithClient, holdName, putBackAfter } from '../src/lifetime.js';

const providerOf = (device: FakeDevice): DeviceProvider => ({
  list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
  handles: () => true,
  open: () => device,
});

function serving(handOff?: (devices: string[]) => string[]) {
  const values: Record<string, string> = { dark_mode: 'no' };
  const set = vi.fn((name: SettingName, value: string) => {
    values[name] = value;
    return Promise.resolve();
  });
  const persist = vi.fn(() => Promise.resolve());
  const settings = {
    get: (name: SettingName) => Promise.resolve(values[name]),
    set,
    persist,
  } as unknown as DeviceSettings;
  const device = Object.assign(new FakeDevice(), { settings });
  const ctx = new ServerContext(DEFAULT_POLICY, [providerOf(device)], {
    claims: { share: false },
  });
  const close = vi.spyOn(ctx, 'close');
  const exit = vi.fn();
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const log = vi.fn<(line: object) => void>();
  endWithClient(ctx, log, exit, stdin, handOff, stdout);
  return {
    values,
    set,
    persist,
    ctx,
    close,
    exit,
    stdin,
    stdout,
    log,
    call: callerOf(ctx),
    device,
  };
}

const signals = ['SIGTERM', 'SIGINT', 'SIGHUP'] as const;

/** A signal that nothing here should still be waiting for. */
const drain = () => signals.forEach((s) => process.emit(s));

describe('the end of the server', () => {
  afterEach(() => vi.useRealTimers());

  it.each(signals)('%s ends the session as the client leaving does', async (signal) => {
    const s = serving();
    await s.call('set_device', { name: 'dark_mode', value: 'yes' });
    process.emit(signal);
    await vi.waitFor(() => expect(s.exit).toHaveBeenCalledWith(0));
    expect(s.values.dark_mode).toBe('no');
    expect(s.close).toHaveBeenCalledOnce();
    drain();
  });

  it('the client closing stdin does the same', async () => {
    const s = serving();
    await s.call('set_device', { name: 'dark_mode', value: 'yes' });
    s.stdin.destroy();
    await vi.waitFor(() => expect(s.exit).toHaveBeenCalledWith(0));
    expect(s.values.dark_mode).toBe('no');
    drain();
  });

  it('the client no longer reading stdout does the same, as the transport then stops reading stdin', async () => {
    const s = serving();
    await s.call('set_device', { name: 'dark_mode', value: 'yes' });
    // an answer written once the client had gone: the stdin's end it would wait for is never read
    const gone = Object.assign(new Error('write EPIPE'), { code: 'EPIPE' });
    s.stdout.emit('error', gone);
    // nor does the next answer, whose error nobody would hear, end it before all is back
    s.stdout.emit('error', gone);
    await vi.waitFor(() => expect(s.exit).toHaveBeenCalledWith(0));
    expect(s.values.dark_mode).toBe('no');
    expect(s.close).toHaveBeenCalledOnce();
    drain();
  });

  it('with no stdin to watch, as over HTTP, goes on until a signal', async () => {
    const end = vi.fn(() => Promise.resolve([]));
    const exit = vi.fn();
    endWithClient({ end, close: () => undefined }, vi.fn(), exit, null);
    await new Promise((r) => setTimeout(r, 5));
    expect(end).not.toHaveBeenCalled();
    process.emit('SIGTERM');
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0));
    drain();
  });

  it('ends once, however many ask', async () => {
    const s = serving();
    await s.call('set_device', { name: 'dark_mode', value: 'yes' });
    s.stdin.destroy();
    drain();
    await vi.waitFor(() => expect(s.exit).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(s.exit).toHaveBeenCalledOnce();
    expect(s.close).toHaveBeenCalledOnce();
    expect(s.set).toHaveBeenCalledTimes(2);
  });

  it('hands what is kept on disk to the process that puts it back once this one has gone', async () => {
    const handOff = vi.fn((devices: string[]) => devices);
    const s = serving(handOff);
    await s.call('set_device', { name: 'dark_mode', value: 'yes' });
    // as claude -p ends its server: a kill half a second after, which no put-back of seconds outlasts
    process.emit('SIGINT');
    await vi.waitFor(() => expect(s.exit).toHaveBeenCalledWith(0));
    expect(handOff).toHaveBeenCalledWith([s.device.serial]);
    expect(s.set).toHaveBeenCalledTimes(1);
    expect(conditions.read(s.device.serial)).toMatchObject({ dark_mode: { was: 'no' } });
    drain();
  });

  it('puts back what a server that has gone left, and lets the settings reach the disk', async () => {
    const s = serving();
    s.values.dark_mode = 'yes';
    const gone = { pid: 999_999, started: 'gone', tool: 'appdyno mcp', since: '' };
    conditions.update(s.device.serial, () => ({ dark_mode: { was: 'no', owner: gone } }));
    const ctx = new ServerContext(DEFAULT_POLICY, [providerOf(s.device)], {
      claims: { share: false },
      device: s.device.serial,
    });
    await putBackAfter(gone.pid, ctx, s.log);
    expect(s.values.dark_mode).toBe('no');
    expect(s.log).toHaveBeenCalledWith({
      putBackAfter: gone.pid,
      serial: s.device.serial,
      restored: ['dark_mode: off'],
      failed: [],
    });
    expect(s.persist).toHaveBeenCalledOnce();
    drain();
  });

  it('puts back on a device the allow list names by its AVD, as the server it follows was let in by', async () => {
    const s = serving();
    s.values.dark_mode = 'yes';
    const gone = { pid: 999_999, started: 'gone', tool: 'appdyno mcp', since: '' };
    conditions.update(s.device.serial, () => ({ dark_mode: { was: 'no', owner: gone } }));
    const avd = { id: 'Pixel_8', name: 'Pixel_8', state: 'running', serial: s.device.serial };
    const virtual = { startable: () => Promise.resolve([avd]) } as unknown as VirtualDevices;
    const ctx = new ServerContext(
      { ...DEFAULT_POLICY, devices: /^Pixel_8$/ },
      [{ ...providerOf(s.device), virtual }],
      { claims: { share: false }, device: s.device.serial },
    );
    await putBackAfter(gone.pid, ctx, s.log);
    expect(s.values.dark_mode).toBe('no');
    expect(s.log).toHaveBeenCalledWith(
      expect.objectContaining({ serial: s.device.serial, restored: ['dark_mode: off'] }),
    );
    drain();
  });

  it('says what it could not put back, and still exits', async () => {
    const s = serving();
    await s.call('set_device', { name: 'dark_mode', value: 'yes' });
    s.set.mockRejectedValueOnce(new Error('broke'));
    process.emit('SIGTERM');
    await vi.waitFor(() => expect(s.exit).toHaveBeenCalled());
    expect(s.log.mock.calls[0]?.[0]).toMatchObject({
      conditionNotRestored: expect.stringContaining('broke') as unknown,
    });
    drain();
  });

  it('gives up on a device that does not answer, and still exits', async () => {
    const s = serving();
    await s.call('set_device', { name: 'dark_mode', value: 'yes' });
    s.set.mockReturnValueOnce(new Promise(() => undefined));
    vi.useFakeTimers();
    process.emit('SIGTERM');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(s.exit).toHaveBeenCalledWith(0);
    expect(s.log).toHaveBeenCalledWith({ conditionNotRestored: 'timed out' });
    drain();
  });
});

describe('the name a process holds its devices by', () => {
  it("is a person's command's own, so that one waiting in line knows a lane from a server", () => {
    const own = { own: process.env };
    expect(['test', 'measure', 'pool'].map((c) => holdName(c, own))).toEqual([
      'appdyno test',
      'appdyno measure',
      'appdyno pool',
    ]);
    expect(holdName(undefined, own)).toBe('appdyno cli');
    expect(holdName('mcp', {})).toBe('appdyno mcp');
    // a put-back's, which a server started meanwhile waits out, and a command's that keeps its session
    expect(holdName('mcp', { putBack: '7' })).toBe(PUT_BACK_TOOL);
    expect(holdName('tap-screen', { remember: '/tmp/session.json', own })).toBe('appdyno cli');
  });
});
