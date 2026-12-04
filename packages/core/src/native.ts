import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Check } from './device.js';
import { userDir } from './host.js';
import { NEEDS, NeedError } from './mirror/need.js';
import { run } from './run.js';

/** How long a first compile may take on a loaded Mac: 25 s was measured at load 270. */
const COMPILE_MS = 300_000;

/** Each native part: where it is in the repository, and under `agents` in the published package. The one list of both. */
export const NATIVE_PARTS = {
  viewer: { repo: 'mac/Viewer', packaged: 'mirror-src' },
  mac: { repo: 'mac/TextScan', packaged: 'mac-src' },
  ios: { repo: 'ios', packaged: 'ios-src' },
  agent: { repo: 'android/agent/build/outputs/apk/debug', packaged: 'android' },
  netprobe: { repo: 'android/netprobe/build/outputs/apk/release', packaged: 'android' },
} as const;
type NativePart = keyof typeof NATIVE_PARTS;

const here = dirname(fileURLToPath(import.meta.url));

/**
 * The repository the code in `folder` is a package of, if it is: `packages/<one>/<src or dist>` of a root that has the
 * runner's project and this repository's own name. An installed package sits at the same depth, under `node_modules`,
 * in a project that may have an `ios` of its own, by that name too: what is there is the project's, and none of it is
 * compiled, run or put on a device.
 */
export function checkoutOf(folder: string): string | undefined {
  const top = join(folder, '../../..');
  if (basename(join(folder, '../..')) !== 'packages') return undefined;
  if (!existsSync(join(top, NATIVE_PARTS.ios.repo, 'Appdyno.xcodeproj'))) return undefined;
  try {
    const { name } = JSON.parse(readFileSync(join(top, 'package.json'), 'utf8')) as {
      name?: unknown;
    };
    return name === 'appdyno-workspace' ? top : undefined;
  } catch {
    return undefined;
  }
}

let root: { at: string | undefined } | undefined;

/** A part in the repository, when this runs from a checkout. */
export function inCheckout(part: NativePart, file = ''): string | undefined {
  root ??= { at: checkoutOf(here) };
  return root.at === undefined ? undefined : join(root.at, NATIVE_PARTS[part].repo, file);
}

/** A part in the published package, or in a checkout where a driver's build left its own. */
export const inPackage = (part: NativePart, file = ''): string | undefined =>
  ['..', '../../driver-android', '../../driver-apple']
    .map((pkg) => join(here, pkg, 'agents', NATIVE_PARTS[part].packaged, file))
    .find((p) => existsSync(p));

/** A file of a native part: a checkout's, which is the newest, or else the package's. */
export function nativeFile(part: NativePart, file: string): string {
  const repo = inCheckout(part, file);
  const found = repo && existsSync(repo) ? repo : inPackage(part, file);
  if (!found) throw new Error(`${file} is missing from this install`);
  return found;
}

export type NativeBuild = {
  name: string;
  /** Compiled, in this order. */
  sources: string[];
  /** Not compiled, but a change to one means a new build. */
  headers?: string[];
  /** `xcrun`'s words before the output and the sources. */
  flags: string[];
  env?: NodeJS.ProcessEnv;
};

/**
 * A native program compiled once per source and flags, on first use, by the Mac's own compiler. A name
 * that exists is whole: it appears by a rename. What the app ships is built already, so a Mac with no compiler
 * never needs one.
 */
export async function nativeBinary(build: NativeBuild): Promise<string> {
  const helpers = process.env.APPDYNO_HELPERS;
  if (helpers && existsSync(join(helpers, build.name))) return join(helpers, build.name);
  const hash = createHash('sha256');
  for (const file of [...build.sources, ...(build.headers ?? [])])
    hash.update(await readFile(file));
  const id = hash.update(build.flags.join(' ')).digest('hex').slice(0, 16);
  // whatever the state directory: a build is the same build for every one of them
  const root = process.env.APPDYNO_NATIVE_DIR ?? join(userDir('cache'), 'appdyno/native');
  const dir = join(root, id);
  const binary = join(dir, build.name);
  if (existsSync(binary)) return binary;
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const tmp = `${binary}.${randomBytes(4).toString('hex')}`;
  const opts = { ...(build.env && { env: build.env }), timeout: COMPILE_MS };
  await (
    build.sources.length > 1
      ? compiledApart(build, tmp, opts)
      : run('xcrun', [...build.flags, '-o', tmp, ...build.sources], opts)
  ).catch((e: unknown) => {
    if (e instanceof Error && /ENOENT|invalid active developer path|xcrun: error/.test(e.message))
      throw new NeedError('no-compiler');
    throw e;
  });
  await chmod(tmp, 0o700);
  await rename(tmp, binary);
  return binary;
}

/**
 * Each source compiled on a core of its own, then all linked: in one clang, the viewer's 120 files took 80 s of a single
 * core the first time a person opened its window.
 */
async function compiledApart(
  build: NativeBuild,
  out: string,
  opts: { env?: NodeJS.ProcessEnv; timeout: number },
) {
  const objects = await mkdtemp(`${out}-`);
  try {
    const made = build.sources.map((s, i) => join(objects, `${String(i)}-${basename(s)}.o`));
    let next = 0;
    let failed = false;
    // a source that fails stops the rest from starting; those running end before their folder goes
    const one = async () => {
      while (!failed && next < made.length) {
        const i = next++;
        const flags = [
          ...build.flags,
          '-Wno-unused-command-line-argument',
          '-c',
          '-o',
          made[i] ?? '',
        ];
        await run('xcrun', [...flags, build.sources[i] ?? ''], opts).catch((e: unknown) => {
          failed = true;
          throw e;
        });
      }
    };
    const cores = Math.min(availableParallelism(), made.length);
    const ended = await Promise.allSettled(Array.from({ length: cores }, one));
    const bad = ended.find((r) => r.status === 'rejected');
    if (bad) throw bad.reason;
    await run('xcrun', [...build.flags, '-o', out, ...made], opts);
  } finally {
    await rm(objects, { recursive: true, force: true });
  }
}

/** Whether this Mac can compile a helper: Command Line Tools are enough. */
export async function compilerCheck(env?: NodeJS.ProcessEnv): Promise<Check> {
  try {
    const { stdout } = await run('xcrun', ['--find', 'clang'], {
      ...(env && { env }),
      timeout: 30_000,
    });
    return { name: 'compiler', ok: true, detail: stdout.trim() };
  } catch {
    return {
      name: 'compiler',
      ok: false,
      warn: true,
      detail: NEEDS['no-compiler'].title,
      fix: NEEDS['no-compiler'].fix,
    };
  }
}
