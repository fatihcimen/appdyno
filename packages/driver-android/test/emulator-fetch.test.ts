import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inCall } from '@appdyno/core';
import { asHost, onHost } from '@appdyno/testing/fake-host.js';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Adb } from '../src/adb.js';
import { EMULATOR_FETCH } from '../src/emulator-fetch.js';
import { AndroidEmulators, avdNames } from '../src/emulators.js';
import { acceptTerms } from '../src/sdk-terms.js';

asHost('darwin-arm64');

const pins = (() => {
  const p = EMULATOR_FETCH['darwin-arm64'];
  assert(p, 'pinned for a Mac on Apple silicon');
  return p;
})();
const was = structuredClone(pins);
const IMAGE = pins.image.id;

/** A zip holding `folder` with these files, as Google's hold one folder each. */
function zipOf(folder: string, files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'appdyno-zip-'));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(root, folder, name, '..'), { recursive: true });
    writeFileSync(join(root, folder, name), text, { mode: 0o755 });
  }
  execFileSync('zip', ['-q', '-r', 'part.zip', folder], { cwd: root });
  return readFileSync(join(root, 'part.zip'));
}

/** Each part's zip, pinned for the test as the real ones are, and small enough for any disk. */
function pinParts(emulator = '#!/bin/sh\n') {
  const zips = {
    [pins.emulator.url]: zipOf('emulator', { emulator: emulator }),
    [pins.image.url]: zipOf('arm64-v8a', { 'system.img': 'an image' }),
  };
  for (const part of [pins.emulator, pins.image]) {
    const zip = zips[part.url] ?? Buffer.alloc(0);
    part.sha256 = createHash('sha256').update(zip).digest('hex');
    part.sha1 = createHash('sha1').update(zip).digest('hex');
    part.bytes = zip.length;
    part.unpacked = zip.length * 2;
  }
  return zips;
}

let tools = '';
let avds = '';
let asked: string[] = [];
const serve = (zips: Record<string, Buffer>) =>
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url);
    const zip = zips[url];
    return Promise.resolve(
      zip ? new Response(new Uint8Array(zip)) : new Response('', { status: 404 }),
    );
  });
const adb = { devices: () => Promise.resolve([]) } as unknown as Adb;
const make = (fetch?: true) =>
  new AndroidEmulators(adb).create({
    name: '',
    model: 'pixel_7',
    system: IMAGE,
    ...(fetch && { fetch }),
  });

describe('an emulator on a Mac with no SDK', () => {
  beforeEach(() => {
    const home = mkdtempSync(join(tmpdir(), 'appdyno-nosdk-'));
    tools = join(home, 'tools');
    avds = join(home, 'avd');
    mkdirSync(join(home, 'empty'));
    mkdirSync(avds);
    asked = [];
    vi.stubEnv('ANDROID_HOME', join(home, 'empty'));
    vi.stubEnv('ANDROID_AVD_HOME', avds);
    vi.stubEnv('APPDYNO_TOOLS_DIR', tools);
    // an adb that answers, so that only the emulator and its image are missing
    vi.stubEnv('ADB', '/usr/bin/true');
  });
  afterEach(() => {
    Object.assign(pins.emulator, was.emulator);
    Object.assign(pins.image, was.image);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('lists none to start, and offers a Pixel 7 of the pinned image, saying what it downloads and under which terms', async () => {
    expect(await avdNames()).toEqual([]);
    const made = await new AndroidEmulators(adb).catalog();
    expect(made?.models).toEqual([{ id: 'pixel_7', name: 'Pixel 7' }]);
    expect(made?.systems).toEqual([
      {
        id: IMAGE,
        name: 'API 36, google apis',
        models: ['pixel_7'],
        // an AVD of it is made lean, as New Emulator's Lighter says
        lean: true,
        fetch: {
          parts: [pins.emulator.what, pins.image.what],
          bytes: pins.emulator.bytes + pins.image.bytes,
          disk: pins.emulator.unpacked + pins.image.unpacked + pins.image.bytes,
          terms: expect.stringContaining('https://developer.android.com/studio/terms') as unknown,
        },
      },
    ]);
  });

  it("names no terms once Google's are accepted on this Mac, in its own SDK or here, and does where they changed", async () => {
    const terms = async () => (await new AndroidEmulators(adb).catalog())?.systems[0]?.fetch?.terms;
    const accept = (id: string, digest: string) => {
      const dir = join(String(process.env.ANDROID_HOME), 'licenses');
      mkdirSync(dir, { recursive: true });
      // as the SDK Manager writes one
      writeFileSync(join(dir, id), `\n${digest}`);
    };
    expect(await terms()).toContain('Google');
    accept('android-sdk-license', '24333f8a63b6825ea9c5514f83c2829b004d1fee');
    // Arm's clause is a licence of its own
    expect(await terms()).toContain('Google');
    accept('android-sdk-arm-dbt-license', '0'.repeat(40));
    expect(await terms()).toContain('Google');
    accept('android-sdk-arm-dbt-license', '859f317696f67ef3d7f30a50a5560e7834b43903');
    expect(await terms()).toBe('');
    vi.stubEnv('ANDROID_HOME', join(tools, 'none'));
    expect(await terms()).toContain('Google');
    expect(acceptTerms()).toBe(join(tools, 'android-sdk/licenses'));
    acceptTerms();
    expect(await terms()).toBe('');
    expect(readFileSync(join(tools, 'android-sdk/licenses/android-sdk-license'), 'utf8')).toBe(
      '\n24333f8a63b6825ea9c5514f83c2829b004d1fee',
    );
  });

  it('keeps the yes to a download, whose terms the next one then does not name', async () => {
    serve(pinParts());
    await make(true);
    vi.stubEnv('APPDYNO_TOOLS_DIR', tools);
    const listed = await new AndroidEmulators(adb).catalog();
    expect(listed?.systems.every((s) => !s.fetch?.terms)).toBe(true);
    expect(readdirSync(join(tools, 'android-sdk/licenses')).sort()).toEqual([
      'android-sdk-arm-dbt-license',
      'android-sdk-license',
    ]);
  });

  it('downloads nothing without the person saying yes to it', async () => {
    serve(pinParts());
    await expect(make()).rejects.toMatchObject({
      code: 'PERMISSION_REQUIRED',
      message: expect.stringContaining('nothing was downloaded') as unknown,
    });
    expect(asked).toEqual([]);
    expect(readdirSync(avds)).toEqual([]);
  });

  it('on a yes fetches each part once, telling how far along, writes the AVD, and a second fetches nothing', async () => {
    serve(pinParts());
    const heard: (number | undefined)[] = [];
    const id = await inCall({ progress: (_, done) => heard.push(done) }, () => make(true));
    expect(id).toBe('appdyno_pixel_7');
    expect(asked).toEqual([pins.emulator.url, pins.image.url]);
    expect(heard).toContain(1);
    const sdk = join(tools, 'android-sdk');
    expect(existsSync(join(sdk, 'emulator/emulator'))).toBe(true);
    const image = join(sdk, 'system-images/android-36/google_apis/arm64-v8a');
    expect(readFileSync(join(image, 'system.img'), 'utf8')).toBe('an image');
    // nothing is left of the downloads beside what they unpacked
    expect(readdirSync(sdk).sort()).toEqual([
      'emulator',
      'licenses',
      'platform-tools',
      'system-images',
    ]);
    const config = readFileSync(join(avds, 'appdyno_pixel_7.avd/config.ini'), 'utf8');
    expect(config).toContain(`image.sysdir.1=${image}/\n`);
    expect(config).toContain('abi.type=arm64-v8a\nhw.cpu.arch=arm64\n');
    expect(config).toContain('hw.device.name=pixel_7\n');
    expect(readFileSync(join(avds, 'appdyno_pixel_7.ini'), 'utf8')).toContain(
      `path=${join(avds, 'appdyno_pixel_7.avd')}\n`,
    );
    expect((await new AndroidEmulators(adb).catalog())?.systems[0]?.fetch).toBeUndefined();
    asked = [];
    expect(await make()).toBe('appdyno_pixel_7_2');
    expect(asked).toEqual([]);
  });

  it('deletes and refuses a download whose hash differs, keeps nothing of it, and names Android Studio', async () => {
    const zips = pinParts();
    pins.emulator.sha256 = '0'.repeat(64);
    serve(zips);
    await expect(make(true)).rejects.toMatchObject({
      code: 'POLICY_DENIED',
      message: expect.stringContaining(`sha256 mismatch for ${pins.emulator.url}`) as unknown,
      hint: expect.stringContaining('Android Studio') as unknown,
    });
    expect(readdirSync(join(tools, 'android-sdk'))).toEqual(['licenses']);
    expect(readdirSync(avds)).toEqual([]);
  });

  it('refuses where a pinned zip is no longer served, naming Android Studio', async () => {
    pinParts();
    serve({});
    await expect(make(true)).rejects.toMatchObject({
      code: 'OFFLINE',
      message: expect.stringContaining('HTTP 404') as unknown,
      hint: expect.stringContaining('Android Studio') as unknown,
    });
  });

  it('clears what a fetch stopped midway left, and none that a running process fetches into', async () => {
    serve(pinParts());
    const sdk = join(tools, 'android-sdk');
    const left = join(sdk, '.fetch-999999-abc/out/arm64-v8a');
    const running = join(sdk, `.fetch-${String(process.ppid)}-abc`);
    mkdirSync(left, { recursive: true });
    mkdirSync(running);
    await make(true);
    expect(readdirSync(sdk).sort()).toEqual([
      `.fetch-${String(process.ppid)}-abc`,
      'emulator',
      'licenses',
      'platform-tools',
      'system-images',
    ]);
  });

  it('makes nothing of what came once its call is cancelled', async () => {
    serve(pinParts());
    await make(true);
    const stop = new AbortController();
    stop.abort();
    await expect(inCall({ signal: stop.signal }, () => make())).rejects.toMatchObject({
      code: 'CANCELLED',
    });
    expect(readdirSync(avds)).toEqual(['appdyno_pixel_7.avd', 'appdyno_pixel_7.ini']);
  });

  it('downloads nothing to a disk without room for it unpacked', async () => {
    serve(pinParts());
    pins.image.unpacked = Number.MAX_SAFE_INTEGER;
    await expect(make(true)).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: expect.stringContaining('nothing was downloaded') as unknown,
    });
    expect(asked).toEqual([]);
  });

  it('fetches adb too where none answers', async () => {
    vi.stubEnv('ADB', join(tools, 'no-adb'));
    expect((await new AndroidEmulators(adb).catalog())?.systems[0]?.fetch?.parts).toEqual([
      pins.emulator.what,
      pins.image.what,
      "Google's platform-tools 37.0.3",
    ]);
  });

  it('starts the one it fetched with that SDK named, as that emulator finds its root by ANDROID_HOME', async () => {
    const said = join(tools, 'said');
    serve(pinParts(`#!/bin/sh\necho "$ANDROID_HOME" > ${said}\nsleep 3\n`));
    await make(true);
    let up = false;
    const running = {
      devices: () => Promise.resolve(up ? [{ serial: 'emulator-5600', state: 'device' }] : []),
      exec: () => Promise.resolve('1'),
    } as unknown as Adb;
    vi.stubEnv('APPDYNO_EMULATOR_ARGS', '-no-window');
    vi.stubEnv('APPDYNO_EMULATOR_FIRST_PORT', '5600');
    const booted = new AndroidEmulators(running).boot('appdyno_pixel_7');
    // a process of its own, which a Mac at work takes over a second to start
    await vi.waitFor(() => expect(existsSync(said)).toBe(true), { timeout: 10_000 });
    up = true;
    expect(await booted).toBe('emulator-5600');
    expect(readFileSync(said, 'utf8').trim()).toBe(join(tools, 'android-sdk'));
  });
});

describe('an emulator of an SDK already here', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('is a Pixel 7 of its newest image, written with no Java where avdmanager cannot run, and nothing is fetched', async () => {
    const sdk = mkdtempSync(join(tmpdir(), 'appdyno-sdk-'));
    const avds = mkdtempSync(join(tmpdir(), 'appdyno-avd-'));
    const files = {
      'emulator/emulator': '#!/bin/sh\n',
      // as on a Mac whose Android Studio keeps its Java to itself
      'cmdline-tools/latest/bin/avdmanager':
        '#!/bin/sh\necho "Unable to locate a Java Runtime" >&2\nexit 1\n',
      'system-images/android-37.0/google_apis/arm64-v8a/system.img': '',
      'system-images/android-36/google_apis/arm64-v8a/system.img': '',
      'system-images/android-9/default/arm64-v8a/system.img': '',
    };
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(join(sdk, name, '..'), { recursive: true });
      writeFileSync(join(sdk, name), text, { mode: 0o755 });
    }
    vi.stubEnv('ANDROID_HOME', sdk);
    vi.stubEnv('ANDROID_AVD_HOME', avds);
    vi.stubEnv('APPDYNO_TOOLS_DIR', mkdtempSync(join(tmpdir(), 'appdyno-tools-')));
    vi.stubEnv('ADB', '/usr/bin/true');
    vi.stubGlobal('fetch', () => Promise.reject(new Error('nothing is fetched')));
    const emulators = new AndroidEmulators(adb);
    const made = await emulators.catalog();
    expect(made?.systems.map((s) => [s.id.split(';')[1], s.fetch])).toEqual([
      ['android-9', undefined],
      ['android-36', undefined],
      ['android-37.0', undefined],
    ]);
    const system = 'system-images;android-37.0;google_apis;arm64-v8a';
    expect(await emulators.create({ name: '', model: 'pixel_7', system })).toBe('appdyno_pixel_7');
    expect(readFileSync(join(avds, 'appdyno_pixel_7.avd/config.ini'), 'utf8')).toContain(
      `image.sysdir.1=${join(sdk, 'system-images/android-37.0/google_apis/arm64-v8a')}/\n`,
    );
  });
});

describe('an emulator on a host appdyno fetches none for', () => {
  it('is said missing, with Android Studio, as before', async () => {
    vi.stubEnv('ANDROID_HOME', mkdtempSync(join(tmpdir(), 'appdyno-nosdk-')));
    vi.stubEnv('APPDYNO_TOOLS_DIR', mkdtempSync(join(tmpdir(), 'appdyno-tools-')));
    await onHost('linux-x64', async () => {
      await expect(avdNames()).rejects.toMatchObject({ code: 'UNSUPPORTED' });
      expect(await new AndroidEmulators(adb).catalog()).toBeUndefined();
    });
    vi.unstubAllEnvs();
  });
});
