import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { must, type DeviceProvider } from '@appdyno/core';
import { DEFAULT_POLICY, holder, opsFor, ServerContext, type Policy } from '../src/index.js';
import { checkedOps, opCaller } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';

// claims of their own: another test's devices are not this one's
beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-held-')));
});
afterEach(() => {
  vi.unstubAllEnvs();
});

/** Connected devices by serial, each a fake that writes down what it was asked; and the serials the driver opened. */
function devicesOf(
  serials: string[],
  policy: Partial<Policy> = {},
  options: ConstructorParameters<typeof ServerContext>[2] = {},
) {
  const devices = new Map(serials.map((s) => [s, new FakeDevice(s)]));
  const opened: string[] = [];
  const provider: DeviceProvider = {
    list: () =>
      Promise.resolve(serials.map((serial) => ({ serial, state: 'device', ready: true }))),
    handles: () => true,
    open: (serial) => {
      opened.push(serial);
      return must(devices.get(serial), serial);
    },
  };
  const ctx = new ServerContext({ ...DEFAULT_POLICY, ...policy }, [provider], options);
  const device = (serial: string) => must(devices.get(serial), serial);
  return { ctx, call: opCaller(checkedOps(ctx)), device, opened };
}

describe('a device held beside the selected one', () => {
  it('is held by the name use_device gives it, the first held being the selected one', async () => {
    const { call } = devicesOf(['A', 'B']);
    const ios = await call('use_device', { device: 'A', as: 'ios' });
    expect([ios.text.split(':')[0], ios.data.as, ios.data.selected]).toEqual([
      'selected A as ios',
      'ios',
      true,
    ]);
    const android = await call('use_device', { device: 'B', as: 'android' });
    expect([android.text.split(':')[0], android.data.selected]).toEqual([
      'held B as android',
      false,
    ]);
    // a call that names no device acts on the selected one, as ever
    expect((await call('list_devices', { selected: true })).text).toMatch(/^A: /);
    const listed = await call('list_devices');
    expect(listed.text.split('\n').map((l) => l.replace(' device  (phone)', ''))).toEqual([
      'A ← selected as ios',
      'B ← held as android',
    ]);
    expect(listed.data.devices.map((d) => [d.selected, d.held, d.as])).toEqual([
      [true, undefined, 'ios'],
      [false, true, 'android'],
    ]);
  });

  it('becomes the selected one when use_device names it by its name, with no as', async () => {
    const { call } = devicesOf(['A', 'B']);
    await call('use_device', { device: 'A', as: 'ios' });
    await call('use_device', { device: 'B', as: 'android' });
    expect((await call('use_device', { device: 'android' })).text).toMatch(
      /^selected android \(B\): /,
    );
    expect((await call('list_devices', { selected: true })).text).toMatch(/^B: /);
  });

  it('answers as before where no name is given: one device, one line', async () => {
    const { call } = devicesOf(['A', 'B']);
    const r = await call('use_device', { device: 'A' });
    expect([r.text.split(':')[0], 'as' in r.data, 'selected' in r.data]).toEqual([
      'selected A',
      false,
      false,
    ]);
    const listed = await call('list_devices');
    expect(listed.data.devices.map((d) => ['held' in d, 'as' in d])).toEqual([
      [false, false],
      [false, false],
    ]);
  });

  it('keeps a name to one device, and takes none that is a pool name or a held serial', async () => {
    const { ctx, call } = devicesOf(['A', 'B', 'C']);
    await call('use_device', { device: 'A', as: 'ios' });
    // the same device again by its name is no change
    expect((await call('use_device', { device: 'A', as: 'ios' })).error).toBe(false);
    for (const [args, said] of [
      [{ device: 'B', as: 'ios' }, 'INVALID_ARGUMENT: ios holds A already'],
      [{ device: 'B', as: 'pool' }, 'INVALID_ARGUMENT: pool is a pool name'],
      [{ device: 'B', as: 'A' }, "INVALID_ARGUMENT: A is a held device's serial"],
    ] as const) {
      const r = await call('use_device', args);
      expect(r.text.split('\n')[0]).toContain(said);
    }
    const named = (as: string) =>
      opsFor(ctx).use_device?.input.safeParse({ device: 'B', as }).success;
    expect(['pool:ios', '1st', 'a b', 'x'.repeat(33)].map(named)).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it('is one of four at most: a fifth is refused naming them, and a held one is asked again freely', async () => {
    const { call, opened } = devicesOf(['A', 'B', 'C', 'D', 'E']);
    for (const [device, as] of [
      ['A', 'a'],
      ['B', 'b'],
      ['C', 'c'],
    ])
      await call('use_device', { device, as });
    await call('use_device', { device: 'D' });
    const fifth = await call('use_device', { device: 'E', as: 'e' });
    expect(fifth.text.split('\n')[0]).toBe(
      'INVALID_ARGUMENT: this session holds 4 devices, the most it may: a: A; b: B; c: C; D (default)',
    );
    expect(opened).not.toContain('E');
    expect((await call('use_device', { device: 'b' })).error).toBe(false);
    expect((await call('use_device', { device: 'C', as: 'c' })).error).toBe(false);
  });

  it('is refused off the allow list whatever it is named, and a name is matched against nothing', async () => {
    const { call, opened } = devicesOf(['one', 'two'], { devices: /^one$/ });
    expect((await call('use_device', { device: 'two', as: 'one' })).data.code).toBe(
      'POLICY_DENIED',
    );
    expect(opened).toEqual([]);
  });

  it('is claimed as a selected one is, and every claim goes with the session', async () => {
    const { ctx, call } = devicesOf(['A', 'B'], {}, { claims: { share: false } });
    await call('use_device', { device: 'A', as: 'ios' });
    await call('use_device', { device: 'B', as: 'android' });
    expect([holder('A')?.pid, holder('B')?.pid]).toEqual([process.pid, process.pid]);
    expect(await ctx.end()).toEqual([]);
    ctx.close();
    expect([holder('A'), holder('B')]).toEqual([undefined, undefined]);
  });
});
