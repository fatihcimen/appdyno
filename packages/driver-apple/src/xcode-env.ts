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

/** Xcode*.app in /Applications that are Xcodes (Xcodes.app, a version manager, has no developer folder). */
function installedXcodes(): { dir: string; version: string }[] {
  const apps = '/Applications';
  if (!existsSync(apps)) return [];
  return readdirSync(apps)
    .filter((f) => /^Xcode.*\.app$/.test(f) && existsSync(join(apps, f, 'Contents/Developer')))
    .map((f) => {
      const plist = join(apps, f, 'Contents/version.plist');
      const version = existsSync(plist)
        ? /CFBundleShortVersionString<\/key>\s*<string>([^<]*)/.exec(readFileSync(plist, 'utf8'))
        : null;
      return { dir: join(apps, f, 'Contents/Developer'), version: version?.[1] ?? '' };
    });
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
