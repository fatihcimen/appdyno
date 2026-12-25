import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import type { Adb } from './adb.js';
import { apiOfAvd } from './emulator-fetch.js';
import { commandLines, qemuOn } from './emulator-processes.js';
import { emulatorRuns } from './emulator-runs.js';

/**
 * The flags an AVD made lean starts with beside its own, by the API of its image, and the RAM it was measured at; an
 * API not here starts as any AVD does. Measured on emulator 37.2.12 on a Mac with Apple silicon, API 36 with Google
 * APIs, its feature suites passing so: `-lowram` keeps the AVD's own 2048 MB, which the emulator raises to 2560
 * otherwise, so this Mac holds 512 MB less for it, and the guest sees nothing else of it but `dalvik.vm.heapsize` 512m
 * for 576m; `-no-audio` opens no CoreAudio stream, by which a stalled coreaudiod ended an emulator as a call rang;
 * `-no-window` draws no window of its own, as appdyno's shows its picture by the emulator's gRPC. API 37, whose emulator
 * raises 2048 MB to 4096, at 3072 so: this Mac holds 0.7 to 0.9 GB less for it at the same idle CPU, and its feature
 * suites passed with no process ended for low memory, where at 2048 its system ended 16. An API 37 AVD with less, as
 * Android Studio and avdmanager make one, starts at 3072 by `-memory` (`lifts`), its config left alone: the emulator
 * raises it past that otherwise. API 34 and 35 had no feature suite run so.
 */
type Profile = { ram: number; flags: readonly string[]; lifts?: true };
export const LEAN_PROFILES: Readonly<Partial<Record<number, Profile>>> = {
  36: { ram: 2048, flags: ['-lowram', '-no-audio', '-no-window'] },
  37: { ram: 3072, flags: ['-lowram', '-no-audio', '-no-window'], lifts: true },
};

/** The file in an AVD's folder that says appdyno starts it lean: only that it is there is read, never what it says. */
const MARK = 'appdyno-lean';
const SAYS = `appdyno starts this AVD lean while this file is here: appdyno emulator lean <avd> --undo removes it\n`;
const AVD_NAME = /^[\w.-]+$/;
const markOf = (avds: string, avd: string) => join(avds, `${avd}.avd`, MARK);

const configOf = (avds: string, avd: string) => {
  try {
    return readFileSync(join(avds, `${avd}.avd`, 'config.ini'), 'utf8');
  } catch {
    return undefined;
  }
};

/** The API of an image by its id: `system-images;android-36;google_apis;arm64-v8a` is 36. */
const apiOfImage = (id: string) =>
  Number(/^system-images;android-(\d+)/.exec(id)?.[1]) || undefined;

/** An AVD's RAM in MB, as avdmanager, Android Studio and appdyno write it: 2048, 2048M or 2G. */
const ramOf = (config: string) => {
  const [, n, unit] = /^hw\.ramSize\s*=\s*(\d+)\s*([MG]?)/im.exec(config) ?? [];
  return n ? Number(n) * (unit?.toUpperCase() === 'G' ? 1024 : 1) : undefined;
};

/** The profile an AVD would start lean with, or why it has none: its API has none yet, or its RAM is not the one measured. */
function profileOf(config: string): { flags: readonly string[] } | { why: string } {
  const api = apiOfAvd(config);
  const profile = api === undefined ? undefined : LEAN_PROFILES[api];
  if (!profile) return { why: `API ${String(api ?? 'unknown')} has no lean profile yet` };
  const ram = ramOf(config);
  if (ram !== undefined && profile.lifts && ram < profile.ram)
    return { flags: ['-memory', String(profile.ram), ...profile.flags] };
  if (ram !== profile.ram)
    return {
      why: `its RAM is ${String(ram ?? 'unknown')} MB, and API ${String(api)} was measured lean at ${String(profile.ram)} MB`,
    };
  return profile;
}

/** The flags an AVD starts with beside its own: those of its profile where it was made lean and still has one. */
export function leanStart(avds: string, avd: string) {
  if (!existsSync(markOf(avds, avd))) return undefined;
  const profile = profileOf(configOf(avds, avd) ?? '');
  return 'flags' in profile ? profile.flags : undefined;
}

/** An AVD just made, marked lean where its profile allows and `full` was not asked; what it says of how it was made. */
export function madeLean(avds: string, avd: string, full: boolean) {
  if (full) return undefined;
  const profile = profileOf(configOf(avds, avd) ?? '');
  if ('why' in profile) return `made full: ${profile.why}`;
  writeFileSync(markOf(avds, avd), SAYS);
  return `made lean: it starts with ${profile.flags.join(' ')} (appdyno emulator lean ${avd} --undo starts it as before)`;
}

/**
 * Marks an AVD lean, a person's too, or takes the mark off (`undo`): the file in its folder alone, nothing on the
 * device. `why`: it could not be lean, and nothing changed.
 */
export function setAvdLean(avds: string, avd: string, undo = false) {
  const config = AVD_NAME.test(avd) ? configOf(avds, avd) : undefined;
  if (config === undefined)
    throw new DeviceError(
      'NOT_FOUND',
      `no AVD ${avd} in ${avds}`,
      'emulator -list-avds lists them',
    );
  const mark = markOf(avds, avd);
  const was = existsSync(mark);
  if (undo) {
    rmSync(mark, { force: true });
    return { changed: was };
  }
  const profile = profileOf(config);
  if ('why' in profile) return { changed: false, why: profile.why };
  if (!was) writeFileSync(mark, SAYS);
  return { changed: !was, flags: profile.flags };
}

/** The RAM an AVD of this system is made with to be lean, by its API: none where it has no lean profile. */
export const leanRam = (system: string) => {
  const api = apiOfImage(system);
  return api === undefined ? undefined : LEAN_PROFILES[api]?.ram;
};

/** Settings of an AVD's config, each over the line there is of it, or added; every other line stays. */
export function setAvdConfig(avds: string, avd: string, settings: Record<string, string>) {
  const file = join(avds, `${avd}.avd`, 'config.ini');
  const kept = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line && !((line.split('=')[0] ?? '').trim() in settings));
  const set = Object.entries(settings).map(([key, value]) => `${key}=${value}`);
  writeFileSync(file, `${[...kept, ...set].join('\n')}\n`);
}

/** A system an AVD may be made lean of, said so for the hub's Lighter, by its API. */
export const withLean = <S extends { id: string }>(system: S) =>
  leanRam(system.id) === undefined ? system : { ...system, lean: true as const };

/** Whether an emulator's QEMU, by its process line, runs with all of its AVD's lean profile: what it runs as, not its mark. */
export function startedLean(line: string | undefined, avds: string) {
  const avd = line && /\s-avd (\S+)/.exec(line)?.[1];
  if (!line || !avd) return false;
  const profile = profileOf(configOf(avds, avd) ?? '');
  const words = line.split(/\s+/);
  return 'flags' in profile && profile.flags.every((f) => words.includes(f));
}

/** Whether an emulator's process, by its pid, was read to run lean: a process keeps the flags it started with. */
const readLean = new Map<number, boolean>();

/**
 * The serials of these that are emulators running lean, by their processes' command lines: read once for those of a
 * process not read before, as the hub lists every 2 s, and none where they cannot be read.
 */
export async function leanSerials(serials: string[], avds: string) {
  const lean = new Set<string>();
  let listed: string | undefined;
  for (const serial of serials.filter((s) => s.startsWith('emulator-'))) {
    const pid = emulatorRuns(serial).find((r) => r.alive)?.pid;
    let is = pid === undefined ? undefined : readLean.get(pid);
    if (is === undefined) {
      listed ??= await commandLines().catch(() => '');
      is = startedLean(qemuOn(listed, serial), avds);
      if (pid !== undefined && listed) readLean.set(pid, is);
    }
    if (is) lean.add(serial);
  }
  return lean;
}

/**
 * Whether the guest still takes itself for a device of normal RAM, as `-lowram` was measured to leave it: false only
 * where it says it is not one, as a call that fails says nothing.
 */
export async function ramNormal(adb: Adb, serial: string) {
  const said = await adb.exec(serial, 'pm has-feature android.hardware.ram.normal').catch(() => '');
  return said.trim() !== 'false';
}
