import { must, type DeviceProvider, type Startable, type VirtualDevices } from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_POLICY, ServerContext, type Policy } from '../src/index.js';
import type { ContextOptions } from '../src/context-options.js';
import { deviceNamed } from '../src/device-names.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { callerOf } from '@appdyno/testing/calls.js';

const SIM = '7A2B6C1D-0000-4000-8000-0000000000AA';

const OFF = '7A2B6C1D-0000-4000-8000-0000000000BB';

/** A booted simulator and a running emulator, each listed by its serial and known by its own name; one shut down. */
function context(
  policy: Partial<Policy> = {},
  model = 'iOS simulator bench-sim',
  options: ContextOptions = {},
) {
  const sim = new FakeDevice(SIM);
  const emu = new FakeDevice('emulator-5554');
  const running: Startable[] = [
    { id: SIM, name: 'bench-sim (27.2)', state: 'running', serial: SIM, model: 'iPhone 17 Pro' },
    { id: 'emulator-5554', name: 'Pixel_8_API_34', state: 'running', serial: 'emulator-5554' },
    { id: OFF, name: 'old-sim (26.5)', state: 'stopped', model: 'iPhone 16' },
  ];
  const virtual: VirtualDevices = {
    kind: 'simulator',
    platform: 'ios',
    startable: () => Promise.resolve(running),
    boot: (id) => Promise.resolve(id),
    shutdown: () => Promise.resolve(),
  };
  const provider: DeviceProvider = {
    list: () =>
      Promise.resolve([
        { serial: SIM, state: 'booted', ready: true, model },
        { serial: 'emulator-5554', state: 'device', ready: true, model: 'sdk_gphone64_arm64' },
      ]),
    handles: () => true,
    open: (serial) => (serial === SIM ? sim : emu),
    virtual,
  };
  const ctx = new ServerContext({ ...DEFAULT_POLICY, ...policy }, [provider], options);
  return { ctx, call: callerOf(ctx) };
}

describe('use_device by what a person calls the device', () => {
  it.each([
    ['its simulator name', 'bench-sim', SIM],
    ['its simulator name with its runtime', 'bench-sim (27.2)', SIM],
    ['its model', 'iPhone 17 Pro', SIM],
    ["its AVD's name", 'Pixel_8_API_34', 'emulator-5554'],
    ['its serial', 'emulator-5554', 'emulator-5554'],
  ])('takes %s', async (_, said, serial) => {
    const { ctx, call } = context();
    const r = await call('use_device', { device: said });
    expect(r.data.serial).toBe(serial);
    expect(r.text).toContain(
      said === serial ? `selected ${said}:` : `selected ${said} (${serial}):`,
    );
    expect(ctx.selected).toBe(serial);
  });

  it('finds a lean simulator by the words it is listed by, and by those it had before it was lean', async () => {
    for (const said of ['lean iOS simulator bench-sim', 'iOS simulator bench-sim']) {
      const { call } = context({}, 'lean iOS simulator bench-sim');
      expect((await call('use_device', { device: said })).data.serial).toBe(SIM);
    }
    // an allow list of the words before is kept to as well
    const kept = context({ devices: /^iOS simulator bench-sim$/ }, 'lean iOS simulator bench-sim');
    expect(await deviceNamed(kept.ctx, 'bench-sim')).toBe(SIM);
  });

  it('takes "lean" alone as no device\'s name', async () => {
    const { ctx } = context({}, 'lean iOS simulator bench-sim');
    expect(await deviceNamed(ctx, 'lean')).not.toBe(SIM);
    const allowed = context({ devices: /^bench-sim$/ }, 'lean iOS simulator bench-sim');
    await expect(deviceNamed(allowed.ctx, 'lean')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('lets in a device the allow list names by its udid when it is called by its name, and the other way', async () => {
    const byId = context({ devices: new RegExp(`^${SIM}$`) });
    expect((await byId.call('use_device', { device: 'bench-sim' })).data.serial).toBe(SIM);
    const byName = context({ devices: /^bench-sim$/ });
    expect((await byName.call('use_device', { device: 'bench-sim' })).data.serial).toBe(SIM);
    // and its session after it, which goes by its serial
    expect((await byName.call('list_devices', { selected: true })).data.serial).toBe(SIM);
  });

  it('opens a window on one the allow list names by its name, as every op past use_device does', async () => {
    const { call } = context({ devices: /^Pixel_8_API_34$/ });
    await call('use_device', { device: 'Pixel_8_API_34' });
    // with no window command here, the step past the allow list
    await expect(call('show_mirror', { action: 'open' })).rejects.toMatchObject({
      code: 'UNSUPPORTED',
    });
  });

  it('refuses one the allow list leaves out with the devices it may drive, by name', async () => {
    const { call } = context({ devices: /^Pixel_8_API_34$/ });
    await expect(call('use_device', { device: 'bench-sim' })).rejects.toMatchObject({
      code: 'POLICY_DENIED',
      message: `bench-sim (27.2) (${SIM}) is not allowed on this server; this server may drive: Pixel_8_API_34 (emulator-5554)`,
      hint: 'use_device takes one of those',
    });
    await expect(call('use_device', { device: 'nothing-here' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message:
        'no device here is named nothing-here; this server may drive: Pixel_8_API_34 (emulator-5554)',
    });
  });

  it.each([
    ['its name', 'old-sim'],
    ['its udid', OFF],
  ])('says of one that is shut down, by %s, that it is and how it starts', async (_, said) => {
    // it was sent to adb by its name, as a device that may be joining: "adb: device 'old-sim' not found"
    const { call } = context();
    await expect(call('use_device', { device: said })).rejects.toMatchObject({
      code: 'DEVICE_GONE',
      message: `old-sim (26.5) (${OFF}) is not running`,
      hint: expect.stringContaining('boot') as unknown,
    });
  });

  it('refuses at once a name no serial can be, with the devices that are connected', async () => {
    const { call } = context();
    await expect(call('use_device', { device: 'iPhone 99' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: `no device here is named iPhone 99; connected: bench-sim (27.2) (${SIM}), Pixel_8_API_34 (emulator-5554)`,
      hint: 'use_device takes one of those',
    });
  });

  it('leaves a serial that is not listed to its driver, as one that is joining', async () => {
    const { ctx } = context();
    for (const serial of ['R5CT1234567', 'adb-R5CT-x1 (2)._adb-tls-connect._tcp'])
      expect(await deviceNamed(ctx, serial)).toBe(serial);
  });
});

describe('a device the server or the command line was started with, by --device', () => {
  const started = (device: string, policy: Partial<Policy> = {}) =>
    context(policy, undefined, { device });

  it.each([
    ['the name it is listed by', 'bench-sim', SIM],
    ["its AVD's name", 'Pixel_8_API_34', 'emulator-5554'],
    ['its serial', SIM, SIM],
  ])('is found by %s, as use_device finds it', async (_, said, serial) => {
    // its name went to a driver as a serial: "adb: device 'bench-sim' not found", of one that runs
    const { ctx, call } = started(said);
    expect((await call('read_screen')).text).toContain('elements');
    expect(ctx.selected).toBe(serial);
    expect((await call('list_devices', { selected: true })).data.serial).toBe(serial);
  });

  it('is refused with how it starts where it does not run', async () => {
    await expect(started('old-sim').call('read_screen')).rejects.toMatchObject({
      message: `old-sim (26.5) (${OFF}) is not running`,
    });
  });

  it('is let in by the name the allow list has, and by no other', async () => {
    const { call } = started('bench-sim', { devices: /^bench-sim$/ });
    expect((await call('read_screen')).text).toContain('elements');
    await expect(
      started('bench-sim', { devices: /^Pixel_8_API_34$/ }).call('read_screen'),
    ).rejects.toMatchObject({ code: 'POLICY_DENIED' });
  });

  it('is reached by its serial where nothing can be listed', async () => {
    const { ctx, call } = started(SIM);
    vi.spyOn(must(ctx.providers[0], 'the provider'), 'list').mockRejectedValue(
      new Error('no tool'),
    );
    expect((await call('read_screen')).text).toContain('elements');
  });
});
