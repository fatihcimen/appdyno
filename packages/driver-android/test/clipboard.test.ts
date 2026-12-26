import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onMac, run } from '@appdyno/core';
import type { Adb } from '../src/adb.js';
import { AndroidAgentLauncher } from '../src/agent.js';
import { clipboardShared, sharedWithMac } from '../src/clipboard.js';
import { AndroidDevice } from '../src/device.js';

vi.mock('@appdyno/core', async (original) => ({
  ...(await original<typeof import('@appdyno/core')>()),
  run: vi.fn(),
  onMac: vi.fn(() => true),
}));

// as `ps -o args=` lists them
const SDK = '/Users/a/Library/Android/sdk/emulator';
const WINDOWED = `${SDK}/qemu/darwin-aarch64/qemu-system-aarch64 -avd Pixel_9 -port 5554 -no-snapshot-save -no-boot-anim -grpc 50051 -grpc-use-token`;
const HEADLESS = `${SDK}/qemu/darwin-aarch64/qemu-system-aarch64-headless -avd qa -port 5556 -no-window -no-audio`;
const OTHERS = [
  '/usr/sbin/cfprefsd agent',
  // the launcher, which execs one of the two
  `${SDK}/emulator -avd qa -port 5556 -no-window -no-audio`,
  `${SDK}/netsimd -s {"devices":[]} --logtostderr`,
].join('\n');

/** This Mac's processes as the fake `ps` lists them. */
const mac = (processes: string) =>
  vi.mocked(run).mockResolvedValue({ stdout: processes, stderr: '' });
/** A device whose agent is never reached here: what gets past the guard says so. */
const device = (serial: string) => new AndroidDevice(serial, {} as Adb);
const listed = () => vi.mocked(run).mock.calls.filter(([cmd]) => cmd === 'ps').length;

it('reads no executable names on Linux, which cuts a headless one to qemu-system-x86 as it would one with a window', async () => {
  vi.mocked(onMac).mockReturnValue(false);
  const ps = (_cmd: string, args?: readonly string[]) =>
    Promise.resolve({
      stdout: args?.includes('comm=')
        ? 'qemu-system-x86\n'
        : HEADLESS.replaceAll('darwin-aarch64', 'linux-x86_64').replaceAll('aarch64', 'x86_64'),
      stderr: '',
    });
  vi.mocked(run).mockImplementation(ps as unknown as typeof run);
  expect(await clipboardShared('emulator-5554')).toBe(false);
  vi.mocked(onMac).mockReturnValue(true);
  vi.mocked(run).mockReset();
});

describe("an emulator's clipboard and the Mac's", () => {
  beforeEach(() => {
    vi.mocked(run).mockReset();
    vi.spyOn(AndroidAgentLauncher.prototype, 'connect').mockRejectedValue(
      new Error('reached the device'),
    );
  });

  it('is apart only while every emulator on this Mac is a headless one', () => {
    expect(sharedWithMac(`${OTHERS}\n${HEADLESS}`)).toBe(false);
    expect(sharedWithMac(HEADLESS.replaceAll('aarch64', 'x86_64'))).toBe(false);
    expect(sharedWithMac(`${OTHERS}\n${HEADLESS}\n${WINDOWED}`)).toBe(true);
    expect(sharedWithMac(WINDOWED.replaceAll('aarch64', 'x86_64'))).toBe(true);
    // Android Studio's, its window kept inside the studio
    expect(sharedWithMac(`${WINDOWED} -qt-hide-window -idle-grpc-timeout 300`)).toBe(true);
    // no emulator found to say how this one runs, and a QEMU of something else
    expect(sharedWithMac(OTHERS)).toBe(true);
    expect(sharedWithMac(`${HEADLESS}\n/opt/homebrew/bin/qemu-system-aarch64 -M virt`)).toBe(true);
  });

  it('refuses a read, a write and a key that copies or pastes while it may be shared, before the agent', async () => {
    mac(`${OTHERS}\n${WINDOWED}\n${HEADLESS}`);
    const d = device('emulator-5556');
    const refused = (start: RegExp) => ({
      code: 'UNSUPPORTED',
      message: expect.stringMatching(start) as unknown,
      hint: expect.stringContaining('-no-window') as unknown,
    });
    const shares = "an emulator with a window shares its clipboard with this Mac's, so";
    await expect(d.setClipboard('pano')).rejects.toMatchObject(
      refused(new RegExp(`^${shares} this text would go on your Mac's clipboard`)),
    );
    await expect(d.getClipboard()).rejects.toMatchObject(
      refused(/a read would hand it out: one started with -no-window shares none$/),
    );
    await expect(d.key('v', {}, ['command'])).rejects.toMatchObject(refused(/a paste would put/));
    await expect(d.key('c', {}, ['control'])).rejects.toMatchObject(refused(/what it copies/));
    await expect(d.key('x', {}, ['command'])).rejects.toMatchObject(refused(/what it copies/));
    // each by executable and by arguments
    expect(listed()).toBe(10);
  });

  it('lets them reach a headless emulator and a phone, and lists nothing for anything else', async () => {
    mac(`${OTHERS}\n${HEADLESS}`);
    await expect(device('emulator-5556').setClipboard('pano')).rejects.toThrow(
      'reached the device',
    );
    mac(WINDOWED);
    await expect(device('R5CT1234ABC').getClipboard()).rejects.toThrow('reached the device');
    await expect(device('emulator-5554').key('a', {}, ['command'])).rejects.toThrow(
      'reached the device',
    );
    await expect(device('emulator-5554').key('v')).rejects.toThrow('reached the device');
    expect(listed()).toBe(2);
  });
});

describe("a refusal's way out, an emulator started with -no-window", () => {
  /** This Mac's SDK with emulator 37.2.12, and the AVD Pixel_9 of this image. */
  const avdOf = (image: string) => {
    const sdk = mkdtempSync(join(tmpdir(), 'appdyno-sdk-'));
    mkdirSync(join(sdk, 'emulator'));
    writeFileSync(join(sdk, 'emulator/emulator'), '#!/bin/sh\n', { mode: 0o755 });
    writeFileSync(join(sdk, 'emulator/source.properties'), 'Pkg.Revision=37.2.12\n');
    const avds = mkdtempSync(join(tmpdir(), 'appdyno-avd-'));
    mkdirSync(join(avds, 'Pixel_9.avd'));
    writeFileSync(join(avds, 'Pixel_9.avd/config.ini'), `image.sysdir.1=${image}\n`);
    vi.stubEnv('ANDROID_HOME', sdk);
    vi.stubEnv('ANDROID_AVD_HOME', avds);
  };
  const hint = async () => {
    mac(WINDOWED);
    const e: unknown = await device('emulator-5554')
      .getClipboard()
      .catch((x: unknown) => x);
    return (e as { hint?: string }).hint;
  };
  afterEach(() => vi.unstubAllEnvs());

  it("names the flags its AVD boots with where the variable names none, as it replaces them: GuestAngle's on a Mac", async () => {
    avdOf('system-images/android-37.0/google_apis/arm64-v8a/');
    expect(await hint()).toContain(
      'APPDYNO_EMULATOR_ARGS="-no-window -no-snapshot-save -no-boot-anim -feature GuestAngle -no-snapshot-load"',
    );
  });

  it('names the command that takes the window away, for an AVD that can start without one', async () => {
    avdOf('system-images/android-36/google_apis/arm64-v8a/');
    expect(await hint()).toContain(
      'start the emulator with -no-window (appdyno emulator features Pixel_9 --off window, or APPDYNO_EMULATOR_ARGS="',
    );
    avdOf('system-images/android-35/google_apis/arm64-v8a/');
    expect(await hint()).toContain('with -no-window (APPDYNO_EMULATOR_ARGS="');
  });

  it('names no GuestAngle for an AVD that boots without it', async () => {
    avdOf('system-images/android-36/google_apis/arm64-v8a/');
    expect(await hint()).toContain(
      'APPDYNO_EMULATOR_ARGS="-no-window -no-snapshot-save -no-boot-anim")',
    );
  });
});
