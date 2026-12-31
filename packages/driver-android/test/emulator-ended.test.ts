import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onHost } from '@appdyno/testing/fake-host.js';
import { afterEach, expect, it, vi } from 'vitest';
import type { Adb } from '../src/adb.js';
import { whyEnded } from '../src/emulator-ended.js';
import { AndroidEmulators } from '../src/emulators.js';

afterEach(() => vi.unstubAllEnvs());

const helper = () => Promise.resolve('/sbin/launchd\n/Users/x/sdk/emulator/netsimd\n');
const none = () => Promise.resolve('/sbin/launchd\n/usr/bin/other-netsimd-like\n');

it('names the network helper the emulators share, where its running one can no longer be found', async () => {
  await onHost('darwin', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'appdyno-netsim-'));
    const lost = await whyEnded('Pixel_34', null, helper, folder);
    expect(lost.message).toContain('the emulator Pixel_34 ended before it was up');
    expect(lost.message).toContain('network helper');
    expect(lost.hint).toBe('shut down the emulators that are running, then start it again');
    // no helper runs, or it is where the emulators look for it: something else ended this one
    expect((await whyEnded('Pixel_34', 1, none, folder)).message).toBe(
      'the emulator Pixel_34 ended before it was up (code 1)',
    );
    writeFileSync(join(folder, 'netsim.ini'), 'grpc.port=62064\n');
    const other = await whyEnded('Pixel_34', null, helper, folder);
    expect(other.message).toBe('the emulator Pixel_34 ended before it was up');
    expect(other.hint).toContain('emulator -avd Pixel_34');
  });
});

it('is what a start that ended says', async () => {
  const sdk = mkdtempSync(join(tmpdir(), 'appdyno-sdk-'));
  mkdirSync(join(sdk, 'emulator'));
  writeFileSync(join(sdk, 'emulator/emulator'), '#!/bin/sh\nexit 3\n', { mode: 0o755 });
  vi.stubEnv('ANDROID_HOME', sdk);
  vi.stubEnv('APPDYNO_EMULATOR_ARGS', '-no-window');
  // the helper of this Mac's own emulators is found where they look for it
  writeFileSync(join(tmpdir(), 'netsim.ini'), '');
  const adb = { devices: () => Promise.resolve([]) };
  await expect(new AndroidEmulators(adb as unknown as Adb).boot('Pixel_34')).rejects.toThrow(
    'the emulator Pixel_34 ended before it was up (code 3)',
  );
});
