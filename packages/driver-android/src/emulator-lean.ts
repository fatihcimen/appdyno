import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  leanTurns,
  leanWords,
  type LEAN_IDS,
  type LeanAsk,
  type LeanFeature,
  type LeanState,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import type { Adb } from './adb.js';
import { apiOfAvd } from './emulator-fetch.js';
import { commandLines, qemuOn } from './emulator-processes.js';
import { emulatorRuns } from './emulator-runs.js';

/**
 * The RAM an AVD made lean was measured at, by the API of its image; an API not here starts as any AVD does. Measured on
 * emulator 37.2.12 on a Mac with Apple silicon, API 36 with Google APIs, its feature suites passing so with every feature
 * below off: `-lowram` keeps the AVD's own 2048 MB, which the emulator raises to 2560 otherwise, so this Mac holds 512 MB
 * less for it, and the guest sees nothing else of it but `dalvik.vm.heapsize` 512m for 576m. API 37, whose emulator raises
 * 2048 MB to 4096, at 3072 so: this Mac holds 0.7 to 0.9 GB less for it at the same idle CPU, and its feature suites passed
 * with no process ended for low memory, where at 2048 its system ended 16. An API 37 AVD with less, as Android Studio and
 * avdmanager make one, starts at 3072 by `-memory` (`lifts`), its config left alone: the emulator raises it past that
 * otherwise. API 34 and 35 had no feature suite run so.
 */
type Profile = { ram: number; lifts?: true };
export const LEAN_PROFILES: Readonly<Partial<Record<number, Profile>>> = {
  36: { ram: 2048 },
  37: { ram: 3072, lifts: true },
};

type Feature = LeanFeature & { id: (typeof LEAN_IDS.emulator)[number]; flag: string };

/**
 * What a lean emulator does without, each by the flag that takes it: `-lowram`, the RAM the emulator adds; `-no-audio`, as
 * a stalled coreaudiod ended an emulator as a call rang, its stream open; `-no-window`, as appdyno's window shows its
 * picture by the emulator's gRPC. No other flag was shown both safe and worth it.
 */
const FEATURES: readonly Feature[] = [
  {
    id: 'memory',
    flag: '-lowram',
    name: 'Full memory',
    stops:
      'an app comes back from the background later (about 190 ms, not 100, on API 36), and Android keeps fewer apps there',
    saves: 'memory',
    measured: '512 MB on API 36, 0.7 to 0.9 GB on API 37',
  },
  {
    id: 'sound',
    flag: '-no-audio',
    name: 'Sound',
    stops: 'nothing the device plays is heard on this Mac',
    saves: 'unmeasured',
  },
  {
    id: 'window',
    flag: '-no-window',
    name: 'Window of its own',
    stops: "only appdyno's window shows the device, and it shares no clipboard with this Mac",
    saves: 'unmeasured',
  },
];

/** The features as a person knows them, for a new one. */
export const AVD_FEATURES: readonly LeanFeature[] = FEATURES.map(({ flag: _, ...f }) => f);

/**
 * The file in an AVD's folder that says appdyno starts it lean: that it is there says every feature is off, but those a
 * line of it names, as `on: sound`. An earlier appdyno wrote no such line, and reads none.
 */
const MARK = 'appdyno-lean';
const SAYS = `appdyno starts this AVD lean while this file is here: appdyno emulator lean <avd> --undo removes it\n`;
const AVD_NAME = /^[\w.-]+$/;
const markOf = (avds: string, avd: string) => join(avds, `${avd}.avd`, MARK);

/** The features off as appdyno starts an AVD next, by its mark. */
function offIn(avds: string, avd: string): Feature[] {
  const mark = markOf(avds, avd);
  if (!existsSync(mark)) return [];
  const on = leanWords(/^on: (.*)$/m.exec(readFileSync(mark, 'utf8'))?.[1] ?? '');
  return FEATURES.filter((f) => !on.includes(f.id));
}

/** The mark that has these off, and none where all are on. */
function writeMark(avds: string, avd: string, off: Feature[]) {
  const mark = markOf(avds, avd);
  if (!off.length) {
    rmSync(mark, { force: true });
    return;
  }
  const on = FEATURES.filter((f) => !off.includes(f)).map((f) => f.id);
  writeFileSync(mark, `${SAYS}${on.length ? `on: ${on.join(', ')}\n` : ''}`);
}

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

/**
 * The flags an AVD would start with to have these features off, or why it cannot: its API has no profile yet, or its RAM is
 * not the one measured, which its memory alone needs.
 */
function flagsFor(
  config: string,
  off: Feature[],
): { flags: string[] } | { why: string; hint?: string } {
  const api = apiOfAvd(config);
  const profile = api === undefined ? undefined : LEAN_PROFILES[api];
  if (!profile) return { why: `API ${String(api ?? 'unknown')} has no lean profile yet` };
  const flags = off.map((f) => f.flag);
  if (!off.some((f) => f.id === 'memory')) return { flags };
  const ram = ramOf(config);
  if (ram !== undefined && profile.lifts && ram < profile.ram)
    return { flags: ['-memory', String(profile.ram), ...flags] };
  if (ram !== profile.ram)
    return {
      why: `its RAM is ${String(ram ?? 'unknown')} MB, and API ${String(api)} was measured lean at ${String(profile.ram)} MB`,
      hint: 'with memory kept on it is started with the RAM it has',
    };
  return { flags };
}

/**
 * The flags of what is off in an AVD, as its config stands now. A RAM a person changed since gives back its memory alone,
 * with `why`: its mark is left as it is, so the memory goes off again with the RAM it was measured at.
 */
function heldBy(config: string, off: Feature[]): { flags: string[]; why?: string } {
  const all = flagsFor(config, off);
  if ('flags' in all) return all;
  const rest = flagsFor(
    config,
    off.filter((f) => f.id !== 'memory'),
  );
  return { flags: 'flags' in rest ? rest.flags : [], why: all.why };
}

/** The flags an AVD starts with beside its own: those of what is off in it, while its profile still holds. */
export function leanStart(avds: string, avd: string) {
  const { flags } = heldBy(configOf(avds, avd) ?? '', offIn(avds, avd));
  return flags.length ? flags : undefined;
}

/**
 * An AVD just made, marked lean where its profile allows, but for what is kept; `keep` undefined: a full one was asked. What
 * it says of how it was made.
 */
export function madeLean(avds: string, avd: string, keep?: readonly string[]) {
  if (!keep) return undefined;
  const change = setAvdLean(avds, avd, { keep });
  if (change.why !== undefined) return `made full: ${change.why}`;
  if (!change.flags?.length) return 'made full: every feature is kept on';
  const but = keep.length ? ` but for ${keep.join(', ')}` : '';
  return `made lean${but}: it starts with ${change.flags.join(' ')} (appdyno emulator lean ${avd} --undo starts it as before)`;
}

/** Whether an AVD's API has a lean profile, so that its features may be off; false too for one not here. */
export const canBeLean = (avds: string, avd: string) =>
  'flags' in flagsFor(configOf(avds, avd) ?? '', []);

const configNamed = (avds: string, avd: string) => {
  const config = AVD_NAME.test(avd) ? configOf(avds, avd) : undefined;
  if (config === undefined)
    throw new DeviceError(
      'NOT_FOUND',
      `no AVD ${avd} in ${avds}`,
      'emulator -list-avds lists them',
    );
  return config;
};

/**
 * Turns the features of an AVD off or on again as asked (every one off, where nothing is), a person's too: the file in its
 * folder alone, nothing on the device. `flags`: what it starts with then; `why`: it could not, and nothing changed. Memory
 * that was off before and does not hold now refuses no change of another.
 */
export function setAvdLean(
  avds: string,
  avd: string,
  ask: LeanAsk = { keep: [] },
): { changed: boolean; flags?: string[]; why?: string; hint?: string } {
  const turns = leanTurns('emulator', ask);
  const config = configNamed(avds, avd);
  const was = offIn(avds, avd);
  const off = FEATURES.filter(
    (f) => (turns.get(f.id) ?? (was.includes(f) ? 'off' : 'on')) === 'off',
  );
  const asked = off.length
    ? flagsFor(
        config,
        off.filter((f) => f.id !== 'memory' || turns.has(f.id)),
      )
    : { flags: [] };
  if ('why' in asked) return { changed: false, ...asked };
  const changed = off.length !== was.length || off.some((f) => !was.includes(f));
  if (changed) writeMark(avds, avd, off);
  return { changed, flags: heldBy(config, off).flags };
}

/**
 * The features of an AVD as appdyno starts it next, by its mark and its config; `line`, the command line of its QEMU where
 * it runs, says which of them it runs the other way until then.
 */
export function avdFeatures(avds: string, avd: string, line?: string) {
  const config = configNamed(avds, avd);
  const can = flagsFor(config, []);
  const system = `API ${String(apiOfAvd(config) ?? 'unknown')}`;
  if ('why' in can) return { system, features: [], why: can.why };
  const off = offIn(avds, avd);
  const { flags, why } = heldBy(config, off);
  const words = line?.split(/\s+/);
  return {
    system,
    features: FEATURES.map((f, i): LeanState => {
      const isOff = flags.includes(f.flag);
      const waits = words !== undefined && words.includes(f.flag) !== isOff;
      return {
        ...(AVD_FEATURES[i] ?? f),
        state: isOff ? 'off' : 'on',
        ...(waits && { waits }),
        ...(!isOff && off.includes(f) && why !== undefined && { why }),
      };
    }),
  };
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

/**
 * Whether an emulator's QEMU, by its process line, runs lean: with the flags of its AVD's profile that hold its memory, what
 * it runs as and not its mark. One with no sound or window alone, as a CI's, is no lighter by any measurement.
 */
export function startedLean(line: string | undefined, avds: string) {
  const avd = line && /\s-avd (\S+)/.exec(line)?.[1];
  if (!line || !avd) return false;
  const memory = flagsFor(
    configOf(avds, avd) ?? '',
    FEATURES.filter((f) => f.id === 'memory'),
  );
  const words = line.split(/\s+/);
  return 'flags' in memory && memory.flags.every((f) => words.includes(f));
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
