import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Adb } from '../src/adb.js';
import { AndroidApps } from '../src/apps.js';
import { BUNDLETOOL } from '../src/bundle.js';

const APK = join(import.meta.dirname, 'fixtures/install/plain.apk');

/** A Java that is bundletool's stand-in: it writes down each command and leaves what bundletool would. */
const JAVA = `#!/bin/sh
echo "$@" >> "$BUNDLE_LOG"
for a in "$@"; do
  case "$a" in
    --output=*) out="\${a#--output=}" ;;
    --output-dir=*) dir="\${a#--output-dir=}" ;;
  esac
done
case "$3" in
  get-device-spec) echo '{}' > "$out" ;;
  build-apks) echo apks > "$out" ;;
  extract-apks) mkdir -p "$dir" && cp "$BUNDLE_APK" "$dir/base-xxhdpi.apk" && cp "$BUNDLE_APK" "$dir/base-master.apk" && echo toc > "$dir/toc.pb" ;;
esac
`;

describe('an Android App Bundle, installed as the split set the device takes', () => {
  let root = '';
  let log = '';
  const ran: string[][] = [];
  const adb = {
    bin: '/sdk/platform-tools/adb',
    exec: () => Promise.resolve(''),
    run: (args: string[]) => {
      ran.push(args);
      return Promise.resolve('Success');
    },
  } as unknown as Adb;
  const apps = () =>
    new AndroidApps(adb, 'emulator-5554', {} as never, { prompts: false, warnings: false });
  const said = () =>
    readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map((l) => l.split(' ').slice(2));

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'appdyno-bundle-test-'));
    log = join(root, 'log');
    writeFileSync(log, '');
    mkdirSync(join(root, 'java/bin'), { recursive: true });
    writeFileSync(join(root, 'java/bin/java'), JAVA);
    chmodSync(join(root, 'java/bin/java'), 0o755);
    mkdirSync(join(root, 'home/.android'), { recursive: true });
    writeFileSync(join(root, 'app.aab'), 'bundle');
    writeFileSync(join(root, 'app.apks'), 'set');
    vi.stubEnv('JAVA_HOME', join(root, 'java'));
    vi.stubEnv('HOME', join(root, 'home'));
    vi.stubEnv('BUNDLE_LOG', log);
    vi.stubEnv('BUNDLE_APK', APK);
    vi.stubEnv('APPDYNO_BUNDLETOOL', join(root, 'bundletool.jar'));
    vi.stubEnv('APPDYNO_TOOLS_DIR', join(root, 'tools'));
    ran.length = 0;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("signs an .aab with this Mac's debug key, for this device alone, and installs what it picked together", async () => {
    writeFileSync(join(root, 'home/.android/debug.keystore'), 'key');
    const asked: string[] = [];
    const answer = await apps().install(join(root, 'app.aab'), (id) => void asked.push(id));
    const [spec, build, extract] = said();
    // this server's adb and this serial: bundletool never picks a device of its own
    expect(spec).toEqual([
      'get-device-spec',
      '--adb=/sdk/platform-tools/adb',
      '--device-id=emulator-5554',
      expect.stringMatching(/--output=.*device\.json$/),
    ]);
    expect(build).toEqual(
      expect.arrayContaining([
        `--bundle=${join(root, 'app.aab')}`,
        `--ks=${join(root, 'home/.android/debug.keystore')}`,
        '--ks-key-alias=androiddebugkey',
        expect.stringMatching(/--device-spec=.*device\.json$/),
      ]),
    );
    expect(extract?.[0]).toBe('extract-apks');
    expect(asked).toEqual(['dev.appdyno.fixture']);
    expect(ran).toHaveLength(1);
    expect(ran[0]?.slice(0, 4)).toEqual(['-s', 'emulator-5554', 'install-multiple', '-r']);
    expect(ran[0]?.slice(4).map((f) => f.split('/').at(-1))).toEqual([
      'base-master.apk',
      'base-xxhdpi.apk',
    ]);
    expect(answer).toEqual([
      `bundletool ${BUNDLETOOL.version} picked base-master.apk, base-xxhdpi.apk for this device`,
      `signed with this Mac's debug key (${join(root, 'home/.android/debug.keystore')}), as a debug build is`,
    ]);
  });

  it('takes an .apks as it was signed, and refuses an .aab with no debug key before it builds anything', async () => {
    expect(await apps().install(join(root, 'app.apks'))).toEqual([
      `bundletool ${BUNDLETOOL.version} picked base-master.apk, base-xxhdpi.apk for this device`,
    ]);
    expect(said().map((c) => c[0])).toEqual(['get-device-spec', 'extract-apks']);
    const e = await apps()
      .install(join(root, 'app.aab'))
      .catch((x: unknown) => x);
    expect(e).toMatchObject({
      code: 'UNSUPPORTED',
      message: expect.stringContaining('this Mac has no debug key') as unknown,
    });
    expect(said().map((c) => c[0])).toEqual(['get-device-spec', 'extract-apks', 'get-device-spec']);
    expect(ran).toHaveLength(1);
  });

  it('asks before it downloads bundletool, and with no yes downloads nothing and installs nothing', async () => {
    vi.stubEnv('APPDYNO_BUNDLETOOL', undefined);
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const asked: string[] = [];
    const e = await apps()
      .install(join(root, 'app.aab'), undefined, (what) => {
        asked.push(what);
        return Promise.reject(new Error('no yes'));
      })
      .catch((x: unknown) => x);
    expect(e).toMatchObject({ message: 'no yes' });
    expect(asked).toEqual([
      `bundletool ${BUNDLETOOL.version} (${BUNDLETOOL.size}) from Google's GitHub release, checked by its sha256`,
    ]);
    expect(fetch).not.toHaveBeenCalled();
    expect([said(), ran]).toEqual([[[]], []]);
  });

  it("refuses an iOS app by what it is, and a bundle bundletool cannot read in bundletool's words", async () => {
    await expect(apps().install('/builds/App.ipa')).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: '/builds/App.ipa is an iOS app (.ipa), and this is Android',
    });
    writeFileSync(
      join(root, 'java/bin/java'),
      '#!/bin/sh\necho "[BT:1.18.3] Error: File is not a valid zip" >&2\nexit 1\n',
    );
    await expect(apps().install(join(root, 'app.apks'))).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
      message: 'bundletool get-device-spec failed: [BT:1.18.3] Error: File is not a valid zip',
    });
    expect(ran).toEqual([]);
  });
});
