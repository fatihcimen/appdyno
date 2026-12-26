import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { run } from '@appdyno/core';

/**
 * The developer folder for Xcode's tools without DEVELOPER_DIR: the selected one when it is a full
 * Xcode (it may be the command line tools, which have no simulator tool), else the newest installed.
 */
export function chooseDeveloperDir(
  selected: string | undefined,
  installed: { dir: string; version: string }[],
): string | undefined {
  if (selected && /\.app\/Contents\/Developer\/?$/.test(selected)) return selected;
  return installed
    .toSorted((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true }))
    .at(-1)?.dir;
}

function selectedDeveloperDir(): string | undefined {
  try {
    return execFileSync('xcode-select', ['-p'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return undefined;
  }
}

/** The version of the Xcode whose developer folder this is, from its version.plist: '' where it has none. */
function versionOf(dir: string) {
  const plist = join(dir, '../version.plist');
  const version = existsSync(plist)
    ? /CFBundleShortVersionString<\/key>\s*<string>([^<]*)/.exec(readFileSync(plist, 'utf8'))
    : null;
  return version?.[1] ?? '';
}

/** Xcode*.app in /Applications that are Xcodes (Xcodes.app, a version manager, has no developer folder). */
export function installedXcodes(): { dir: string; version: string }[] {
  const apps = '/Applications';
  if (!existsSync(apps)) return [];
  return readdirSync(apps)
    .filter((f) => /^Xcode.*\.app$/.test(f) && existsSync(join(apps, f, 'Contents/Developer')))
    .map((f) => {
      const dir = join(apps, f, 'Contents/Developer');
      return { dir, version: versionOf(dir) };
    });
}

/** The Xcode this driver works through, by its developer folder and version: none where there is no Xcode. */
export function xcodeInUse(): { dir: string; version: string } | undefined {
  const dir = xcodeEnv().DEVELOPER_DIR;
  return dir ? { dir, version: versionOf(dir) } : undefined;
}

const major = (version: string) => parseInt(version, 10);

/** The newest installed Xcode that knows this iOS: none where each is older. */
const fitting = (runtime: string, installed: { dir: string; version: string }[]) =>
  installed
    .filter((x) => major(x.version) >= major(runtime))
    .toSorted((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true }))
    .at(-1);

/**
 * The Xcode whose debugger reads a simulator's app: the one in use, unless it is older than the simulator's iOS and one
 * as new is installed. Xcode 26.5's had not attached on iOS 27.2 after 90 s, reading the symbols of a system it does not
 * know, where 27.2's took 20 on the same busy Mac. `late`: what to say where that comes to nothing, with none as new.
 */
export function xcodeToDebug(
  inUse: { dir: string; version: string },
  runtime: string,
  installed: { dir: string; version: string }[],
): { dir: string; late?: string } {
  if (!(major(inUse.version) < major(runtime))) return { dir: inUse.dir };
  const fit = fitting(runtime, installed);
  if (fit) return { dir: fit.dir };
  return {
    dir: inUse.dir,
    late: `Xcode ${inUse.version}'s debugger is older than this simulator's iOS ${runtime}, and slow there: install Xcode ${String(major(runtime))} or newer, which need not be the one in use`,
  };
}

/**
 * What to say where Xcode's tools hung on a simulator whose iOS is newer than that Xcode, as Xcode 26.5's trace tool
 * never begins a recording on iOS 27.2 where 27.2's records in seconds: the Xcode in use, the runtime, and the
 * installed Xcode to name in DEVELOPER_DIR. Nothing where the Xcode is as new as the runtime.
 */
export function olderXcodeHint(
  xcode: { dir: string; version: string },
  runtime: string,
  installed: { dir: string; version: string }[],
): string | undefined {
  if (!(major(xcode.version) < major(runtime))) return undefined;
  const fit = fitting(runtime, installed);
  const then = fit
    ? `set DEVELOPER_DIR=${fit.dir} (Xcode ${fit.version}) where appdyno runs, or select it with xcode-select, then`
    : `install Xcode ${String(major(runtime))} or newer, then`;
  return `appdyno works through Xcode ${xcode.version} (${xcode.dir}), older than this simulator's iOS ${runtime}, and its trace tool hangs there: ${then} measure again`;
}

let developerDir: { dir: string | undefined } | undefined;

/** The environment for Xcode's tools; without any Xcode it is unchanged, and doctor says so. */
export function xcodeEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  if (env.DEVELOPER_DIR) return env;
  developerDir ??= { dir: chooseDeveloperDir(selectedDeveloperDir(), installedXcodes()) };
  return developerDir.dir ? { ...env, DEVELOPER_DIR: developerDir.dir } : env;
}

/** The Xcode this driver works through, as `27.2 (27B52)`: nothing where it does not say. */
export async function xcodeTools(): Promise<Record<string, string>> {
  const { stdout } = await run('xcodebuild', ['-version'], { timeout: 10_000, env: xcodeEnv() });
  const [, version, build] = /^Xcode (\S+)\s+Build version (\S+)/m.exec(stdout) ?? [];
  return version && build ? { Xcode: `${version} (${build})` } : {};
}

const toolPaths = new Map<string, string | undefined>();

/**
 * A command of Xcode's developer folder as a file and its arguments: its own path there, looked for once, as xcrun's
 * lookup costs 4-5 ms a call; xcrun where `env` names no such folder, or one without it, as before.
 */
export function xcodeTool(
  tool: string,
  args: string[],
  env: NodeJS.ProcessEnv,
): [string, string[]] {
  const dir = env.DEVELOPER_DIR;
  const key = dir && `${dir}/usr/bin/${tool}`;
  if (key && !toolPaths.has(key)) toolPaths.set(key, existsSync(key) ? key : undefined);
  const path = key && toolPaths.get(key);
  return path ? [path, args] : ['xcrun', [tool, ...args]];
}
