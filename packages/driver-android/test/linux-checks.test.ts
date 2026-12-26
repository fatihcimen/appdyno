import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Check } from '@appdyno/core';
import { onHost } from '@appdyno/testing/fake-host.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Adb } from '../src/adb.js';
import { linuxChecks } from '../src/linux-checks.js';
import { androidChecks } from '../src/provider.js';

const script = (file: string, body: string) => {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
};

/** An SDK whose emulator lists `listed`, and whose avdmanager made `made`, each by its name and folder. */
function sdk(listed: string[], made: { name: string; dir: string }[] = [], avdmanager = true) {
  const root = mkdtempSync(join(tmpdir(), 'appdyno-sdk-'));
  script(
    join(root, 'emulator/emulator'),
    `[ "$1" = -list-avds ] && printf '${listed.map((n) => `${n}\\n`).join('')}'`,
  );
  if (avdmanager)
    script(
      join(root, 'cmdline-tools/latest/bin/avdmanager'),
      `cat <<'EOF'\nAvailable Android Virtual Devices:\n${made
        .map(
          (m) =>
            `    Name: ${m.name}\n  Device: pixel_6 (Google)\n    Path: ${m.dir}/${m.name}.avd\n  Target: Google APIs (Google Inc.)\n---------`,
        )
        .join('\n')}\nEOF`,
    );
  vi.stubEnv('ANDROID_HOME', root);
  return root;
}

/** A Linux host's own answers: a KVM device of this user's, and a library list that holds PulseAudio's or not. */
function host(pulse = true) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-host-'));
  writeFileSync(join(dir, 'kvm'), '');
  script(
    join(dir, 'ldconfig'),
    `echo '\tlibz.so.1 (libc6,x86-64) => /lib/x86_64-linux-gnu/libz.so.1'${pulse ? `\necho '\tlibpulse.so.0 (libc6,x86-64) => /lib/x86_64-linux-gnu/libpulse.so.0'` : ''}`,
  );
  return { kvm: join(dir, 'kvm'), ldconfig: join(dir, 'ldconfig') };
}

const named = (checks: Check[], name: string) => checks.find((c) => c.name === name);

describe('doctor on Linux', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('says all is there: KVM, PulseAudio, and the AVDs both tools see', async () => {
    sdk(['Pixel_34'], [{ name: 'Pixel_34', dir: '/home/a/.android/avd' }]);
    vi.stubEnv('ANDROID_AVD_HOME', '/home/a/.android/avd');
    const checks = await linuxChecks(host());
    expect(checks.map((c) => [c.name, c.ok])).toEqual([
      ['kvm', true],
      ['libpulse', true],
      ['avd folder', true],
    ]);
    expect(named(checks, 'avd folder')?.detail).toBe(
      'Pixel_34 in ANDROID_AVD_HOME, /home/a/.android/avd',
    );
  });

  it('warns of KVM missing, or not this user’s', async () => {
    sdk([]);
    const at = host();
    const missing = await linuxChecks({ ...at, kvm: join(at.kvm, '..', 'none') });
    expect(named(missing, 'kvm')).toMatchObject({ ok: false, warn: true });
    expect(named(missing, 'kvm')?.detail).toMatch(
      /is missing: an emulator without KVM is too slow/,
    );
    chmodSync(at.kvm, 0);
    const closed = await linuxChecks(at);
    // root reads and writes whatever its mode says
    if (process.getuid?.() !== 0)
      expect(named(closed, 'kvm')?.fix).toMatch(/^add this user to the group that owns /);
  });

  it("warns that the emulator's QEMU will not start without PulseAudio's library, and says nothing with no list to read", async () => {
    sdk(['Pixel_34'], [{ name: 'Pixel_34', dir: '/a' }]);
    const without = await linuxChecks(host(false));
    expect(named(without, 'libpulse')).toMatchObject({
      ok: false,
      warn: true,
      fix: expect.stringContaining('libpulse0') as unknown,
    });
    const unread = await linuxChecks({ ...host(), ldconfig: '/no/such/ldconfig' });
    expect(named(unread, 'libpulse')).toBeUndefined();
  });

  it('names the folder where avdmanager keeps an AVD the emulator does not see, and an emulator with none', async () => {
    sdk([], [{ name: 'appdyno-1', dir: '/home/runner/.config/.android/avd' }]);
    expect(named(await linuxChecks(host()), 'avd folder')).toEqual({
      name: 'avd folder',
      ok: false,
      warn: true,
      detail:
        'avdmanager keeps appdyno-1 in /home/runner/.config/.android/avd, where the emulator does not look',
      fix: 'export ANDROID_AVD_HOME=/home/runner/.config/.android/avd, for avdmanager and the emulator alike',
    });
    sdk([], [], false);
    expect(named(await linuxChecks(host()), 'avd folder')).toMatchObject({
      ok: false,
      detail: 'the emulator lists no AVD',
    });
  });

  it('asks only for KVM where the SDK has no emulator: a phone on a cable needs none of it', async () => {
    vi.stubEnv('ANDROID_HOME', mkdtempSync(join(tmpdir(), 'appdyno-sdk-')));
    expect((await linuxChecks(host(false))).map((c) => c.name)).toEqual(['kvm']);
  });

  it("is part of the Android driver's checks on Linux alone, before adb", async () => {
    vi.stubEnv('ANDROID_HOME', mkdtempSync(join(tmpdir(), 'appdyno-sdk-')));
    const adb = new Adb({ bin: '/no/such/adb' });
    const names = async (os: 'darwin' | 'linux') =>
      (await onHost(os, () => androidChecks(adb))).map((c) => c.name);
    expect(await names('linux')).toEqual(['android sdk', 'kvm', 'adb']);
    expect(await names('darwin')).toEqual(['android sdk', 'adb']);
  });
});
