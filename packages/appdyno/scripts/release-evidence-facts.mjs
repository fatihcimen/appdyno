// What a device and this Mac are, as their own tools say: what a run of the evidence names them by.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { releaseKindOf } from '../../../scripts/device-suites.mjs';

/** @typedef {import('./release-evidence-rules.mjs').Facts} Facts */

export const repo = join(import.meta.dirname, '../../..');

/**
 * What a device's or this Mac's own tool says, or nothing where it failed or is not here: a fact not read is `unknown`.
 * @param {string} command
 * @param {...string} args
 */
function probed(command, ...args) {
  const r = spawnSync(command, args, { cwd: repo, encoding: 'utf8', timeout: 60_000 });
  return r.status === 0 ? r.stdout.trim() : '';
}

/** @param {string} text @returns {unknown} */
const parsed = (text) => JSON.parse(text || '{}');

/** @param {string} path @returns {unknown} */
export const read = (path) => (existsSync(path) ? parsed(readFileSync(path, 'utf8')) : undefined);

/**
 * A simulator, a runtime and a device type as `simctl list -j` says them, and an iPhone as `devicectl` does.
 * @typedef {{ devices?: Partial<Record<string, { udid: string; deviceTypeIdentifier: string }[]>> }} SimDevices
 * @typedef {{ runtimes?: { identifier: string; name: string; buildversion?: string }[] }} SimRuntimes
 * @typedef {{ devicetypes?: { identifier: string; name: string }[] }} SimTypes
 * @typedef {{ result?: { hardwareProperties?: { marketingName?: string }; deviceProperties?: { osVersionNumber?: string; osBuildUpdate?: string } } }} PhoneInfo
 */

/**
 * The device's model and OS, by what the platform's own tools say of it: a simulator by its type, not the name a person
 * gave it, and no serial. `said` is how a tool is asked, which a test answers in the tools' place.
 * @param {string} serial
 * @param {(command: string, ...args: string[]) => string} [said]
 * @returns {Facts}
 */
export function factsOf(serial, said = probed) {
  const kind = releaseKindOf(serial);
  const xcode = /Xcode (\S+)\s+Build version (\S+)/.exec(said('xcodebuild', '-version'));
  const host = {
    macOS: said('sw_vers', '-productVersion') || 'unknown',
    xcode: xcode ? `${String(xcode[1])} (${String(xcode[2])})` : 'none',
    node: process.version,
  };
  const simctl = (/** @type {string} */ what) =>
    parsed(said('xcrun', 'simctl', 'list', what, '-j'));
  if (kind === 'simulator') {
    const { devices = {} } = /** @type {SimDevices} */ (simctl('devices'));
    const [runtime, d] =
      Object.entries(devices)
        .flatMap(([r, list = []]) =>
          list.filter((x) => x.udid === serial).map((x) => /** @type {const} */ ([r, x])),
        )
        .at(0) ?? [];
    const { runtimes = [] } = /** @type {SimRuntimes} */ (simctl('runtimes'));
    const { devicetypes = [] } = /** @type {SimTypes} */ (simctl('devicetypes'));
    const rt = runtimes.find((r) => r.identifier === runtime);
    const type = devicetypes.find((t) => t.identifier === d?.deviceTypeIdentifier);
    const os = rt ? `${rt.name} (${String(rt.buildversion)})` : 'unknown';
    return { kind, device: `${type?.name ?? 'an iOS'} simulator`, os, host };
  }
  if (kind === 'android' || kind === 'android-phone') {
    const sdk = process.env.ANDROID_HOME ?? join(homedir(), 'Library/Android/sdk');
    const prop = (/** @type {string} */ p) =>
      said(join(sdk, 'platform-tools/adb'), '-s', serial, 'shell', 'getprop', p);
    // a device adb no longer reaches is named by what it is, and its OS is not made up
    const model = prop('ro.product.model') || 'Android';
    const release = prop('ro.build.version.release');
    const os = release ? `Android ${release} (API ${prop('ro.build.version.sdk')})` : 'unknown';
    return { kind, device: serial.startsWith('emulator-') ? `${model} emulator` : model, os, host };
  }
  const file = join(repo, '.ci', `device-${String(process.pid)}.json`);
  said(
    'xcrun',
    'devicectl',
    'device',
    'info',
    'details',
    '--device',
    serial,
    '--json-output',
    file,
  );
  const { result: r } = /** @type {PhoneInfo} */ (read(file) ?? {});
  rmSync(file, { force: true });
  const p = r?.deviceProperties;
  const os = p ? `iOS ${String(p.osVersionNumber)} (${String(p.osBuildUpdate)})` : 'unknown';
  return { kind, device: r?.hardwareProperties?.marketingName ?? 'an iPhone', os, host };
}
