import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inCall, run } from '@appdyno/core';
import { onHost } from '@appdyno/testing/fake-host.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Adb } from '../src/adb.js';
import {
  avdFeatures,
  leanStart,
  madeLean,
  ramNormal,
  setAvdLean,
  withLean,
} from '../src/emulator-lean.js';
import { gpuCheck } from '../src/emulator-gpu.js';
import { emulatorRuns } from '../src/emulator-runs.js';
import { AndroidEmulators } from '../src/emulators.js';
import { androidProvider } from '../src/provider.js';

vi.mock('@appdyno/core', async (original) => {
  const core = await original<typeof import('@appdyno/core')>();
  return { ...core, run: vi.fn(core.run) };
});
const { run: realRun } = await vi.importActual<typeof import('@appdyno/core')>('@appdyno/core');
// the emulators this Mac runs describe themselves in its caches: none here, but where a test says
vi.mock('../src/emulator-runs.js', () => ({ emulatorRuns: vi.fn(() => []) }));

const API_36 = 'system-images/android-36/google_apis/arm64-v8a';
const API_37 = 'system-images/android-37.0/google_apis/arm64-v8a';
const API_35 = 'system-images/android-35/google_apis/arm64-v8a';
let avds = '';
let sdk = '';

/** An AVD's config as avdmanager and Android Studio write it (the image's folder relative), or as appdyno does (whole). */
const avd = (name: string, image = API_36, ram = 'hw.ramSize=2048', whole = false) => {
  mkdirSync(join(avds, `${name}.avd`), { recursive: true });
  const sysdir = whole ? join(sdk, image) : image;
  writeFileSync(
    join(avds, `${name}.avd/config.ini`),
    `hw.device.name=pixel_7\nimage.sysdir.1=${sysdir}/\n${ram}\nhw.gpu.mode=host\n`,
  );
  writeFileSync(join(avds, `${name}.ini`), `path=${join(avds, `${name}.avd`)}\n`);
};
const marked = (name: string) => existsSync(join(avds, `${name}.avd/appdyno-lean`));

beforeEach(() => {
  avds = mkdtempSync(join(tmpdir(), 'appdyno-avd-'));
  sdk = mkdtempSync(join(tmpdir(), 'appdyno-sdk-'));
  vi.stubEnv('ANDROID_AVD_HOME', avds);
  vi.stubEnv('ANDROID_HOME', sdk);
  vi.stubEnv('APPDYNO_EMULATOR_ARGS', undefined);
  vi.stubEnv('APPDYNO_FULL_SIMULATORS', undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.mocked(run).mockImplementation(realRun);
  vi.mocked(emulatorRuns).mockReturnValue([]);
});

describe('the lean profile of an AVD', () => {
  it('is that of API 36 at 2048 MB, or 37 at 3072, the RAM each was measured at, as any of the three writers words it', () => {
    avd('studio');
    avd('own', API_36, 'hw.ramSize=2048', true);
    avd('megs', API_36, 'hw.ramSize=2048M');
    avd('next', API_37, 'hw.ramSize=3072', true);
    for (const name of ['studio', 'own', 'megs', 'next'])
      expect(setAvdLean(avds, name)).toEqual({
        changed: true,
        flags: ['-lowram', '-no-audio', '-no-window'],
      });
  });

  it('is none for an API with no profile yet, or a RAM other than the one measured, and nothing is marked', () => {
    avd('prior', API_35);
    avd('old', 'system-images/android-34/google_apis/arm64-v8a');
    avd('small', API_36, 'hw.ramSize=1536');
    avd('large', API_36, 'hw.ramSize=4G');
    // a person's own choice of more
    avd('next', API_37, 'hw.ramSize=4096');
    expect(setAvdLean(avds, 'prior')).toEqual({
      changed: false,
      why: 'API 35 has no lean profile yet',
    });
    expect(setAvdLean(avds, 'old').why).toBe('API 34 has no lean profile yet');
    expect(setAvdLean(avds, 'small').why).toBe(
      'its RAM is 1536 MB, and API 36 was measured lean at 2048 MB',
    );
    expect(setAvdLean(avds, 'large').why).toMatch(/^its RAM is 4096 MB/);
    expect(setAvdLean(avds, 'next').why).toBe(
      'its RAM is 4096 MB, and API 37 was measured lean at 3072 MB',
    );
    expect(['prior', 'old', 'small', 'large', 'next'].some(marked)).toBe(false);
  });

  it('of API 37 made with less RAM, as Android Studio makes one, starts it at the 3072 MB measured, its config as it was', () => {
    avd('studio', API_37, 'hw.ramSize=2G');
    const config = () => readFileSync(join(avds, 'studio.avd/config.ini'), 'utf8');
    const before = config();
    const flags = ['-memory', '3072', '-lowram', '-no-audio', '-no-window'];
    expect(setAvdLean(avds, 'studio')).toEqual({ changed: true, flags });
    expect(leanStart(avds, 'studio')).toEqual(flags);
    expect(config()).toBe(before);
    expect(madeLean(avds, 'studio', [])).toMatch(
      /^made lean: it starts with -memory 3072 -lowram /,
    );
  });

  it('is marked once, taken off by undo, and names no AVD that is not here or not a name', () => {
    avd('mine');
    expect(setAvdLean(avds, 'mine').changed).toBe(true);
    expect(setAvdLean(avds, 'mine').changed).toBe(false);
    expect(leanStart(avds, 'mine')).toEqual(['-lowram', '-no-audio', '-no-window']);
    expect(setAvdLean(avds, 'mine', { undo: true })).toEqual({ changed: true, flags: [] });
    expect(setAvdLean(avds, 'mine', { undo: true })).toEqual({ changed: false, flags: [] });
    expect(leanStart(avds, 'mine')).toBeUndefined();
    expect(() => setAvdLean(avds, 'gone')).toThrow(`no AVD gone in ${avds}`);
    expect(() => setAvdLean(avds, '../mine')).toThrow('no AVD ../mine');
  });

  it('leaves on what a person keeps, and changes one alone, in the mark that says how it starts', () => {
    avd('mine');
    expect(setAvdLean(avds, 'mine', { keep: ['sound'] })).toEqual({
      changed: true,
      flags: ['-lowram', '-no-window'],
    });
    expect(leanStart(avds, 'mine')).toEqual(['-lowram', '-no-window']);
    expect(setAvdLean(avds, 'mine', { on: ['window'], off: ['sound'] })).toEqual({
      changed: true,
      flags: ['-lowram', '-no-audio'],
    });
    expect(setAvdLean(avds, 'mine', { on: ['window'] }).changed).toBe(false);
    // the last one on: it starts as any AVD does, with no mark
    expect(setAvdLean(avds, 'mine', { on: ['memory', 'sound'] })).toEqual({
      changed: true,
      flags: [],
    });
    expect(marked('mine')).toBe(false);
    // one alone off, on an AVD that had none
    expect(setAvdLean(avds, 'mine', { off: ['window'] }).flags).toEqual(['-no-window']);
    expect(() => setAvdLean(avds, 'mine', { keep: ['siri'] })).toThrow(
      'an emulator has no feature siri',
    );
  });

  it('reads the mark an earlier appdyno left as it was meant: all of it off', () => {
    avd('mine');
    writeFileSync(
      join(avds, 'mine.avd/appdyno-lean'),
      'appdyno starts this AVD lean while this file is here: appdyno emulator lean <avd> --undo removes it\n',
    );
    expect(leanStart(avds, 'mine')).toEqual(['-lowram', '-no-audio', '-no-window']);
    expect(avdFeatures(avds, 'mine').features.map((f) => [f.id, f.state])).toEqual([
      ['memory', 'off'],
      ['sound', 'off'],
      ['window', 'off'],
    ]);
  });

  it('needs the RAM measured for its memory alone: with that kept, its sound and window may go', () => {
    avd('large', API_36, 'hw.ramSize=4G');
    expect(setAvdLean(avds, 'large', { keep: ['memory'] })).toEqual({
      changed: true,
      flags: ['-no-audio', '-no-window'],
    });
    expect(leanStart(avds, 'large')).toEqual(['-no-audio', '-no-window']);
    // an API with no profile has none of them
    avd('prior', API_35);
    expect(setAvdLean(avds, 'prior', { off: ['sound'] })).toMatchObject({
      changed: false,
      why: 'API 35 has no lean profile yet',
    });
    expect(avdFeatures(avds, 'prior')).toMatchObject({
      features: [],
      why: 'API 35 has no lean profile yet',
    });
  });

  it('starts an AVD lean only while it is marked and its API has a profile', () => {
    avd('mine');
    expect(leanStart(avds, 'mine')).toBeUndefined();
    setAvdLean(avds, 'mine');
    avd('mine', API_35);
    expect(leanStart(avds, 'mine')).toBeUndefined();
  });

  it('gives back the memory alone where a person changed its RAM since, and says so of it', () => {
    avd('mine');
    setAvdLean(avds, 'mine');
    avd('mine', API_36, 'hw.ramSize=4096');
    expect(leanStart(avds, 'mine')).toEqual(['-no-audio', '-no-window']);
    const stand = () =>
      avdFeatures(avds, 'mine').features.map((f) => [f.id, f.state, f.why].filter(Boolean));
    const why = 'its RAM is 4096 MB, and API 36 was measured lean at 2048 MB';
    expect(stand()).toEqual([
      ['memory', 'on', why],
      ['sound', 'off'],
      ['window', 'off'],
    ]);
    // another feature is still turned as asked, and the memory asked for by name is refused
    expect(setAvdLean(avds, 'mine', { on: ['sound'] })).toEqual({
      changed: true,
      flags: ['-no-window'],
    });
    expect(setAvdLean(avds, 'mine', { off: ['memory'] })).toMatchObject({ changed: false, why });
    // with its RAM as it was, what the person turned off is off again
    avd('mine');
    expect(leanStart(avds, 'mine')).toEqual(['-lowram', '-no-window']);
    expect(stand()).toEqual([
      ['memory', 'off'],
      ['sound', 'on'],
      ['window', 'off'],
    ]);
    // the memory alone off, and not held: it starts as any AVD does, and undo still takes the mark
    setAvdLean(avds, 'mine', { on: ['window'] });
    avd('mine', API_36, 'hw.ramSize=4096');
    expect(leanStart(avds, 'mine')).toBeUndefined();
    expect(setAvdLean(avds, 'mine', { undo: true })).toEqual({ changed: true, flags: [] });
    expect(marked('mine')).toBe(false);
  });

  it('is offered for a system of API 36 or 37 alone, for the Lighter of New Emulator', () => {
    const id = (api: string) => `system-images;android-${api};google_apis;arm64-v8a`;
    expect(withLean({ id: id('36') })).toEqual({ id: id('36'), lean: true });
    expect(withLean({ id: id('37.0') })).toEqual({ id: id('37.0'), lean: true });
    expect(withLean({ id: id('35') })).toEqual({ id: id('35') });
  });

  it("is listed with when its folder was made, for the hub's room, which offers the one made last of those that start lean", async () => {
    mkdirSync(join(sdk, 'emulator'));
    writeFileSync(join(sdk, 'emulator/emulator'), '#!/bin/sh\necho mine; echo full; echo gone\n', {
      mode: 0o755,
    });
    avd('mine');
    setAvdLean(avds, 'mine');
    // with no sound alone it is no lighter, as one that runs so is not listed as lean either
    avd('full');
    setAvdLean(avds, 'full', { off: ['sound'] });
    const adb = { devices: () => Promise.resolve([]) };
    const listed = await new AndroidEmulators(adb as unknown as Adb).startable();
    const born = (name: string) => Math.round(statSync(join(avds, `${name}.avd`)).birthtimeMs);
    expect(listed.map(({ id, lean, made }) => ({ id, lean, made }))).toEqual([
      { id: 'mine', lean: true, made: born('mine') },
      { id: 'full', lean: undefined, made: born('full') },
      { id: 'gone', lean: undefined, made: undefined },
    ]);
  });
});

describe('an AVD made', () => {
  it('is lean, its answer saying so and how to undo it, unless full was asked, as by the variable', async () => {
    avd('made');
    expect(madeLean(avds, 'made')).toBeUndefined();
    expect(marked('made')).toBe(false);
    expect(madeLean(avds, 'made', [])).toBe(
      'made lean: it starts with -lowram -no-audio -no-window (appdyno emulator lean made --undo starts it as before)',
    );
    expect(marked('made')).toBe(true);
    avd('prior', API_35);
    expect(madeLean(avds, 'prior', [])).toBe('made full: API 35 has no lean profile yet');
    expect(marked('prior')).toBe(false);
    // made by the driver, as manage_simulator, appdyno manage-simulator and the hub make one
    mkdirSync(join(sdk, 'emulator'), { recursive: true });
    writeFileSync(join(sdk, 'emulator/emulator'), '#!/bin/sh\n', { mode: 0o755 });
    mkdirSync(join(sdk, API_36), { recursive: true });
    vi.stubEnv('ADB', '/usr/bin/true');
    const emulators = new AndroidEmulators({} as Adb);
    const system = 'system-images;android-36;google_apis;arm64-v8a';
    const notes: string[] = [];
    await inCall({ notes }, () => emulators.create({ name: 'a', model: 'pixel_7', system }));
    expect(marked('a')).toBe(true);
    expect(notes).toEqual([expect.stringMatching(/^made lean: /)]);
    await emulators.create({ name: 'b', model: 'pixel_7', system, full: true });
    vi.stubEnv('APPDYNO_FULL_SIMULATORS', '1');
    await emulators.create({ name: 'c', model: 'pixel_7', system });
    expect([marked('b'), marked('c')]).toEqual([false, false]);
  });

  it('keeps on what is asked, by the call or the variable, its answer naming it', async () => {
    mkdirSync(join(sdk, 'emulator'), { recursive: true });
    writeFileSync(join(sdk, 'emulator/emulator'), '#!/bin/sh\n', { mode: 0o755 });
    mkdirSync(join(sdk, API_37), { recursive: true });
    vi.stubEnv('ADB', '/usr/bin/true');
    const emulators = new AndroidEmulators({} as Adb);
    const system = 'system-images;android-37.0;google_apis;arm64-v8a';
    const ram = (name: string) =>
      /^hw\.ramSize=(\d+)$/m.exec(readFileSync(join(avds, `${name}.avd/config.ini`), 'utf8'))?.[1];
    const make = async (name: string, keep?: string[]) => {
      const notes: string[] = [];
      await inCall({ notes }, () =>
        emulators.create({ name, model: 'pixel_7', system, ...(keep && { keep }) }),
      );
      return notes;
    };
    expect(await make('a', ['sound', 'window'])).toEqual([
      'made lean but for sound, window: it starts with -lowram (appdyno emulator lean a --undo starts it as before)',
    ]);
    // the emulator's own RAM is that of a full one
    vi.stubEnv('APPDYNO_KEEP_FEATURES', 'memory,widgets');
    expect((await make('b'))[0]).toMatch(/^made lean but for memory: it starts with -no-audio /);
    expect([ram('a'), ram('b')]).toEqual(['3072', '2048']);
    expect(await make('c', ['memory', 'sound', 'window'])).toEqual([
      'made full: every feature is kept on',
    ]);
    expect(marked('c')).toBe(false);
    await expect(make('d', ['siri'])).rejects.toThrow('an emulator has no feature siri');
    expect(existsSync(join(avds, 'd.avd'))).toBe(false);
  });

  it('of API 37 is written with the 3072 MB it was measured lean at, and a full one with 2048', async () => {
    mkdirSync(join(sdk, 'emulator'), { recursive: true });
    writeFileSync(join(sdk, 'emulator/emulator'), '#!/bin/sh\n', { mode: 0o755 });
    mkdirSync(join(sdk, API_37), { recursive: true });
    vi.stubEnv('ADB', '/usr/bin/true');
    const emulators = new AndroidEmulators({} as Adb);
    const system = 'system-images;android-37.0;google_apis;arm64-v8a';
    const ram = (name: string) =>
      /^hw\.ramSize=(\d+)$/m.exec(readFileSync(join(avds, `${name}.avd/config.ini`), 'utf8'))?.[1];
    await emulators.create({ name: 'lean', model: 'pixel_7', system });
    await emulators.create({ name: 'full', model: 'pixel_7', system, full: true });
    expect([ram('lean'), marked('lean')]).toEqual(['3072', true]);
    expect([ram('full'), marked('full')]).toEqual(['2048', false]);
  });
});

describe('an AVD avdmanager makes, as any but a Pixel 7', () => {
  const system = 'system-images;android-37.0;google_apis;arm64-v8a';
  const config = (name: string) => readFileSync(join(avds, `${name}.avd/config.ini`), 'utf8');
  /** avdmanager as it writes a Pixel 9: 2G of RAM, and drawing left to the emulator's own choice. */
  const make = async (name: string, full = false) => {
    mkdirSync(join(sdk, 'cmdline-tools/latest/bin'), { recursive: true });
    mkdirSync(join(sdk, API_37), { recursive: true });
    writeFileSync(
      join(sdk, 'cmdline-tools/latest/bin/avdmanager'),
      `#!/bin/sh
mkdir -p "${avds}/$4.avd"
printf 'hw.device.name=pixel_9\nimage.sysdir.1=${API_37}/\nhw.ramSize=2G\nhw.gpu.enabled=no\nhw.gpu.mode=auto\nvm.heapSize=256M\n' >"${avds}/$4.avd/config.ini"
echo path=${avds}/$4.avd >"${avds}/$4.ini"
`,
      { mode: 0o755 },
    );
    const notes: string[] = [];
    await inCall({ notes }, () =>
      new AndroidEmulators({} as Adb).create({ name, model: 'pixel_9', system, full }),
    );
    return notes;
  };

  it('has the RAM its API was measured lean at, so that Lighter makes it lean, and a full one its own', async () => {
    expect(await make('lean')).toEqual([
      expect.stringMatching(/^made lean: it starts with -lowram /),
    ]);
    expect(marked('lean')).toBe(true);
    expect(config('lean')).toMatch(/^hw\.ramSize=3072$/m);
    await make('full', true);
    expect(marked('full')).toBe(false);
    expect(config('full')).toMatch(/^hw\.ramSize=2G$/m);
    // each other word of avdmanager's stays
    expect(config('lean')).toMatch(/^vm\.heapSize=256M$/m);
  });

  it("draws on a Mac's GPU, where the emulator's own choice with no window drew on the CPU", async () => {
    for (const [name, full] of [
      ['lean', false],
      ['full', true],
    ] as const) {
      await onHost('darwin', () => make(name, full));
      expect(config(name)).toMatch(/^hw\.gpu\.enabled=yes$/m);
      expect(config(name)).toMatch(/^hw\.gpu\.mode=host$/m);
      expect(config(name).match(/hw\.gpu\.mode/g)).toHaveLength(1);
    }
    // another host's keeps avdmanager's word
    await onHost('linux', () => make('linux', false));
    expect(config('linux')).toMatch(/^hw\.gpu\.mode=auto$/m);
  });
});

/** An emulator that writes the flags it was started with, and is up until `emu kill`, as adb lists it. */
function fakeEmulator(said: (serial: string, command: string) => string) {
  const up = join(sdk, 'up');
  mkdirSync(join(sdk, 'emulator'), { recursive: true });
  writeFileSync(
    join(sdk, 'emulator/emulator'),
    `#!/bin/sh\necho "$@" >>${join(sdk, 'args')}\ntouch ${up}\nsleep 3\n`,
    { mode: 0o755 },
  );
  const serial = 'emulator-5730';
  const adb = {
    devices: () => Promise.resolve(existsSync(up) ? [{ serial, state: 'device' }] : []),
    exec: (s: string, command: string) => Promise.resolve(said(s, command)),
    // the device goes as `emu kill` returns
    run: (args: string[]) => {
      if (args.includes('kill')) rmSync(up, { force: true });
      return Promise.resolve('OK');
    },
  };
  vi.stubEnv('APPDYNO_EMULATOR_FIRST_PORT', '5730');
  const starts = () => readFileSync(join(sdk, 'args'), 'utf8').trim().split('\n');
  return { emulators: new AndroidEmulators(adb as unknown as Adb), starts };
}

describe('an AVD started', () => {
  const booted = (_: string, command: string) => (command.includes('has-feature') ? 'true' : '1');

  it('with its lean flags beside the defaults where it is marked, and as before where it is not', async () => {
    avd('mine');
    avd('theirs');
    setAvdLean(avds, 'mine');
    const { emulators, starts } = fakeEmulator(booted);
    await emulators.boot('mine');
    await emulators.shutdown('emulator-5730');
    await emulators.boot('theirs');
    const [lean, before] = starts();
    expect(lean).toMatch(/-no-snapshot-save -no-boot-anim -lowram -no-audio -no-window -grpc \d+/);
    expect(before).not.toMatch(/-lowram|-no-audio|-no-window/);
  });

  it("with a person's APPDYNO_EMULATOR_ARGS alone, which win over the lean flags", async () => {
    avd('mine');
    setAvdLean(avds, 'mine');
    vi.stubEnv('APPDYNO_EMULATOR_ARGS', '-no-snapshot -gpu host');
    const { emulators, starts } = fakeEmulator(booted);
    await emulators.boot('mine');
    expect(starts()[0]).toMatch(
      /^-avd mine -port 5730 -no-snapshot -gpu host -grpc \d+ -grpc-use-token$/,
    );
  });

  it('again without -lowram where its system took it for a device of low RAM, saying so', async () => {
    avd('mine');
    setAvdLean(avds, 'mine');
    const { emulators, starts } = fakeEmulator((_, command) =>
      command.includes('has-feature') ? 'false' : '1',
    );
    const notes: string[] = [];
    expect(await inCall({ notes }, () => emulators.boot('mine'))).toBe('emulator-5730');
    const [first, again] = starts();
    expect(first).toContain('-lowram');
    expect(again).toContain('-no-audio -no-window');
    expect(again).not.toContain('-lowram');
    expect(notes).toEqual([
      'mine started again without -lowram, as its system took it for a device of low RAM',
    ]);
  });
});

describe('the features of an emulator', () => {
  const adb = (running?: string) =>
    ({
      devices: () => Promise.resolve(running ? [{ serial: 'emulator-5554', state: 'device' }] : []),
      run: () => Promise.resolve(`${running ?? ''}\nOK\n`),
    }) as unknown as Adb;
  const states = async (emulators: AndroidEmulators, id: string) => {
    const { features, ...device } = await emulators.features(id);
    return {
      ...device,
      features: features.map((f) => (f.waits ? `${f.id} ${f.state}, waits` : `${f.id} ${f.state}`)),
    };
  };

  it('stand as its mark has them while it is shut down, by the name of its AVD', async () => {
    avd('mine');
    const emulators = new AndroidEmulators(adb());
    expect(await states(emulators, 'mine')).toEqual({
      id: 'mine',
      name: 'mine',
      system: 'API 36',
      running: false,
      features: ['memory on', 'sound on', 'window on'],
    });
    const set = await emulators.setFeatures('mine', { off: ['memory', 'sound'] });
    expect(set.features.map((f) => f.state)).toEqual(['off', 'off', 'on']);
    await expect(emulators.features('gone')).rejects.toThrow('no AVD gone');
  });

  it('of one that runs say which wait for its next start, by the flags its process has', async () => {
    avd('mine');
    setAvdLean(avds, 'mine', { keep: ['window'] });
    listing([`${QEMU} -avd mine -port 5554 -no-audio -no-window -grpc 1`]);
    const emulators = new AndroidEmulators(adb('mine'));
    const lines = ['memory off, waits', 'sound off', 'window on, waits'];
    expect(await states(emulators, 'emulator-5554')).toEqual({
      id: 'emulator-5554',
      name: 'mine',
      system: 'API 36',
      running: true,
      features: lines,
    });
    // by its AVD's name too, as a person knows it
    expect((await states(emulators, 'mine')).features).toEqual(lines);
  });
});

describe('a device of normal RAM', () => {
  it('is what the guest says, and what a call that fails cannot deny', async () => {
    const adb = (said: Promise<string>) => ({ exec: () => said }) as unknown as Adb;
    expect(await ramNormal(adb(Promise.resolve('true\n')), 'emulator-5554')).toBe(true);
    expect(await ramNormal(adb(Promise.resolve('false\n')), 'emulator-5554')).toBe(false);
    expect(await ramNormal(adb(Promise.reject(new Error('gone'))), 'emulator-5554')).toBe(true);
  });
});

const QEMU = '/sdk/emulator/qemu/darwin-aarch64/qemu-system-aarch64-headless';
const listing = (lines: string[]) =>
  vi
    .mocked(run)
    .mockImplementation(((cmd: string, args?: readonly string[]) =>
      cmd === 'ps'
        ? Promise.resolve({ stdout: lines.join('\n'), stderr: '' })
        : realRun(cmd, args as string[])) as typeof run);

describe('what an emulator draws by', () => {
  const says = (name: string, mode: string) =>
    writeFileSync(
      join(avds, `${name}.avd/hardware-qemu.ini`),
      `hw.ramSize = 2560\nhw.gpu.enabled = true\nhw.gpu.mode = ${mode}\n`,
    );

  it('is what it came to, by the file it writes as it starts, though no flag names it', async () => {
    avd('mine');
    says('mine', 'host');
    listing([`${QEMU} -avd mine -port 5554 -no-window`]);
    expect(await gpuCheck('emulator-5554')).toEqual({
      name: 'emulator gpu',
      ok: true,
      warn: false,
      detail: 'host',
    });
    // `auto` with no window came to a renderer on the CPU
    says('mine', 'lavapipe');
    listing([`${QEMU} -avd mine -port 5554 -gpu auto -no-window`]);
    expect(await gpuCheck('emulator-5554')).toMatchObject({
      ok: false,
      warn: true,
      detail: 'lavapipe',
      fix: expect.stringContaining('start the emulator with -gpu host') as unknown,
    });
  });

  it('is the flag it started with where that file is not there, and not said where neither tells', async () => {
    listing([`${QEMU} -avd mine -port 5554 -gpu host`]);
    expect(await gpuCheck('emulator-5554')).toMatchObject({ ok: true, detail: 'host' });
    listing([`${QEMU} -avd mine -port 5554`]);
    expect(await gpuCheck('emulator-5554')).toMatchObject({ warn: true, detail: 'unknown' });
    vi.mocked(run).mockRejectedValue(new Error('no ps'));
    expect(await gpuCheck('emulator-5554')).toBeUndefined();
  });
});

describe('list_devices', () => {
  const reads = () => vi.mocked(run).mock.calls.filter(([cmd]) => cmd === 'ps').length;
  const listed = () =>
    androidProvider({
      devices: () =>
        Promise.resolve(
          ['emulator-5554', 'emulator-5556', 'emulator-5558', 'R58M'].map((serial) => ({
            serial,
            state: 'device',
            props: { model: 'sdk_gphone64_arm64' },
          })),
        ),
    } as unknown as Adb)
      .list()
      .then((all) => all.map((d) => d.model));

  it('says lean of an emulator running with the memory of its profile, read from its flags and not from its mark', async () => {
    avd('lean');
    avd('marked');
    setAvdLean(avds, 'marked');
    avd('prior', API_35);
    avd('studio', API_37, 'hw.ramSize=2G');
    listing([
      `${QEMU} -avd lean -port 5554 -no-snapshot-save -no-boot-anim -lowram -no-audio -no-window -grpc 1 -grpc-use-token`,
      // marked, but started by Android Studio with its window
      `${QEMU.replace('-headless', '')} -avd marked -port 5556 -netdelay none -grpc-use-token`,
      // the flags of a profile its API has not
      `${QEMU} -avd prior -port 5558 -lowram -no-audio -no-window`,
    ]);
    const plain = 'sdk_gphone64_arm64';
    expect(await listed()).toEqual([`lean ${plain}`, plain, plain, plain]);
    // Android Studio's API 37 is lean at the RAM it was started with, and without it is not
    const studio = `${QEMU} -avd studio -port 5554 -lowram -no-audio -no-window`;
    listing([studio, `${studio.replace('5554', '5556')} -memory 3072`]);
    expect(await listed()).toEqual([plain, `lean ${plain}`, plain, plain]);
  });

  it('reads a process once, as it keeps its flags, and again one that took its port since', async () => {
    avd('lean');
    const lean = `${QEMU} -avd lean -port 5554 -lowram -no-audio -no-window`;
    listing([lean]);
    let pid = 4242;
    vi.mocked(emulatorRuns).mockImplementation((serial) =>
      serial === 'emulator-5554' ? [{ pid, alive: true, value: () => undefined }] : [],
    );
    vi.mocked(run).mockClear();
    expect((await listed())[0]).toBe('lean sdk_gphone64_arm64');
    expect((await listed())[0]).toBe('lean sdk_gphone64_arm64');
    // emulator-5556 and 5558 have no run file, so their lines are read at each list
    expect(reads()).toBe(2);
    listing([`${QEMU} -avd lean -port 5554 -no-window`]);
    pid = 4343;
    expect((await listed())[0]).toBe('sdk_gphone64_arm64');
  });

  it('lists as before where the processes cannot be read', async () => {
    vi.mocked(run).mockRejectedValue(new Error('no ps'));
    expect(await listed()).toEqual(Array(4).fill('sdk_gphone64_arm64'));
  });
});
