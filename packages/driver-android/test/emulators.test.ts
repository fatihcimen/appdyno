import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { processAlive, stoppable } from '@appdyno/core';
import { onHost } from '@appdyno/testing/fake-host.js';
import { describe, expect, it, vi } from 'vitest';
import type { Adb } from '../src/adb.js';
import { AndroidEmulators, guestAngle, portFor } from '../src/emulators.js';

describe('an emulator started', () => {
  it('takes the port it ran on again, so that its serial comes back, and else the first free one', () => {
    const taken = new Set(['emulator-5554']);
    expect(portFor(taken, 'emulator-5682')).toBe(5682);
    expect(portFor(taken)).toBe(5556);
    expect(portFor(new Set(['emulator-5554', 'emulator-5682']), 'emulator-5682')).toBe(5556);
    expect(portFor(new Set(), 'R5CT10ABCDE')).toBe(5554);
  });

  it('comes back on the port it was listed on, as a window that waits for it knows it by that serial', async () => {
    const sdk = mkdtempSync(join(tmpdir(), 'appdyno-sdk-'));
    mkdirSync(join(sdk, 'emulator'));
    // lists one AVD, and as the emulator itself stays up a moment
    writeFileSync(
      join(sdk, 'emulator/emulator'),
      '#!/bin/sh\nif [ "$1" = "-list-avds" ]; then echo Pixel_34; else sleep 3; fi\n',
      { mode: 0o755 },
    );
    vi.stubEnv('ANDROID_HOME', sdk);
    vi.stubEnv('APPDYNO_EMULATOR_ARGS', '-no-window');
    let up = ['emulator-5642'];
    const then: string[] = [];
    const adb = {
      devices: () => {
        const now = up;
        if (then.length > 0) up = then;
        return Promise.resolve(now.map((serial) => ({ serial, state: 'device' })));
      },
      run: () => Promise.resolve('Pixel_34\nOK'),
      exec: () => Promise.resolve('1'),
    };
    const emulators = new AndroidEmulators(adb as unknown as Adb);
    expect((await emulators.startable()).map((d) => d.id)).toEqual(['emulator-5642']);
    // it went, another took the first port, and whatever starts next answers at once
    up = ['emulator-5554'];
    then.push('emulator-5554', 'emulator-5556', 'emulator-5642');
    expect(await emulators.boot('Pixel_34')).toBe('emulator-5642');
  });

  it('is up once the look of its display is on, which a first start gets seconds after its system is up', async () => {
    const sdk = mkdtempSync(join(tmpdir(), 'appdyno-sdk-'));
    mkdirSync(join(sdk, 'emulator'));
    writeFileSync(join(sdk, 'emulator/emulator'), '#!/bin/sh\nsleep 3\n', { mode: 0o755 });
    const avds = mkdtempSync(join(tmpdir(), 'appdyno-avd-'));
    mkdirSync(join(avds, 'Pixel_34.avd'));
    writeFileSync(join(avds, 'Pixel_34.avd/config.ini'), 'hw.device.name = pixel_7\n');
    vi.stubEnv('ANDROID_HOME', sdk);
    vi.stubEnv('ANDROID_AVD_HOME', avds);
    vi.stubEnv('APPDYNO_EMULATOR_ARGS', '-no-window');
    const looks = ['[ ]', '[ ]', '[x]'];
    let count = 20;
    const adb = {
      devices: () => Promise.resolve([{ serial: 'emulator-5554', state: 'device' }]),
      exec: (_: string, command: string) =>
        Promise.resolve(
          command.startsWith('getprop')
            ? '1'
            : `${String(looks.length > 1 ? looks.shift() : looks[0])} com.android.internal.emulation.pixel_7\n as.${String(count++)}`,
        ),
    };
    const free = { devices: () => Promise.resolve([]) };
    let asked = 0;
    const emulators = new AndroidEmulators({
      ...adb,
      // its port is free as it is chosen
      devices: () => (asked++ === 0 ? free : adb).devices(),
    } as unknown as Adb);
    expect(await emulators.boot('Pixel_34')).toBe('emulator-5554');
    expect(looks).toEqual(['[x]']);
    vi.unstubAllEnvs();
  });

  it("names an AVD's model from the folder ANDROID_AVD_HOME names, where avdmanager and the emulator both keep it", async () => {
    const sdk = mkdtempSync(join(tmpdir(), 'appdyno-sdk-'));
    mkdirSync(join(sdk, 'emulator'));
    writeFileSync(join(sdk, 'emulator/emulator'), '#!/bin/sh\necho Pixel_34\n', { mode: 0o755 });
    const avds = mkdtempSync(join(tmpdir(), 'appdyno-avd-'));
    mkdirSync(join(avds, 'Pixel_34.avd'));
    writeFileSync(join(avds, 'Pixel_34.avd/config.ini'), 'hw.device.name=pixel_6\n');
    vi.stubEnv('ANDROID_HOME', sdk);
    vi.stubEnv('ANDROID_AVD_HOME', avds);
    const adb = { devices: () => Promise.resolve([]) };
    const emulators = new AndroidEmulators(adb as unknown as Adb);
    expect(await emulators.startable()).toEqual([
      {
        id: 'Pixel_34',
        name: 'Pixel_34',
        model: 'Pixel 6',
        state: 'stopped',
        made: expect.any(Number) as number,
      },
    ]);
    vi.unstubAllEnvs();
  });
});

describe('emulators listed again and again, as the hub does every 2 s', () => {
  it('starts no process for what cannot have changed: the AVDs of a folder as it was, the AVD of a process that runs', async () => {
    const home = mkdtempSync(join(tmpdir(), 'appdyno-home-'));
    const running = join(home, 'Library/Caches/TemporaryItems/avd/running');
    const avds = join(home, 'avd');
    const sdk = join(home, 'sdk');
    for (const dir of [running, avds, join(sdk, 'emulator')]) mkdirSync(dir, { recursive: true });
    const log = join(home, 'listed');
    writeFileSync(log, '');
    writeFileSync(join(sdk, 'emulator/emulator'), `#!/bin/sh\necho x >> ${log}\necho Pixel_34\n`, {
      mode: 0o755,
    });
    vi.stubEnv('HOME', home);
    vi.stubEnv('ANDROID_HOME', sdk);
    vi.stubEnv('ANDROID_AVD_HOME', avds);
    const asked: string[] = [];
    const adb = {
      devices: () => Promise.resolve([{ serial: 'emulator-5554', state: 'device' }]),
      run: (args: string[]) => {
        asked.push(args.join(' '));
        return Promise.resolve('Pixel_34\nOK');
      },
    };
    const emulators = new AndroidEmulators(adb as unknown as Adb);
    const run = (pid: number) => join(running, `pid_${pid}.ini`);
    writeFileSync(run(process.pid), 'port.serial=5554\n');
    const look = async () => {
      expect((await emulators.startable()).map((d) => d.id)).toEqual(['emulator-5554']);
      return [readFileSync(log, 'utf8').length / 2, asked.length];
    };
    expect(await look()).toEqual([1, 1]);
    expect(await look()).toEqual([1, 1]);
    // another process on the same port may be another AVD's
    rmSync(run(process.pid));
    writeFileSync(run(process.ppid), 'port.serial=5554\n');
    expect(await look()).toEqual([1, 2]);
    // an AVD made or removed changes the folder
    writeFileSync(join(avds, 'New.ini'), '');
    expect(await look()).toEqual([2, 2]);
    // with no file of the process, as on Linux, it is asked each time
    rmSync(run(process.ppid));
    expect(await look()).toEqual([2, 3]);
    expect(await look()).toEqual([2, 4]);
    vi.unstubAllEnvs();
  });
});

describe('an emulator drawn by ANGLE over Vulkan', () => {
  /** An SDK's emulator of this revision, and an AVD of this image, as the SDK and avdmanager write them. */
  const made = (revision: string, image: string) => {
    const sdk = mkdtempSync(join(tmpdir(), 'appdyno-sdk-'));
    mkdirSync(join(sdk, 'emulator'));
    // as this Mac's SDK has it, with no newline at its end
    writeFileSync(
      join(sdk, 'emulator/source.properties'),
      `Pkg.UserSrc=false\nPkg.Revision=${revision}\nPkg.Path=emulator\nPkg.Desc=Android Emulator\nPkg.BuildId=16428233`,
    );
    const avds = mkdtempSync(join(tmpdir(), 'appdyno-avd-'));
    mkdirSync(join(avds, 'lane.avd'));
    writeFileSync(
      join(avds, 'lane.avd/config.ini'),
      `hw.gpu.enabled=yes\nhw.gpu.mode=host\nimage.sysdir.1=${image}\n`,
    );
    vi.stubEnv('ANDROID_AVD_HOME', avds);
    return join(sdk, 'emulator/emulator');
  };
  const API_37 = 'system-images/android-37.0/google_apis/arm64-v8a/';

  it('boots so on a Mac, cold, by the emulator and the image it was seen to work on', async () => {
    await onHost('darwin', () => {
      expect(guestAngle(made('37.2.12', API_37), 'lane')).toEqual([
        '-feature',
        'GuestAngle',
        '-no-snapshot-load',
      ]);
      expect(guestAngle(made('37.10.1', API_37), 'lane')).toHaveLength(3);
    });
    vi.unstubAllEnvs();
  });

  it("reads the image's API wherever its folder is written from: whole, as appdyno writes it, or from the SDK's root", async () => {
    await onHost('darwin', () => {
      const flags = ['-feature', 'GuestAngle', '-no-snapshot-load'];
      // as appdyno's own AVD has it, which this read missed
      const whole = `/Users/someone/Library/Android/sdk/${API_37}`;
      expect(guestAngle(made('37.2.12', whole), 'lane')).toEqual(flags);
      // as avdmanager and Android Studio write it
      expect(guestAngle(made('37.2.12', API_37), 'lane')).toEqual(flags);
      expect(
        guestAngle(made('37.2.12', whole.replace('android-37.0', 'android-36')), 'lane'),
      ).toEqual([]);
    });
    vi.unstubAllEnvs();
  });

  it('leaves the rest as they were: Linux, an older emulator or image, and what is not known', async () => {
    await onHost('linux', () => expect(guestAngle(made('37.2.12', API_37), 'lane')).toEqual([]));
    await onHost('darwin', () => {
      expect(guestAngle(made('37.2.11', API_37), 'lane')).toEqual([]);
      const api36 = 'system-images/android-36/google_apis/arm64-v8a/';
      expect(guestAngle(made('37.2.12', api36), 'lane')).toEqual([]);
      expect(guestAngle(made('37.2.12', API_37), 'another')).toEqual([]);
      expect(guestAngle('/none/emulator/emulator', 'lane')).toEqual([]);
    });
    vi.unstubAllEnvs();
  });
});

describe('an emulator shut down', () => {
  it('lets the system write its settings to disk first, as a put-back just before was lost to the kill', async () => {
    const calls: string[] = [];
    let up = true;
    const adb = {
      exec: (serial: string, command: string) => {
        calls.push(`${serial}: ${command}`);
        return Promise.resolve('');
      },
      run: (args: string[]) => {
        calls.push(args.join(' '));
        up = false;
        return Promise.resolve('OK');
      },
      devices: () => Promise.resolve(up ? [{ serial: 'emulator-5730', state: 'device' }] : []),
    };
    await new AndroidEmulators(adb as unknown as Adb).shutdown('emulator-5730');
    expect(calls).toEqual(['emulator-5730: sleep 3; sync', '-s emulator-5730 emu kill']);
  });

  it('by its AVD, where its start has ended and it runs as a serial, and by none where it does not run', async () => {
    const calls: string[] = [];
    let up = true;
    const adb = {
      exec: (serial: string, command: string) => {
        calls.push(`${serial}: ${command}`);
        return Promise.resolve('');
      },
      run: (args: string[]) => {
        calls.push(args.join(' '));
        if (args.includes('avd')) return Promise.resolve('Pixel_34\r\nOK');
        up = false;
        return Promise.resolve('OK');
      },
      devices: () => Promise.resolve(up ? [{ serial: 'emulator-5554', state: 'device' }] : []),
    };
    const emulators = new AndroidEmulators(adb as unknown as Adb);
    await emulators.shutdown('Pixel_34');
    expect(calls).toEqual([
      '-s emulator-5554 emu avd name',
      'emulator-5554: sleep 3; sync',
      '-s emulator-5554 emu kill',
    ]);
    calls.length = 0;
    await emulators.shutdown('Pixel_34');
    expect(calls).toEqual([]);
  });
});

describe('an emulator stopped while it starts', () => {
  it(
    'ends with all it began, though it has no serial yet to be killed by',
    { timeout: 30_000 },
    async () => {
      const sdk = mkdtempSync(join(tmpdir(), 'appdyno-sdk-'));
      mkdirSync(join(sdk, 'emulator'));
      const began = join(sdk, 'began.pid');
      // what it begins goes on beside it, as its qemu does
      writeFileSync(
        join(sdk, 'emulator/emulator'),
        `#!/bin/sh\nsleep 30 &\necho $! > '${began}'\nwait\n`,
        { mode: 0o755 },
      );
      vi.stubEnv('ANDROID_HOME', sdk);
      vi.stubEnv('APPDYNO_EMULATOR_ARGS', '-no-window');
      const adb = { devices: () => Promise.resolve([]) };
      const emulators = new AndroidEmulators(adb as unknown as Adb);
      const stop = new AbortController();
      const starting = stoppable(stop.signal, () => emulators.boot('Pixel_34'));
      // a shell started and a process ended, each up to seconds on a loaded Mac: a second was once too short
      const pid = await vi.waitFor(
        () => {
          const read = Number(readFileSync(began, 'utf8'));
          expect(read).toBeGreaterThan(0);
          return read;
        },
        { timeout: 10_000 },
      );
      stop.abort();
      await expect(starting).rejects.toMatchObject({ code: 'CANCELLED' });
      // a cancel alone leaves it starting, as an agent's always has: the shutdown after is what ends it
      expect(processAlive(pid)).toBe(true);
      await emulators.shutdown('Pixel_34');
      await vi.waitFor(() => expect(processAlive(pid)).toBe(false), { timeout: 10_000 });
      // and one not starting here is still no serial, to which nothing is done
      await emulators.shutdown('Pixel_34');
      vi.unstubAllEnvs();
    },
  );
});
