import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, rename, rm, stat, writeFile } from 'node:fs/promises';
import { arch } from 'node:os';
import { dirname, join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import {
  type Check,
  downloadPinned,
  hostOs,
  noteInAnswer,
  reportProgress,
  run,
  userDir,
} from '@appdyno/core';

/**
 * Host tools some measurements need, pinned by version and sha256 (the digests the release publishes);
 * a download whose hash differs is never unpacked. A new Perfetto is pinned once every query the driver sends reads
 * the same columns from it, and the launch, frames and trace suites pass with it on an emulator.
 */
export const PERFETTO = {
  version: 'v60.0',
  assets: {
    'darwin-arm64': {
      name: 'mac-arm64.zip',
      sha256: '324749f05870d15ee72eb7edc14cfba9cc5c329ba365809a4c33f886543434f3',
    },
    'darwin-x64': {
      name: 'mac-amd64.zip',
      sha256: 'c7b1df91e801f0ef17c1903f5d7e72058d5d01e3ee020d967dadf6d240957293',
    },
    'linux-arm64': {
      name: 'linux-arm64.zip',
      sha256: '5181c76f4c62c4d34f440b7e660b8661963db8af3be43d22ee082c26ddadee7b',
    },
    'linux-x64': {
      name: 'linux-amd64.zip',
      sha256: '62c848fba22e66fb870e2832f697ba0a6a7ce91305b2b16454dadf20051d8e10',
    },
  } as Record<string, { name: string; sha256: string }>,
} as const;

/** The Mac's zip, which holds both of a Mac's processors. */
const MAC_ADB = {
  url: 'https://dl.google.com/android/repository/platform-tools_r37.0.3-darwin.zip',
  sha256: 'df21339b9371fef9b19264404338dc686f59a88a1dce634b963da344909001d6',
};

/**
 * Google's own zips. Their terms forbid passing them on, and their adb holds LGPL code, so the app does not ship one: a
 * person takes it from Google, agreeing to these terms. r37.0.3, as r37.0.4 came under the preview terms. By this host's
 * build, as Perfetto's are: Linux's zip holds x86-64 alone.
 */
export const PLATFORM_TOOLS = {
  version: '37.0.3',
  zips: {
    'darwin-arm64': MAC_ADB,
    'darwin-x64': MAC_ADB,
    'linux-x64': {
      url: 'https://dl.google.com/android/repository/platform-tools_r37.0.3-linux.zip',
      sha256: '214548146cadb2ca3508143d8a1d4be4c59de5bb837253e3ede89ed74cf450d1',
    },
  } as Record<string, { url: string; sha256: string } | undefined>,
  terms: 'https://developer.android.com/studio/terms',
} as const;

/** A download that has not finished by then is given up, as a proxy may hold one open with nothing coming. */
const DOWNLOAD_MS = 300_000;
const TRACE_PROCESSOR = 'trace_processor_shell';

/** Downloaded tools: a cache of this host, the same whatever state folder a server keeps. */
export const toolsDir = () =>
  process.env.APPDYNO_TOOLS_DIR ?? join(userDir('cache'), 'appdyno/tools');
const toolDir = () => join(toolsDir(), `perfetto-${PERFETTO.version}`);
const adbDir = () => join(toolsDir(), `platform-tools-${PLATFORM_TOOLS.version}`);
/** Where a person's download of adb is. */
export const downloadedAdb = () => join(adbDir(), 'platform-tools/adb');
/** This host's build, as a release names it: `darwin-arm64`, `linux-x64`. */
export const build = () => `${hostOs()}-${arch()}`;
const asset = () => PERFETTO.assets[build()];
/** The folder of a release's zip, which holds its programs. */
const folderOf = (a: { name: string }) => a.name.replace(/\.zip$/, '');

/** The trace processor already on this Mac: APPDYNO_TRACE_PROCESSOR, else the app's own, else the pinned one fetched. */
function foundTraceProcessor(): string | undefined {
  const env = process.env.APPDYNO_TRACE_PROCESSOR;
  if (env) return env;
  const helpers = process.env.APPDYNO_HELPERS;
  const a = asset();
  for (const path of [
    helpers && join(helpers, TRACE_PROCESSOR),
    a && join(toolDir(), folderOf(a), TRACE_PROCESSOR),
  ])
    if (path && existsSync(path)) return path;
  return undefined;
}

/** What `doctor` says of it: where it is, or that it comes on first need. */
export function traceProcessorCheck(): Check {
  const found = foundTraceProcessor();
  if (found) return { name: 'trace processor', ok: true, detail: found };
  if (!asset())
    return {
      name: 'trace processor',
      ok: false,
      warn: true,
      detail: `Perfetto has no build for ${build()}: Android's traces are not read`,
      fix: `set APPDYNO_TRACE_PROCESSOR to a ${TRACE_PROCESSOR} ${PERFETTO.version}`,
    };
  return {
    name: 'trace processor',
    ok: true,
    detail: `fetched on first need: Perfetto ${PERFETTO.version} from its GitHub release, by its sha256 (appdyno tools install fetches it ahead)`,
  };
}

const UNFETCHED = `connect this Mac to the internet (github.com), or set APPDYNO_TRACE_PROCESSOR to Perfetto's ${TRACE_PROCESSOR} ${PERFETTO.version}, or run appdyno tools install once this Mac has a network`;

/** The one download under way, which every call that needs it waits on. */
let fetching: Promise<string> | undefined;

/**
 * The trace processor. With none on this Mac, the pinned release is fetched once, whoever else needs it meanwhile
 * waits on the same download, and the answer of each call that waited says so.
 */
export async function traceProcessor(): Promise<string> {
  const found = foundTraceProcessor();
  if (found) return found;
  const started = Date.now();
  fetching ??= fetchTraceProcessor().finally(() => {
    fetching = undefined;
  });
  const bin = await fetching;
  const { size } = await stat(bin);
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  noteInAnswer(
    `fetched Perfetto's trace processor ${PERFETTO.version} (${(size / 1e6).toFixed(1)} MB) in ${seconds} s, once: later calls find it`,
  );
  return bin;
}

async function fetchTraceProcessor() {
  reportProgress(`fetching Perfetto's trace processor ${PERFETTO.version}, once`);
  try {
    return await installTools();
  } catch (e) {
    if (!(e instanceof DeviceError)) throw e;
    throw new DeviceError(
      e.code,
      `the trace processor is not on this Mac, and fetching it failed: ${e.message}`,
      UNFETCHED,
      { cause: e },
    );
  }
}

/**
 * A pinned zip's `program` and `notices` into `dir`: one whose hash differs is never unpacked. Each file appears whole,
 * by a rename, the program last, so a process stopped midway leaves nothing that looks installed.
 */
async function fetchPinned(
  url: string,
  sha256: string,
  dir: string,
  program: string,
  notices: string[],
  log: (s: string) => void,
) {
  log(`downloading ${url}`);
  const data = await downloadPinned(url, sha256, DOWNLOAD_MS);
  await mkdir(dirname(dir), { recursive: true });
  // beside where it goes, so that a rename never crosses a volume
  const tmp = await mkdtemp(`${dir}.`);
  try {
    const zip = join(tmp, 'download.zip');
    await writeFile(zip, data);
    await run('unzip', ['-q', zip, program, ...notices, '-d', tmp], { timeout: 120_000 }).catch(
      (e: unknown) => {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
        throw new DeviceError(
          'UNSUPPORTED',
          'this host has no unzip to unpack it',
          'install unzip',
        );
      },
    );
    await chmod(join(tmp, program), 0o755);
    for (const f of [...notices, program]) {
      await mkdir(dirname(join(dir, f)), { recursive: true });
      await rename(join(tmp, f), join(dir, f));
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

/**
 * The trace processor this Mac has, the app's own among them, or the pinned Perfetto release's, downloaded, verified
 * and unpacked with its license; returns its path.
 */
export async function installTools(log: (s: string) => void = () => undefined): Promise<string> {
  const found = foundTraceProcessor();
  if (found) return found;
  const a = asset();
  if (!a) throw new DeviceError('UNSUPPORTED', `no Perfetto build for ${build()}`);
  const dir = toolDir();
  const folder = folderOf(a);
  const bin = join(dir, folder, TRACE_PROCESSOR);
  const url = `https://github.com/google/perfetto/releases/download/${PERFETTO.version}/${a.name}`;
  await fetchPinned(url, a.sha256, dir, `${folder}/${TRACE_PROCESSOR}`, [`${folder}/LICENSE`], log);
  log(`installed ${bin}`);
  return bin;
}

/** Downloads, verifies and unpacks Google's platform-tools, only adb and its notices; returns adb's path. */
export async function installAdb(log: (s: string) => void = () => undefined): Promise<string> {
  const bin = downloadedAdb();
  if (existsSync(bin)) return bin;
  const zip = PLATFORM_TOOLS.zips[build()];
  if (!zip)
    throw new DeviceError(
      'UNSUPPORTED',
      `Google's platform-tools have no build for ${build()}`,
      "install this host's own adb, on its PATH or named by ADB",
    );
  const notices = ['platform-tools/NOTICE.txt'];
  await fetchPinned(zip.url, zip.sha256, adbDir(), 'platform-tools/adb', notices, log);
  log(`installed ${bin}`);
  return bin;
}
