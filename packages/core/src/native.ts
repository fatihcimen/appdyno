import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { chmod, link, mkdir, mkdtemp, readdir, readFile, rename, rm } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Check } from './device.js';
import { userDir } from './host.js';
import { NEEDS, NeedError } from './mirror/need.js';
import {
  isSwift,
  swiftLibraries,
  swiftObject,
  swiftWords,
  type SwiftPart,
} from './native-swift.js';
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
  /** The Mac's programs as a release built them, for both kinds of Mac, and in CARRIED the sources each is of. */
  helpers: { repo: '.app-build/helpers', packaged: 'mac' },
  /** The sample shop as a release builds it, and in SAMPLES what each build of it is. */
  samples: { repo: '.app-build', packaged: 'samples' },
} as const;
/** In the folder of `helpers`: the `nativeId` of what each program there was built from, by its name. */
export const CARRIED = 'prebuilt.json';
/** In the folder of `samples`: the file for an Android device and the one for a simulator, each with its sha256. */
export const SAMPLES = 'samples.json';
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
  /** Compiled, in this order, but for its Swift files: they are one module, which comes last. */
  sources: string[];
  /** Not compiled, but a change to one means a new build. */
  headers?: string[];
  /** `xcrun`'s words before the output and the sources. */
  flags: string[];
  /** Where Swift files are among the sources. */
  swift?: SwiftPart;
  env?: NodeJS.ProcessEnv;
};

const bytesOf = async (build: NativeBuild) => {
  const bytes: Buffer[] = [];
  for (const file of [...build.sources, ...(build.headers ?? [])]) bytes.push(await readFile(file));
  return bytes;
};
/** All that says how a build's Swift is compiled, with no folder in it; nothing where it has none. */
const swiftSaid = ({ swift, flags }: NativeBuild) =>
  swift ? [...swiftWords({ ...swift, bridge: basename(swift.bridge) }, flags), swift.floor] : [];
function idOf(build: NativeBuild, bytes: Buffer[]) {
  const hash = createHash('sha256');
  for (const b of bytes) hash.update(b);
  hash.update([...build.flags, ...swiftSaid(build)].join(' '));
  return hash.digest('hex').slice(0, 16);
}

/** What a build is kept by, and what CARRIED says of one the package carries: its sources and its flags. */
export const nativeId = async (build: NativeBuild) => idOf(build, await bytesOf(build));

/** The program of that name in `folder`, where it was built from the sources `id` names. */
function carriedIn(folder: string, name: string, id: string): string | undefined {
  try {
    const said = JSON.parse(readFileSync(join(folder, CARRIED), 'utf8')) as Record<string, unknown>;
    const file = join(folder, name);
    return said[name] === id && existsSync(file) ? file : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A native program: the app's or the one the package carries in `carried`, where it was built from these sources, else
 * compiled once per source and flags, on first use, by the Mac's own compiler. A name that exists is whole: it appears
 * by a rename. So only a package that carries no program needs a compiler.
 */
export async function nativeBinary(
  build: NativeBuild,
  carried = inPackage('helpers'),
): Promise<string> {
  const helpers = process.env.APPDYNO_HELPERS;
  if (helpers && existsSync(join(helpers, build.name))) return join(helpers, build.name);
  const bytes = await bytesOf(build);
  const id = idOf(build, bytes);
  const ready = carried === undefined ? undefined : carriedIn(carried, build.name, id);
  if (ready !== undefined) return ready;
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
      ? compiledApart(build, tmp, opts, await keptFor(build, bytes, root))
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

/** A source's words past the build's own: a link's words name frameworks that a compile does not use. */
const COMPILE_ONLY = ['-Wno-unused-command-line-argument', '-c'];
/** What the compiler reads of its environment that changes what it makes: which Xcode, which SDK, the oldest macOS. */
const COMPILER_ENV = ['DEVELOPER_DIR', 'SDKROOT', 'MACOSX_DEPLOYMENT_TARGET'];

/**
 * xcrun's questions of what it compiles with, as lint-native.sh keys its passes by: which SDK, of which version and
 * build, and which clang. A program was always built by one compiler, and its objects must be too.
 */
const TOOLCHAIN = [
  ['--show-sdk-path'],
  ['--show-sdk-version'],
  ['--show-sdk-build-version'],
  ['clang', '--version'],
];

/** What is compiled into an object of its own: each source, by where it is among them, and the Swift ones together. */
function unitsOf(sources: string[]): number[][] {
  const all = sources.map((_, i) => i);
  const swift = all.filter((i) => isSwift(sources[i] ?? ''));
  return [
    ...all.filter((i) => !swift.includes(i)).map((i) => [i]),
    ...(swift[0] === undefined ? [] : [swift]),
  ];
}

/**
 * Where a build's objects are kept and by what names, asked of xcrun only once there is something to compile. None
 * where xcrun does not say what it compiles with: the build then compiles every source, and keeps nothing.
 */
async function keptFor(build: NativeBuild, bytes: Buffer[], root: string) {
  // the words before `clang`, as `--sdk iphonesimulator`, are xcrun's own, and choose the SDK
  const at = build.flags.indexOf('clang');
  const chooses = at > 0 ? build.flags.slice(0, at) : [];
  const opts = { ...(build.env && { env: build.env }), timeout: 30_000 };
  const asks = [...TOOLCHAIN, ...(build.swift ? [['swiftc', '--version']] : [])];
  try {
    const said = await Promise.all(asks.map((q) => run('xcrun', [...chooses, ...q], opts)));
    const toolchain = said.map((r) => `${r.stdout}${r.stderr}`);
    return { dir: join(root, 'objects', build.name), names: objectNames(build, bytes, toolchain) };
  } catch {
    return undefined;
  }
}

/**
 * The name each object is kept by, made of all that can change it: its sources, every header, each by its name and
 * bytes, the compiler's words, what xcrun says it compiles with and what the compiler reads of its environment. No
 * folder is in it, so a checkout shares the objects of another's same files.
 */
function objectNames(build: NativeBuild, bytes: Buffer[], toolchain: string[]): string[] {
  const sum = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
  const named = (files: string[], from: number) =>
    files.map((f, i) => `${basename(f)} ${sum(bytes[from + i] ?? '')}`);
  const env = build.env ?? process.env;
  const shared = sum(
    JSON.stringify([
      build.flags,
      COMPILE_ONLY,
      toolchain,
      COMPILER_ENV.map((k) => env[k] ?? ''),
      named(build.headers ?? [], build.sources.length),
    ]),
  );
  const sources = named(build.sources, 0);
  return unitsOf(build.sources).map((unit) => {
    const of = unit.map((i) => sources[i] ?? '');
    const words = isSwift(build.sources[unit[0] ?? 0] ?? '') ? swiftSaid(build) : [];
    return `${sum([shared, ...words, ...of].join(' ')).slice(0, 32)}.o`;
  });
}

/**
 * Whether `to` is now a hard link of `from`: not where either is none, `from` is missing, `to` is there already or the
 * disk has none.
 */
async function linked(from: string | undefined, to: string | undefined) {
  if (from === undefined || to === undefined) return false;
  try {
    await link(from, to);
    return true;
  } catch {
    return false;
  }
}

/** One object, of a source or of the Swift ones together. */
async function compiledInto(
  to: string,
  { flags, swift }: NativeBuild,
  sources: string[],
  opts: { env?: NodeJS.ProcessEnv; timeout: number },
) {
  if (swift && sources.every(isSwift)) await swiftObject(swift, flags, sources, to, opts);
  else await run('xcrun', [...flags, ...COMPILE_ONLY, '-o', to, ...sources], opts);
}

/** What the linker says of sources that do not go together: no object is at fault. */
const OWN_FAULT = /Undefined symbols|duplicate symbol/;

/**
 * Each source compiled on a core of its own, its Swift together on one, then all linked: in one clang, the viewer's 120
 * files took 80 s of a single core the first time a person opened its window. Each object is kept in `kept.dir` under
 * its name, and a later build compiles only the sources it has none of: a change to one of the viewer's 200 sources
 * compiled them all again. With no `kept`, every source is compiled and nothing is kept. A kept object that does not
 * link, as one that a loss of power cut short, goes, and the build is made `once` more: it failed each later build for
 * good.
 */
async function compiledApart(
  build: NativeBuild,
  out: string,
  opts: { env?: NodeJS.ProcessEnv; timeout: number },
  kept: { dir: string; names: string[] } | undefined,
  once = true,
) {
  if (kept) await mkdir(kept.dir, { recursive: true, mode: 0o700 });
  const objects = await mkdtemp(`${out}-`);
  try {
    const units = unitsOf(build.sources).map((unit) => unit.map((i) => build.sources[i] ?? ''));
    const made = units.map((u, i) => join(objects, `${String(i)}-${basename(u[0] ?? '')}.o`));
    const keptAt = (i: number) => kept && join(kept.dir, kept.names[i] ?? '');
    // taken by a hard link into this build's own folder: another build's removal cannot take it from under the link
    const had = await Promise.all(made.map((m, i) => linked(keptAt(i), m)));
    // the unit of the most sources first, as a module of Swift is one core's work for longer than all others' together:
    // begun last, it had each other core wait for it
    const todo = made
      .flatMap((_, i) => (had[i] ? [] : [i]))
      .sort((x, y) => (units[y]?.length ?? 0) - (units[x]?.length ?? 0));
    let next = 0;
    let failed = false;
    // a source that fails stops the rest from starting; those running end before their folder goes
    const one = async () => {
      while (!failed && next < todo.length) {
        const i = todo[next++] ?? 0;
        await compiledInto(made[i] ?? '', build, units[i] ?? [], opts).catch((e: unknown) => {
          failed = true;
          throw e;
        });
        // whole, as the compiler has ended: a link's name appears at once, and one another build linked first is the same
        await linked(made[i], keptAt(i));
      }
    };
    const cores = Math.min(availableParallelism(), todo.length);
    const ended = await Promise.allSettled(Array.from({ length: cores }, one));
    const bad = ended.find((r) => r.status === 'rejected');
    if (bad) throw bad.reason;
    try {
      const libraries = build.swift ? await swiftLibraries(opts) : [];
      await run('xcrun', [...build.flags, ...libraries, '-o', out, ...made], opts);
    } catch (e) {
      const taken = had.flatMap((h, i) => (h ? [keptAt(i) ?? ''] : []));
      if (!once || !taken.length || OWN_FAULT.test(String(e))) throw e;
      await Promise.all(taken.map((f) => rm(f, { force: true })));
      await compiledApart(build, out, opts, kept, false);
      return;
    }
    if (kept) await keepOnly(kept);
  } finally {
    await rm(objects, { recursive: true, force: true });
  }
}

/** The objects of another build of this name go, so that what is kept is one program's; one that stays costs no program. */
async function keepOnly(kept: { dir: string; names: string[] }) {
  const now = new Set(kept.names);
  const other = (await readdir(kept.dir).catch(() => [])).filter((f) => !now.has(f));
  await Promise.all(
    other.map((f) => rm(join(kept.dir, f), { force: true }).catch(() => undefined)),
  );
}

/** Whether the Mac's programs came built, with the app or in the package: nothing of theirs is compiled here. */
export const helpersCarried = (carried = inPackage('helpers')) =>
  !!process.env.APPDYNO_HELPERS || (carried !== undefined && existsSync(join(carried, CARRIED)));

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
