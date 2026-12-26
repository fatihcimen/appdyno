import { accessSync, constants, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { run, type Check } from '@appdyno/core';
import { avdmanager, avdNames, emulatorBin } from './emulators.js';

/** Where a Linux host's own answers are read: a test points them at its stand-ins. */
export type LinuxPlaces = { kvm: string; ldconfig: string };
const LINUX: LinuxPlaces = { kvm: '/dev/kvm', ldconfig: '/sbin/ldconfig' };

/**
 * What an emulator needs of a Linux host, each a warning, as a phone on a cable needs none of it: KVM, then, where the
 * SDK has an emulator, PulseAudio's library and one AVD folder for avdmanager and the emulator alike.
 */
export async function linuxChecks(at: LinuxPlaces = LINUX): Promise<Check[]> {
  const kvm = kvmCheck(at.kvm);
  if (!existsSync(emulatorBin())) return [kvm];
  return [kvm, ...(await pulseCheck(at.ldconfig)), await avdCheck()];
}

function kvmCheck(kvm: string): Check {
  try {
    accessSync(kvm, constants.R_OK | constants.W_OK);
    return { name: 'kvm', ok: true, detail: kvm };
  } catch {
    const there = existsSync(kvm);
    return {
      name: 'kvm',
      ok: false,
      warn: true,
      detail: `${kvm} ${there ? "is not this user's to read and write" : 'is missing'}: an emulator without KVM is too slow to test with`,
      fix: there
        ? `add this user to the group that owns ${kvm}, then log in again (an emulator only)`
        : 'turn on virtualization in the firmware, or nested virtualization for a virtual machine (an emulator only)',
    };
  }
}

/** The emulator's QEMU is linked to PulseAudio's library, and ends at once without it, `-no-audio` or not. */
async function pulseCheck(ldconfig: string): Promise<Check[]> {
  const listed = await run(ldconfig, ['-p'], { timeout: 10_000 }).then(
    (r) => r.stdout,
    () => undefined,
  );
  // no list of the system's libraries to read: nothing to say
  if (listed === undefined) return [];
  return [
    /\blibpulse\.so\.0\b/.test(listed)
      ? { name: 'libpulse', ok: true, detail: 'libpulse.so.0' }
      : {
          name: 'libpulse',
          ok: false,
          warn: true,
          detail: "no libpulse.so.0: the emulator's QEMU ends at once without it, -no-audio or not",
          fix: "install PulseAudio's client library, libpulse0 on Ubuntu (an emulator only)",
        },
  ];
}

/** Each AVD avdmanager knows, by its name and folder; none where it is not installed or does not answer. */
async function madeAvds(): Promise<{ name: string; path: string }[]> {
  if (!existsSync(avdmanager())) return [];
  const said = await run(avdmanager(), ['list', 'avd'], { timeout: 60_000 }).then(
    (r) => r.stdout,
    () => '',
  );
  return [...said.matchAll(/^\s*Name: (.+)\n(?:.*\n)*?\s*Path: (.+)$/gm)].map((m) => ({
    name: (m[1] ?? '').trim(),
    path: (m[2] ?? '').trim(),
  }));
}

/** avdmanager can make an AVD where the emulator does not look: ANDROID_AVD_HOME, set for both, is one folder. */
async function avdCheck(): Promise<Check> {
  const [seen, made] = await Promise.all([avdNames().catch((): string[] => []), madeAvds()]);
  const unseen = made.filter((avd) => !seen.includes(avd.name));
  const [first] = unseen;
  if (first)
    return {
      name: 'avd folder',
      ok: false,
      warn: true,
      detail: `avdmanager keeps ${unseen.map((avd) => avd.name).join(', ')} in ${dirname(first.path)}, where the emulator does not look`,
      fix: `export ANDROID_AVD_HOME=${dirname(first.path)}, for avdmanager and the emulator alike`,
    };
  if (seen.length === 0)
    return {
      name: 'avd folder',
      ok: false,
      warn: true,
      detail: 'the emulator lists no AVD',
      fix: 'make one with avdmanager create avd, with ANDROID_AVD_HOME set for it and the emulator alike (an emulator only)',
    };
  const home = process.env.ANDROID_AVD_HOME;
  return {
    name: 'avd folder',
    ok: true,
    detail: `${seen.join(', ')}${home ? ` in ANDROID_AVD_HOME, ${home}` : ''}`,
  };
}
