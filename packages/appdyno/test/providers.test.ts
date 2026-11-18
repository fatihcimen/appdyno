import type { DeviceProvider } from '@appdyno/core';
import { DEFAULT_POLICY, opsFor, ServerContext } from '@appdyno/ops';
import { onHost } from '@appdyno/testing/fake-host.js';
import { describe, expect, it } from 'vitest';
import { deviceProviders } from '../src/providers.js';

const SIMULATOR = '068C4966-8472-4807-976C-981BBE157DCA';
const IPHONE = '00001234-0123456789ABCDEF';
const owner = (providers: DeviceProvider[], serial: string) =>
  providers.findLast((p) => p.handles(serial));

describe("a host's drivers", () => {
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
});
