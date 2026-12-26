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
import { asHost } from '@appdyno/testing/fake-host.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Adb } from '../src/adb.js';
import { AndroidEmulators } from '../src/emulators.js';
import { forgetLists, imagesOf } from '../src/image-list.js';

asHost('darwin-arm64');

const LIST = 'https://dl.google.com/android/repository/sys-img';

/** One image as Google's list writes it; `archives`: each zip by its file, size, sha1 and host. */
function listed(
  id: string,
  archives: { file: string; size: number; sha1: string; os?: string }[],
  { revision = 7, channel = 'channel-0', license = 'android-sdk-arm-dbt-license' } = {},
) {
  const [, api = '', tag = ''] = id.split(';');
  return `<remotePackage path="${id}">
    <type-details><api-level>${/\d+/.exec(api)?.[0] ?? ''}</api-level><tag><id>${tag}</id><display>${tag === 'default' ? 'Default Android System Image' : 'Google APIs'}</display></tag><vendor><id>google</id><display>Google Inc.</display></vendor></type-details>
    <revision><major>${String(revision)}</major></revision>
    <display-name>an image</display-name>
    <uses-license ref="${license}"/>
    <channelRef ref="${channel}"/>
    <archives>${archives
      .map(
        (a) =>
          `<archive>${a.os ? `<host-os>${a.os}</host-os>` : ''}<complete><size>${String(a.size)}</size><checksum type="sha1">${a.sha1}</checksum><url>${a.file}</url></complete></archive>`,
      )
      .join('')}</archives>
  </remotePackage>`;
}

const list = (...packages: string[]) =>
  `<sdk><channel id="channel-0">stable</channel><channel id="channel-1">beta</channel>${packages.join('\n')}</sdk>`;

const SHA = 'a'.repeat(40);

describe("Google's list of system images", () => {
  it('keeps what this Mac runs and a person would choose, one revision each, the zip for this host', () => {
    const xml = list(
      listed('system-images;android-35;google_apis;arm64-v8a', [
        { file: 'arm64-v8a-35_r08.zip', size: 1_700_000_000, sha1: SHA },
      ]),
      listed(
        'system-images;android-35;google_apis;arm64-v8a',
        [{ file: 'arm64-v8a-35_r09.zip', size: 1_780_000_000, sha1: 'b'.repeat(40) }],
        { revision: 9 },
      ),
      listed('system-images;android-31;google_apis;arm64-v8a', [
        {
          file: 'arm64-v8a-31_r09-darwin.zip',
          size: 1_470_000_000,
          sha1: 'c'.repeat(40),
          os: 'macosx',
        },
        {
          file: 'arm64-v8a-31_r09-linux.zip',
          size: 1_460_000_000,
          sha1: 'd'.repeat(40),
          os: 'linux',
        },
      ]),
      // another processor, an Android older than 9, an extension, a canary, a beta channel, a preview's licence
      listed('system-images;android-35;google_apis;x86_64', [
        { file: 'x.zip', size: 1, sha1: SHA },
      ]),
      listed('system-images;android-24;google_apis;arm64-v8a', [
        { file: 'o.zip', size: 1, sha1: SHA },
      ]),
      listed('system-images;android-36-ext19;google_apis;arm64-v8a', [
        { file: 'e.zip', size: 1, sha1: SHA },
      ]),
      listed('system-images;android-CANARY;google_apis_ps16k;arm64-v8a', [
        { file: 'c.zip', size: 1, sha1: SHA },
      ]),
      listed(
        'system-images;android-37.0;google_apis;arm64-v8a',
        [{ file: 'b.zip', size: 1, sha1: SHA }],
        {
          channel: 'channel-1',
        },
      ),
      listed(
        'system-images;android-37.1;google_apis;arm64-v8a',
        [{ file: 'p.zip', size: 1, sha1: SHA }],
        {
          license: 'android-sdk-preview-license',
        },
      ),
    );
    expect(imagesOf(xml, 'google_apis')).toEqual([
      {
        id: 'system-images;android-35;google_apis;arm64-v8a',
        what: 'the system image of Android API 35 with Google APIs, revision 9',
        url: `${LIST}/google_apis/arm64-v8a-35_r09.zip`,
        bytes: 1_780_000_000,
        unpacked: 4_450_000_000,
        sha1: 'b'.repeat(40),
        folder: 'arm64-v8a',
        at: 'system-images/android-35/google_apis/arm64-v8a',
      },
      expect.objectContaining({
        id: 'system-images;android-31;google_apis;arm64-v8a',
        url: `${LIST}/google_apis/arm64-v8a-31_r09-darwin.zip`,
        sha1: 'c'.repeat(40),
      }),
    ]);
  });

  it('keeps no image whose name would unpack it outside the tools folder', () => {
    const zip = [{ file: 'z.zip', size: 1, sha1: SHA }];
    const xml = list(
      listed('..;android-35;..;arm64-v8a', zip),
      listed('system-images;android-35;../../../Library;arm64-v8a', zip),
      listed('/tmp;android-35;google_apis;arm64-v8a', zip),
      listed('system-images;android-35;google_apis;arm64-v8a;..;..;..;..;x', zip),
      listed('system-images;android-35;google_apis_playstore;arm64-v8a', zip),
    );
    expect(imagesOf(xml, 'google_apis').map((i) => i.at)).toEqual([
      'system-images/android-35/google_apis_playstore/arm64-v8a',
    ]);
  });
});

/** A zip holding `folder` with these files, as Google's hold one folder each. */
function zipOf(folder: string, files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'appdyno-zip-'));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(root, folder, name, '..'), { recursive: true });
    writeFileSync(join(root, folder, name), text);
  }
  execFileSync('zip', ['-q', '-r', 'part.zip', folder], { cwd: root });
  return readFileSync(join(root, 'part.zip'));
}

const PLAY = 'system-images;android-34;google_apis_playstore;arm64-v8a';
const adb = { devices: () => Promise.resolve([]) } as unknown as Adb;

describe('a system image chosen from the list', () => {
  let sdk = '';
  let tools = '';
  let avds = '';
  let asked: string[] = [];
  const zip = zipOf('arm64-v8a', { 'system.img': 'a play image' });

  /** Google's three lists, the Play one holding one image whose zip is `zip`, with this sha1; `down`: those not served. */
  const serve = (sha1 = createHash('sha1').update(zip).digest('hex'), down: string[] = []) =>
    vi.stubGlobal('fetch', (url: string) => {
      asked.push(url);
      const files: Record<string, string | Buffer> = {
        [`${LIST}/google_apis_playstore/sys-img2-3.xml`]: list(
          listed(PLAY, [{ file: 'arm64-v8a-34_r14.zip', size: zip.length, sha1 }], {
            revision: 14,
          }),
        ),
        [`${LIST}/google_apis/sys-img2-3.xml`]: list(),
        [`${LIST}/android/sys-img2-3.xml`]: list(),
        [`${LIST}/google_apis_playstore/arm64-v8a-34_r14.zip`]: zip,
      };
      const file = down.includes(url) ? undefined : files[url];
      return Promise.resolve(
        file === undefined
          ? new Response('', { status: 404 })
          : new Response(typeof file === 'string' ? file : new Uint8Array(file)),
      );
    });

  beforeEach(() => {
    const home = mkdtempSync(join(tmpdir(), 'appdyno-images-'));
    sdk = join(home, 'sdk');
    tools = join(home, 'tools');
    avds = join(home, 'avd');
    for (const name of [
      'emulator/emulator',
      'system-images/android-36/google_apis/arm64-v8a/system.img',
    ]) {
      mkdirSync(join(sdk, name, '..'), { recursive: true });
      writeFileSync(join(sdk, name), 'x'.repeat(10_000), { mode: 0o755 });
    }
    mkdirSync(avds);
    asked = [];
    forgetLists();
    vi.stubEnv('ANDROID_HOME', sdk);
    vi.stubEnv('ANDROID_AVD_HOME', avds);
    vi.stubEnv('APPDYNO_TOOLS_DIR', tools);
    vi.stubEnv('ADB', '/usr/bin/true');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('is offered with what it downloads, beside those here with the disk they take, and the disk free', async () => {
    serve();
    const made = await new AndroidEmulators(adb).catalog(true);
    expect(made?.systems.map((s) => [s.id, s.fetch?.bytes, s.bytes])).toEqual([
      [PLAY, zip.length, undefined],
      ['system-images;android-36;google_apis;arm64-v8a', undefined, expect.any(Number)],
    ]);
    expect(made?.systems[1]?.bytes).toBeGreaterThanOrEqual(10_000);
    expect(made?.systems[0]?.fetch?.parts).toEqual([
      'the system image of Android API 34 with Google APIs, revision 14',
    ]);
    expect(made?.free).toBeGreaterThan(0);
    expect(made?.unread).toBeUndefined();
    // what is here alone, asked with no list, reads nothing over the network
    asked = [];
    expect((await new AndroidEmulators(adb).catalog())?.systems).toHaveLength(1);
    expect(asked).toEqual([]);
  });

  it('says which list could not be read, and offers what the others hold', async () => {
    serve(undefined, [`${LIST}/android/sys-img2-3.xml`]);
    const made = await new AndroidEmulators(adb).catalog(true);
    expect(made?.unread).toContain("Google's list of system images: download failed (HTTP 404)");
    expect(made?.systems[0]?.id).toBe(PLAY);
  });

  it('is fetched by its sha1 into appdyno’s own SDK, telling how far along, then listed as here', async () => {
    serve();
    const heard: (number | undefined)[] = [];
    await inCall({ progress: (_, done) => heard.push(done) }, () =>
      new AndroidEmulators(adb).fetchSystem(PLAY),
    );
    expect(heard).toContain(1);
    const image = join(
      tools,
      'android-sdk/system-images/android-34/google_apis_playstore/arm64-v8a',
    );
    expect(readFileSync(join(image, 'system.img'), 'utf8')).toBe('a play image');
    expect(readdirSync(avds)).toEqual([]);
    const after = await new AndroidEmulators(adb).catalog(true);
    expect(after?.systems.find((s) => s.id === PLAY)).toMatchObject({ models: ['pixel_7'] });
    expect(after?.systems.find((s) => s.id === PLAY)?.fetch).toBeUndefined();
  });

  it('is refused whole where its sha1 differs, and nothing of it is kept', async () => {
    serve('0'.repeat(40));
    await expect(new AndroidEmulators(adb).fetchSystem(PLAY)).rejects.toMatchObject({
      code: 'POLICY_DENIED',
      message: expect.stringContaining('sha1 mismatch') as unknown,
    });
    expect(existsSync(join(tools, 'android-sdk/system-images'))).toBe(false);
  });

  it('makes a Pixel 7 with Google Play turned on, from a Play image', async () => {
    serve();
    await new AndroidEmulators(adb).create({
      name: 'play',
      model: 'pixel_7',
      system: PLAY,
      fetch: true,
    });
    expect(readFileSync(join(avds, 'play.avd/config.ini'), 'utf8')).toContain(
      'PlayStore.enabled=yes\n',
    );
  });

  it('is not found where Google lists none of that id', async () => {
    serve();
    await expect(
      new AndroidEmulators(adb).fetchSystem('system-images;android-99;google_apis;arm64-v8a'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
