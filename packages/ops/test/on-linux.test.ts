import type { DeviceProvider } from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { onHost } from '@appdyno/testing/fake-host.js';
import { describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, opsFor, poolUp, ServerContext, textOf } from '../src/index.js';

/** One emulator, which no call here opens. */
const emulator: DeviceProvider = {
  list: () =>
    Promise.resolve([
      { serial: 'emulator-5554', state: 'device', ready: true, model: 'sdk_gphone64_x86_64' },
    ]),
  handles: () => true,
  open: () => {
    throw new Error('no call here opens a device');
  },
};
const none: DeviceProvider = { ...emulator, list: () => Promise.resolve([]) };

const call = async (
  providers: DeviceProvider[],
  tool: string,
  args: Record<string, unknown> = {},
) => {
  // a window's command that would fail if it ran: the host refuses it first
  const ctx = new ServerContext(DEFAULT_POLICY, providers, { mirrorCommand: ['/no/such/appdyno'] });
  const op = opsFor(ctx)[tool];
  if (!op) throw new Error(`no ${tool}`);
  return op.handler(args);
};
const said = async (
  providers: DeviceProvider[],
  tool: string,
  args: Record<string, unknown> = {},
) => textOf((await call(providers, tool, args)).blocks);

describe('a Linux host', () => {
  it('lists its Android devices, and says once why no iOS device is there; a Mac says what it said', async () => {
    const line = 'emulator-5554 device sdk_gphone64_x86_64 (emulator)';
    expect(await onHost('darwin', () => said([emulator], 'list_devices'))).toBe(line);
    expect(await onHost('linux', () => said([emulator], 'list_devices'))).toBe(
      `${line}\niOS devices need a Mac; this host is Linux`,
    );
    expect(await onHost('darwin', () => said([none], 'list_devices'))).toBe(
      'no device connected, and no simulator booted',
    );
    expect(await onHost('linux', () => said([none], 'list_devices'))).toBe(
      'no device connected\niOS devices need a Mac; this host is Linux',
    );
  });

  it('refuses to make a simulator in one sentence', async () => {
    await onHost('linux', () =>
      expect(
        call([none], 'manage_simulator', { action: 'create', name: 'iPhone 17' }),
      ).rejects.toMatchObject({
        code: 'UNSUPPORTED',
        message: 'iOS devices need a Mac; this host is Linux',
      }),
    );
  });

  it.each(['open', 'close', 'status', 'stats'])(
    'refuses the live window, %s, in one sentence, before it starts anything',
    async (action) => {
      await onHost('linux', () =>
        expect(call([emulator], 'show_mirror', { action })).rejects.toMatchObject({
          code: 'UNSUPPORTED',
          message: 'the live window needs a Mac; this host is Linux',
        }),
      );
    },
  );

  it('refuses iOS devices for the pool in one sentence, making nothing', async () => {
    const ctx = new ServerContext(DEFAULT_POLICY, [none]);
    await onHost('linux', () =>
      expect(poolUp(ctx, { ios: { n: 1, from: 'iPhone 17' } }, true)).rejects.toMatchObject({
        code: 'UNSUPPORTED',
        message: 'iOS devices need a Mac; this host is Linux',
      }),
    );
    ctx.close();
  });

  it("refuses on an Android device what only an iOS device does, an Xcode project's build and the iPhone's reach", async () => {
    const device = new FakeDevice('emulator-5554');
    const android: DeviceProvider = { ...emulator, open: () => device };
    await onHost('linux', async () => {
      for (const path of ['/work/App.xcodeproj', '/work/App.xcworkspace/'])
        await expect(
          call([android], 'manage_app', { action: 'build_and_run', path, scheme: 'App' }),
        ).rejects.toMatchObject({
          code: 'UNSUPPORTED',
          message: 'iOS devices need a Mac; this host is Linux',
        });
      await expect(call([android], 'inspect_app', { action: 'ax_list' })).rejects.toMatchObject({
        code: 'UNSUPPORTED',
        message: 'iOS devices need a Mac; this host is Linux',
        hint: 'read_screen reads this device',
      });
    });
    // a Mac says of an Android device what it always said
    await onHost('darwin', () =>
      expect(call([android], 'inspect_app', { action: 'ax_list' })).rejects.toMatchObject({
        message: 'only an iPhone has this: appdyno read-screen reads this device',
      }),
    );
  });
});
