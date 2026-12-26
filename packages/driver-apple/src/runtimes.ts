import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { arch, homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  callSignal,
  cancelled,
  download,
  freeAt,
  pause,
  reportProgress,
  roomFor,
  run,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import type { Simctl } from './simctl.js';
import { xcodeEnv, xcodeTools } from './xcode-env.js';

/** The list of simulator runtimes Xcode's own Components settings read, which `xcodebuild -downloadPlatform` takes. */
const INDEX =
  'https://devimages-cdn.apple.com/downloads/xcode/simulators/index2.dvtdownloadableindex';

/** An iOS runtime Apple offers this Xcode, by the build `xcodebuild -downloadPlatform iOS -buildVersion` takes. */
export type Offer = { build: string; version: string; name: string; bytes: number };

/** One entry of Apple's list, as far as it is read here. */
export type Downloadable = {
  name: string;
  platform: string;
  downloadMethod?: string;
  fileSize?: number;
  architectures?: string[];
  simulatorVersion: { version: string; buildUpdate: string };
  hostRequirements?: {
    minXcodeVersion?: string;
    maxXcodeVersion?: string;
    minHostVersion?: string;
    maxHostVersion?: string;
    excludedHostArchitectures?: string[];
  };
};

/** Whether version `a` comes before `b`, each of three numbers, as 27.1 before 27.1.0 does not. */
const before = (a: string, b: string) => {
  const parts = (v: string) => [...v.split('.').map(Number), 0, 0].slice(0, 3);
  const [x, y] = [parts(a), parts(b)];
  const at = x.findIndex((n, i) => n !== y[i]);
  return at >= 0 && (x[at] ?? 0) < (y[at] ?? 0);
};

/**
 * The iOS runtimes Apple's list offers this Xcode on this Mac, one a version, its latest build, the oldest first:
 * downloaded by the system's assets and with no Apple ID, not a beta nor a release candidate, for this processor, the
 * smaller of a build's two where there is one of this processor alone, as xcodebuild takes that one. Xcode 27.2 offers
 * no runtime the list gives no processor for (iOS 18 and older), and so neither does this.
 */
export function offersOf(
  list: Downloadable[],
  at: { xcode: string; macos: string; arch: string },
): Offer[] {
  const fits = ({
    minXcodeVersion: minX,
    maxXcodeVersion: maxX,
    minHostVersion: minH,
    maxHostVersion: maxH,
    excludedHostArchitectures: off,
  }: NonNullable<Downloadable['hostRequirements']> = {}) =>
    !(minX && before(at.xcode, minX)) &&
    !(maxX && before(maxX, at.xcode)) &&
    !(minH && before(at.macos, minH)) &&
    !(maxH && before(maxH, at.macos)) &&
    !off?.includes(at.arch);
  const latest = new Map<string, Offer>();
  for (const d of list) {
    const { version, buildUpdate: build } = d.simulatorVersion;
    if (
      d.platform !== 'com.apple.platform.iphoneos' ||
      d.downloadMethod !== 'mobileAsset' ||
      /beta|release candidate/i.test(d.name) ||
      !d.architectures?.includes(at.arch) ||
      !d.fileSize ||
      !fits(d.hostRequirements)
    )
      continue;
    const was = latest.get(version);
    if (was?.build === build && was.bytes <= d.fileSize) continue;
    latest.set(version, { build, version, name: `iOS ${version}`, bytes: d.fileSize });
  }
  return [...latest.values()].sort((a, b) => (before(a.version, b.version) ? -1 : 1));
}

const LIST_MS = 15_000;
/** How long a list read stands: Apple's says to read it again once a day. */
const KEPT_MS = 3_600_000;

let read: { at: number; offers: Promise<{ offers: Offer[]; unread?: string }> } | undefined;

/** Apple's list as JSON, by plutil, as it is a property list. */
async function appleList(): Promise<Downloadable[]> {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-runtimes-'));
  try {
    const file = join(dir, 'index.plist');
    writeFileSync(file, await download(INDEX, LIST_MS));
    const { stdout } = await run('plutil', ['-convert', 'json', '-o', '-', file], {
      maxBuffer: 64 * 1024 * 1024,
    });
    return (JSON.parse(stdout) as { downloadables?: Downloadable[] }).downloadables ?? [];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The runtimes Apple offers this Xcode, read once an hour at most; one that could not be read says why in `unread`. */
export function appleOffers() {
  if (read && Date.now() - read.at < KEPT_MS) return read.offers;
  const offers = Promise.all([
    appleList(),
    xcodeTools(),
    run('sw_vers', ['-productVersion'], { timeout: 10_000 }),
  ]).then(
    ([list, tools, macos]): { offers: Offer[]; unread?: string } => ({
      offers: offersOf(list, {
        xcode: /^\S+/.exec(tools.Xcode ?? '')?.[0] ?? '0',
        macos: macos.stdout.trim(),
        // as Apple's list names an Intel Mac's
        arch: arch() === 'x64' ? 'x86_64' : arch(),
      }),
    }),
    (e: unknown) => {
      read = undefined;
      return { offers: [], unread: e instanceof Error ? e.message : String(e) };
    },
  );
  read = { at: Date.now(), offers };
  return offers;
}

/** Forgets the list read, for a test. */
export const forgetOffers = () => (read = undefined);

/** A runtime on this Mac, as `simctl runtime list -j` gives it. */
export type Installed = {
  runtimeIdentifier: string;
  build: string;
  version: string;
  sizeBytes?: number;
  state?: string;
};

/** The runtimes on this Mac, each with the disk it takes. */
export async function installedRuntimes(simctl: Simctl): Promise<Installed[]> {
  return Object.values(
    JSON.parse(await simctl.exec(['runtime', 'list', '-j'])) as Record<string, Installed>,
  );
}

/**
 * How far a piece of xcodebuild's download says it is, in this Mac's own way of writing numbers: `%31,5 (2,48 GB of
 * 7,85 GB)` in Turkish is 31.5, as `31.5% (2.48 GB of 7.85 GB)` is in English.
 */
export function progressOf(piece: string) {
  const m = /(?:%\s?(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s?%)\s*\(([^)]+ of [^)]+)\)/.exec(piece);
  if (!m) return undefined;
  return { done: Number((m[1] ?? m[2] ?? '0').replace(',', '.')) / 100, of: m[3] ?? '' };
}

/** How long a runtime downloaded whole may take to be listed, as the system's assets hand it to CoreSimulator. */
const LISTED_MS = 120_000;

/** The runtime of `build` once simctl lists it ready, waiting `ms` for it; none where it does not come. */
async function listedRuntime(simctl: Simctl, build: string, ms: number) {
  const end = Date.now() + ms;
  for (;;) {
    const found = (await installedRuntimes(simctl)).find(
      (r) => r.build === build && (r.state ?? 'Ready') === 'Ready',
    );
    if (found || Date.now() >= end) return found?.runtimeIdentifier;
    await pause(2_000);
  }
}

const gb = (bytes: number) => (bytes / 1e9).toFixed(1);

/**
 * Downloads the runtime `offer` as Xcode's Components settings do, by `xcodebuild -downloadPlatform iOS`, telling how
 * far along it is, and answers its runtime id. Whether it came is what `simctl runtime list` says, not xcodebuild's
 * exit: one that ended with an error has been listed ready all the same. A cancel, or this process ending, stops it as
 * Control-C does, which leaves nothing of it.
 */
export async function downloadRuntime(simctl: Simctl, offer: Offer): Promise<string> {
  const free = await freeAt(homedir());
  if (!roomFor(offer.bytes, free))
    throw new DeviceError(
      'UNSUPPORTED',
      `this Mac has ${gb(free)} GB free, and ${offer.name} (${offer.build}) takes ${gb(offer.bytes)} GB, which would leave too little: nothing was downloaded`,
      'free some disk space, then ask again: a download leaves its own size free beside it, up to 5 GB',
    );
  const signal = callSignal();
  const { done, said, code } = await new Promise<{
    done: number;
    said: string;
    code: number | null;
  }>((resolve, reject) => {
    const child = spawn('xcodebuild', ['-downloadPlatform', 'iOS', '-buildVersion', offer.build], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: xcodeEnv(),
    });
    const stop = () => child.kill('SIGINT');
    signal?.addEventListener('abort', stop, { once: true });
    process.once('exit', stop);
    let told = -1;
    let last = 0;
    let error = '';
    const read = (chunk: Buffer) => {
      for (const piece of chunk.toString().split(/[\r\n]+/)) {
        const at = progressOf(piece);
        const why =
          /NSLocalizedDescription=([^}]+)/.exec(piece)?.[1] ??
          (/not available for download|was cancelled/.test(piece) ? piece : undefined);
        if (why) error = why.trim();
        if (!at) continue;
        last = at.done;
        if (Math.floor(at.done * 100) === told) continue;
        told = Math.floor(at.done * 100);
        reportProgress(
          `downloading ${offer.name} (${offer.build}): ${String(told)}% (${at.of})`,
          at.done,
        );
      }
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('error', (e) =>
      reject(new DeviceError('UNSUPPORTED', `cannot run xcodebuild: ${e.message}`)),
    );
    child.on('close', (code) => {
      signal?.removeEventListener('abort', stop);
      process.off('exit', stop);
      resolve({ done: last, said: error || `xcodebuild ended with ${String(code)}`, code });
    });
  });
  if (signal?.aborted) throw cancelled('the download');
  reportProgress(`installing ${offer.name} (${offer.build})`);
  const runtime = await listedRuntime(
    simctl,
    offer.build,
    code === 0 || done >= 0.99 ? LISTED_MS : 0,
  );
  if (runtime) return runtime;
  throw new DeviceError(
    'UNSUPPORTED',
    `the download of ${offer.name} (${offer.build}) did not come: ${said}; simctl runtime list does not have it`,
    "try again; Xcode's Settings, Components downloads it too",
  );
}
