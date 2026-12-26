import type { DeviceProvider } from '@appdyno/core';
import { DEFAULT_POLICY, opsFor, ServerContext } from '@appdyno/ops';
import { onHost } from '@appdyno/testing/fake-host.js';
import { describe, expect, it } from 'vitest';
import { hubCommand, mirrorCommand } from '../src/mirror-args.js';
import { deviceProviders } from '../src/providers.js';

const SIMULATOR = '068C4966-8472-4807-976C-981BBE157DCA';
const IPHONE = '00001234-0123456789ABCDEF';
const owner = (providers: DeviceProvider[], serial: string) =>
  providers.findLast((p) => p.handles(serial));

describe("a host's drivers", () => {
  it('on any host take a phone of a device service, by the name the service has for it', async () => {
    for (const os of ['darwin', 'linux', 'win32'] as const) {
      const providers = await onHost(os, () => deviceProviders());
      for (const serial of ['browserstack:Google Pixel 9-16.0', 'testmu:iPhone 17-26'])
        expect(owner(providers, serial)?.cloud).toBeDefined();
      expect(owner(providers, 'emulator-5554')?.cloud).toBeUndefined();
    }
  });

  it('on a Mac are Android, the simulator and the iPhone, each taking its own', async () => {
    const providers = await onHost('darwin', () => deviceProviders());
    expect(owner(providers, SIMULATOR)?.virtual?.kind).toBe('simulator');
    expect(owner(providers, IPHONE)).toHaveProperty('guide');
    expect(owner(providers, 'emulator-5554')?.virtual?.kind).toBe('emulator');
  });

  it('on Linux list no iOS device, and refuse one by its serial in a sentence, never to adb', async () => {
    const providers = await onHost('linux', () => deviceProviders());
    expect(providers.some((p) => p.virtual?.kind === 'simulator')).toBe(false);
    expect(owner(providers, 'emulator-5554')?.virtual?.kind).toBe('emulator');
    // adb has nothing to list here, and nothing is opened
    const [, ...ios] = providers;
    const ctx = new ServerContext(DEFAULT_POLICY, [
      { list: () => Promise.resolve([]), handles: () => true, open: () => ({}) as never },
      ...ios,
    ]);
    for (const serial of [SIMULATOR, IPHONE]) {
      expect(await owner(providers, serial)?.list()).toEqual([]);
      await onHost('linux', () =>
        expect(opsFor(ctx).use_device?.handler({ device: serial })).rejects.toMatchObject({
          code: 'UNSUPPORTED',
          message: 'iOS devices need a Mac; this host is Linux',
        }),
      );
    }
    ctx.close();
  });

  it("on Linux refuse the live window's and the hub's commands before they make anything", async () => {
    const made: string[] = [];
    const use = {
      context: () => (made.push('context'), { close: () => undefined }),
      tool: () => Promise.resolve(0),
      windows: () => Promise.resolve(0),
      hub: () => Promise.resolve(0),
    };
    await onHost('linux', async () => {
      await expect(mirrorCommand([], use)).rejects.toMatchObject({
        code: 'UNSUPPORTED',
        message: 'the live window needs a Mac; this host is Linux',
      });
      await expect(hubCommand([], use)).rejects.toMatchObject({
        code: 'UNSUPPORTED',
        message: 'the hub needs a Mac; this host is Linux',
      });
    });
    expect(made).toEqual([]);
  });
});
