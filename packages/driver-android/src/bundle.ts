import { existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { downloadPinned, hostOs, reportProgress, run } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { toolsDir } from './tools.js';

/**
 * Google's bundletool, which turns an Android App Bundle into the APKs a device takes: pinned by version and the sha256
 * its GitHub release publishes, under Apache 2.0. A download whose hash differs is never kept.
 */
export const BUNDLETOOL = {
  version: '1.18.3',
  url: 'https://github.com/google/bundletool/releases/download/1.18.3/bundletool-all-1.18.3.jar',
  sha256: 'a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29',
  size: '33 MB',
} as const;

/** What a person is asked before it comes. */
export const BUNDLETOOL_FETCH = `bundletool ${BUNDLETOOL.version} (${BUNDLETOOL.size}) from Google's GitHub release, checked by its sha256`;

const DOWNLOAD_MS = 300_000;
/** A bundle of many modules takes bundletool a while, on a loaded Mac longer. */
const BUNDLETOOL_MS = 300_000;

const jar = () => join(toolsDir(), `bundletool-all-${BUNDLETOOL.version}.jar`);

/** bundletool on this Mac: APPDYNO_BUNDLETOOL, else the pinned one, once fetched. */
export const foundBundletool = () =>
  process.env.APPDYNO_BUNDLETOOL ?? (existsSync(jar()) ? jar() : undefined);

/** Downloads, verifies and keeps the pinned bundletool, whole by a rename; its path. */
export async function installBundletool(log: (s: string) => void = () => undefined) {
  const found = foundBundletool();
  if (found) return found;
  log(`downloading ${BUNDLETOOL.url}`);
  const data = await downloadPinned(BUNDLETOOL.url, BUNDLETOOL.sha256, DOWNLOAD_MS);
  await mkdir(toolsDir(), { recursive: true });
  const part = `${jar()}.${process.pid}`;
  await writeFile(part, data);
  await rename(part, jar());
  log(`installed ${jar()}`);
  return jar();
}

const NO_JAVA = new DeviceError(
  'UNSUPPORTED',
  'bundletool runs on Java, and this Mac has none',
  'install Android Studio, which brings one, or a JDK 11 or later, or set JAVA_HOME',
);

/**
 * A Java that runs: JAVA_HOME's, then the JDK macOS finds, then Android Studio's own. On a Mac the `java` on the PATH
 * is a stub with no runtime behind it unless one of those is there, so it is the last word only elsewhere.
 */
async function java() {
  const home = process.env.JAVA_HOME;
  const mac = hostOs() === 'darwin';
  const found = mac
    ? await run('/usr/libexec/java_home', []).then(
        (r) => join(r.stdout.trim(), 'bin/java'),
        () => undefined,
      )
    : undefined;
  for (const java of [
    home && join(home, 'bin/java'),
    found,
    mac && '/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/java',
  ])
    if (java && existsSync(java)) return java;
  if (mac) throw NO_JAVA;
  return 'java';
}

/** One bundletool command, its failure in bundletool's own last words. */
async function bundletool(tool: string, args: string[]) {
  const javaBin = await java();
  try {
    await run(javaBin, ['-jar', tool, ...args], { timeout: BUNDLETOOL_MS });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') throw NO_JAVA;
    const said = ((e as { stderr?: string }).stderr ?? '').trim().split('\n').at(-1);
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `bundletool ${args[0] ?? ''} failed: ${said || (e as Error).message}`,
    );
  }
}

/**
 * The APKs of an `.aab` or an `.apks` that this device takes, as bundletool picks them by the device's own spec, read
 * by this server's adb from this serial alone: in `dir`, with what to say of them. An `.aab` is signed with this Mac's
 * debug key, as a debug build is. With no bundletool here, `fetching` is asked first, and it is downloaded.
 */
export async function apksFor(
  bundle: string,
  {
    adb,
    serial,
    dir,
    fetching,
  }: { adb: string; serial: string; dir: string; fetching?: (what: string) => Promise<void> },
) {
  let tool = foundBundletool();
  if (!tool) {
    if (fetching) await fetching(BUNDLETOOL_FETCH);
    tool = await installBundletool(reportProgress);
  }
  reportProgress('reading which APKs this device takes');
  const spec = join(dir, 'device.json');
  await bundletool(tool, [
    'get-device-spec',
    `--adb=${adb}`,
    `--device-id=${serial}`,
    `--output=${spec}`,
  ]);
  const said: string[] = [];
  let apks = bundle;
  if (bundle.endsWith('.aab')) {
    const key = join(homedir(), '.android/debug.keystore');
    if (!existsSync(key))
      throw new DeviceError(
        'UNSUPPORTED',
        `an .aab installs signed, and this Mac has no debug key to sign it with (${key})`,
        'a debug build of any app by Gradle or Android Studio makes one; or sign its APKs with your own key (bundletool build-apks --ks …) and install the .apks',
      );
    reportProgress(`making the APKs of ${basename(bundle)} for this device`);
    apks = join(dir, 'device.apks');
    await bundletool(tool, [
      'build-apks',
      `--bundle=${bundle}`,
      `--output=${apks}`,
      `--device-spec=${spec}`,
      `--ks=${key}`,
      '--ks-pass=pass:android',
      '--ks-key-alias=androiddebugkey',
      '--key-pass=pass:android',
    ]);
    said.push(`signed with this Mac's debug key (${key}), as a debug build is`);
  }
  const out = join(dir, 'apks');
  await bundletool(tool, [
    'extract-apks',
    `--apks=${apks}`,
    `--device-spec=${spec}`,
    `--output-dir=${out}`,
  ]);
  const files = (await readdir(out)).filter((f) => f.endsWith('.apk')).sort();
  if (files.length === 0)
    throw new DeviceError('UNSUPPORTED', `${bundle} holds no APK that ${serial} takes`);
  said.unshift(`bundletool ${BUNDLETOOL.version} picked ${files.join(', ')} for this device`);
  return { files: files.map((f) => join(out, f)), said };
}

/** A folder of what a bundle came to, gone once `work` ends. */
export async function inFolder<T>(dir: string, work: () => Promise<T>) {
  try {
    return await work();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
