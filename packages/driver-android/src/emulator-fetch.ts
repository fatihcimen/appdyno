import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rename, rm, statfs, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  type Download,
  downloadPinnedTo,
  type NewDevice,
  type Pin,
  processAlive,
  reportProgress,
  roomFor,
  throwIfCancelled,
  run,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { Adb } from './adb.js';
import { type ListedImage, listedImages } from './image-list.js';
import { build, installAdb, PLATFORM_TOOLS, toolsDir } from './tools.js';

const REPOSITORY = 'https://dl.google.com/android/repository';

/** One of Google's zips: what it is, where, its hashes and sizes, the folder it holds and where that goes. */
export type Part = Pin & {
  what: string;
  url: string;
  bytes: number;
  unpacked: number;
  folder: string;
  at: string;
};

/**
 * An emulator for a Mac with no SDK, from the stable channel of Google's repository (repository2-3.xml and
 * sys-img/google_apis/sys-img2-3.xml, which list each zip's sha1; the sha256 is the pin). Its old revisions stay on
 * Google's servers once the list moves on. Booted so on this Mac's build alone: on another, Android Studio makes one.
 */
export const EMULATOR_FETCH: Record<string, { emulator: Part; image: Part & { id: string } }> = {
  'darwin-arm64': {
    emulator: {
      what: "Android's emulator 37.3.10",
      url: `${REPOSITORY}/emulator-darwin_aarch64-16970787.zip`,
      bytes: 420_629_851,
      unpacked: 1_325_297_664,
      sha1: '3ec739595d44092e835f006d806dd380bc8d6dd7',
      sha256: '9824ef77c4319fe123e6446d9a8b88e49c51eea458ef85986f7fc309499ee3ac',
      folder: 'emulator',
      at: 'emulator',
    },
    image: {
      id: 'system-images;android-36;google_apis;arm64-v8a',
      what: 'the system image of Android 16 (API 36) with Google APIs, revision 7',
      url: `${REPOSITORY}/sys-img/google_apis/arm64-v8a-36_r07.zip`,
      bytes: 1_872_691_175,
      unpacked: 4_591_751_168,
      sha1: '5a99183b6d924da606260e45fd41a3eb8eca6eb7',
      sha256: 'fb47d861d6f87230ee0fe70f610d579935ca77f41a0eefbf391595d3dc4b5ee2',
      folder: 'arm64-v8a',
      at: 'system-images/android-36/google_apis/arm64-v8a',
    },
  },
};

/** The emulator under Google's SDK licence, its arm64 image under the same with a clause on Arm's instruction set. */
const TERMS = `Google's Android Software Development Kit License Agreement (${PLATFORM_TOOLS.terms}), whose system image for Arm adds a clause on Arm's instruction set`;

/** The Mac's platform-tools zip, which adb comes in. */
const ADB_BYTES = 16_110_554;

/** The SDK of appdyno's own: what it fetched, apart from any SDK a person has. */
export const fetchedSdk = () => join(toolsDir(), 'android-sdk');
export const fetchedEmulator = () => join(fetchedSdk(), 'emulator/emulator');
/** What this host can fetch, if anything. */
export const fetchable = (): (typeof EMULATOR_FETCH)[string] | undefined => EMULATOR_FETCH[build()];

/** The one model an AVD is written for here, with the screen Android Studio gives it. */
export const PIXEL = { id: 'pixel_7', name: 'Pixel 7', width: 1080, height: 2400, density: 420 };

/** An image by its id, as a list of them reads: `system-images;android-36;google_apis;arm64-v8a` is API 36, google apis. */
export const systemName = (id: string) => {
  const [, api = '', tag = ''] = id.split(';');
  return `${api.replace('android-', 'API ')}, ${tag.replaceAll('_', ' ')}`;
};

/** The folder of an image by its id: the SDK's where it has it, else the one fetched here, there or not. */
/**
 * The API of an AVD's image, by its config's `image.sysdir.1`: the image's folder whole, as appdyno writes it, or from
 * the SDK's root, as avdmanager and Android Studio write it.
 */
export const apiOfAvd = (config: string) =>
  Number(/^image\.sysdir\.1\s*=(?:.*\/)?system-images\/android-(\d+)/m.exec(config)?.[1]) ||
  undefined;

const imageDir = (sdk: string, id: string) => {
  const path = id.split(';').join('/');
  const own = join(sdk, path);
  return existsSync(own) ? own : join(fetchedSdk(), path);
};

const adbHere = () =>
  run(new Adb().bin, ['version']).then(
    () => true,
    () => false,
  );

/**
 * What must come before an emulator is made of `image`, given the emulator this host has: none, where all is here. `zip`:
 * the image's own, where it is not the pinned one.
 */
async function missingFor(
  image: string,
  emulator: string,
  zip: Part | undefined = fetchable()?.image,
) {
  const parts = [
    ...(existsSync(emulator) ? [] : [fetchable()?.emulator]),
    ...(existsSync(image) ? [] : [zip]),
  ];
  return { parts, adb: !(await adbHere()) };
}

/** The zip of the image `id`: the pinned one, else the one Google lists for this host, if it lists one. */
async function zipOf(id: string): Promise<Part | undefined> {
  const pinned = fetchable()?.image;
  if (pinned?.id === id) return pinned;
  return (await listedImages()).images.find((i) => i.id === id);
}

const mb = (bytes: number) => Math.round(bytes / 1e6);
const gb = (bytes: number) => (bytes / 1e9).toFixed(1);
/** While a zip is unpacked both lie on the disk; the zip goes once it is. */
const diskFor = (parts: Part[]) =>
  parts.reduce((all, p) => all + p.unpacked, 0) + Math.max(0, ...parts.map((p) => p.bytes));

/** As a person reads what a yes would fetch: none where there is nothing to. */
function downloadOf({ parts, adb }: Awaited<ReturnType<typeof missingFor>>) {
  const known = parts.filter((p): p is Part => p !== undefined);
  if (known.length === 0 && !adb) return undefined;
  return {
    parts: [
      ...known.map((p) => p.what),
      ...(adb ? [`Google's platform-tools ${PLATFORM_TOOLS.version}`] : []),
    ],
    bytes: known.reduce((all, p) => all + p.bytes, 0) + (adb ? ADB_BYTES : 0),
    disk: diskFor(known),
    terms: TERMS,
  } satisfies Download;
}

/** A download that failed, said with what a person can do instead. */
const failed = (p: Part, e: unknown) =>
  new DeviceError(
    e instanceof DeviceError ? e.code : 'INTERNAL',
    `the download of ${p.what} failed: ${e instanceof Error ? e.message : String(e)}. Nothing of it was kept`,
    "try again; where it lasts, Android Studio's Device Manager makes an emulator with an SDK of its own",
  );

/**
 * Fetches each part into appdyno's own SDK, checked by both hashes before it is unpacked, each folder appearing whole by
 * a rename once unpacked, so that one stopped midway leaves nothing that looks installed; then adb where none is found.
 */
async function fetchParts({ parts, adb }: Awaited<ReturnType<typeof missingFor>>) {
  if (parts.includes(undefined))
    throw new DeviceError(
      'UNSUPPORTED',
      `appdyno fetches no Android emulator for ${build()}`,
      "Android Studio's Device Manager makes one, with an SDK of its own",
    );
  const known = parts as Part[];
  const root = fetchedSdk();
  await mkdir(root, { recursive: true });
  // what a process stopped midway left, as one whose client went: none that a process still fetches into
  for (const f of await readdir(root)) {
    const pid = Number(/^\.fetch-(\d+)-/.exec(f)?.[1]);
    if (f.startsWith('.fetch-') && !(pid && processAlive(pid)))
      await rm(join(root, f), { recursive: true, force: true });
  }
  const { bavail, bsize } = await statfs(root);
  if (!roomFor(diskFor(known), bavail * bsize))
    throw new DeviceError(
      'UNSUPPORTED',
      `this Mac has ${gb(bavail * bsize)} GB free, and ${known.map((p) => p.what).join(' and ')} need ${gb(diskFor(known))} GB while unpacked, which would leave too little: nothing was downloaded`,
      `free some disk space, then ask again: a download leaves its own size free beside it, up to 5 GB`,
    );
  // how far along is told of all the parts at once, every twentieth of each
  const total = known.reduce((all, p) => all + p.bytes, 0);
  let before = 0;
  for (const p of known) {
    // beside where it goes, so that the rename never crosses a volume
    const tmp = await mkdtemp(join(root, `.fetch-${String(process.pid)}-`));
    try {
      const zip = join(tmp, 'download.zip');
      let told = 0;
      await downloadPinnedTo(p.url, p, zip, {
        progress: (b) => {
          if (b < told + p.bytes / 20 && b < p.bytes) return;
          told = b;
          const said = `downloading ${p.what}: ${mb(b)} of ${mb(p.bytes)} MB`;
          reportProgress(said, (before + b) / total);
        },
      }).catch((e: unknown) => {
        throw failed(p, e);
      });
      reportProgress(`unpacking ${p.what}`);
      await run('unzip', ['-q', zip, '-d', join(tmp, 'out')], { timeout: 600_000 });
      await rm(zip);
      await mkdir(dirname(join(root, p.at)), { recursive: true });
      await rename(join(tmp, 'out', p.folder), join(root, p.at));
      before += p.bytes;
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }
  // the emulator takes a folder for an SDK's root only where it has platform-tools, an empty one as well
  await mkdir(join(root, 'platform-tools'), { recursive: true });
  if (adb) await installAdb((line) => reportProgress(line));
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * One fetch at a time in a process: who asks meanwhile waits its turn, and then fetches only what is still missing, as
 * two asks for the same image find it there once the first is done.
 */
function fetchMissing(image: string, emulator: string, zip: Part | undefined) {
  const turn = queue.then(async () => {
    const missing = await missingFor(image, emulator, zip);
    if (downloadOf(missing)) await fetchParts(missing);
  });
  queue = turn.catch(() => undefined);
  return turn;
}

/** The processor an image's ABI runs on, as an AVD names it. */
const cpuOf = (abi: string) => (abi === 'arm64-v8a' ? 'arm64' : abi);

/**
 * An AVD written as Android Studio writes one, with no Java to run its tools: the image by its full path, so that it
 * starts from whichever SDK's emulator. The `.ini` the emulator lists it by comes last.
 */
async function writeAvd(avds: string, name: string, system: string, image: string, ram: number) {
  const [, api = '', tag = '', abi = ''] = system.split(';');
  const folder = join(avds, `${name}.avd`);
  await mkdir(folder, { recursive: true });
  const config = {
    AvdId: name,
    'avd.ini.displayname': name,
    'avd.ini.encoding': 'UTF-8',
    'abi.type': abi,
    'hw.cpu.arch': cpuOf(abi),
    'image.sysdir.1': `${image}/`,
    'tag.id': tag,
    target: api,
    'hw.device.name': PIXEL.id,
    'hw.device.manufacturer': 'Google',
    'hw.lcd.width': PIXEL.width,
    'hw.lcd.height': PIXEL.height,
    'hw.lcd.density': PIXEL.density,
    'hw.ramSize': ram,
    'disk.dataPartition.size': '6G',
    'hw.keyboard': 'yes',
    'hw.gpu.enabled': 'yes',
    'hw.gpu.mode': 'host',
    'PlayStore.enabled': tag.startsWith('google_apis_playstore') ? 'yes' : 'no',
  };
  const lines = (o: Record<string, unknown>) =>
    Object.entries(o)
      .map(([k, v]) => `${k}=${String(v)}\n`)
      .join('');
  await writeFile(join(folder, 'config.ini'), lines(config));
  await writeFile(
    join(avds, `${name}.ini`),
    lines({
      'avd.ini.encoding': 'UTF-8',
      path: folder,
      'path.rel': `avd/${name}.avd`,
      target: api,
    }),
  );
}

/**
 * What an AVD written here is made of, where avdmanager is missing or has no image to make one of: each image the SDK
 * has, and the one this host can fetch, with what each would download first.
 */
export async function writtenCatalog(
  sdk: string,
  emulator: string,
  images: { id: string; name: string; bytes?: number }[],
) {
  const pins = fetchable();
  if (!pins && !existsSync(emulator)) return undefined;
  const own = pins && !images.some((s) => s.id === pins.image.id) ? [pins.image.id] : [];
  const ids = [...own.map((id) => ({ id, name: systemName(id) })), ...images];
  if (ids.length === 0) return undefined;
  const systems = await Promise.all(
    ids.map(async (s) => {
      const fetch = downloadOf(await missingFor(imageDir(sdk, s.id), emulator));
      return { ...s, models: [PIXEL.id], ...(fetch && { fetch }) };
    }),
  );
  return { models: [{ id: PIXEL.id, name: PIXEL.name }], systems };
}

/**
 * The images Google lists for this host that are on neither SDK and are not the pinned one, each a Pixel 7's to make,
 * with what it downloads first: the oldest Android first.
 */
export async function offeredImages(sdk: string, emulator: string, listed: ListedImage[]) {
  const pinned = fetchable()?.image.id;
  const offered = listed.filter((l) => l.id !== pinned && !existsSync(imageDir(sdk, l.id)));
  return Promise.all(
    offered.map(async (l) => {
      const fetch = downloadOf(await missingFor(imageDir(sdk, l.id), emulator, l));
      return { id: l.id, name: systemName(l.id), models: [PIXEL.id], ...(fetch && { fetch }) };
    }),
  );
}

/**
 * Downloads what making an emulator of `system` needs and this Mac has not, the image Google lists or the pinned one,
 * into appdyno's own SDK, and makes none: what a yes was given to, as `fetchParts` does it.
 */
export async function fetchImage(sdk: string, emulator: string, system: string) {
  const image = imageDir(sdk, system);
  const zip = existsSync(image) ? undefined : await zipOf(system);
  if (!existsSync(image) && !zip)
    throw new DeviceError('NOT_FOUND', `Google lists no system image ${system} for this Mac`);
  await fetchMissing(image, emulator, zip);
}

/**
 * The AVD `name` written of `system`, which is fetched first only where the person said yes to that (`fetch`), and
 * refused where they did not.
 */
export async function writtenAvd(
  sdk: string,
  emulator: string,
  avds: string,
  { name, model, system, fetch }: NewDevice,
  /** Its RAM in MB: Android Studio's 2048, or what its image was measured lean at where it is made lean. */
  ram = 2048,
) {
  if (model !== PIXEL.id)
    throw new DeviceError('INVALID_ARGUMENT', `an emulator is made here as a ${PIXEL.name} alone`);
  if (existsSync(join(avds, `${name}.ini`)))
    throw new DeviceError('INVALID_ARGUMENT', `an emulator named ${name} is already on this Mac`);
  const image = imageDir(sdk, system);
  const zip = existsSync(image) ? undefined : await zipOf(system);
  if (!existsSync(image) && !zip)
    throw new DeviceError('NOT_FOUND', `no system image ${system} on this Mac`);
  const missing = await missingFor(image, emulator, zip);
  const download = downloadOf(missing);
  if (download && !fetch)
    throw new DeviceError(
      'PERMISSION_REQUIRED',
      `making it downloads ${download.parts.join(', ')} from Google first, which a person agrees to: nothing was downloaded`,
      `ask the person: their yes accepts ${TERMS}`,
    );
  if (download) await fetchMissing(image, emulator, zip);
  // a call cancelled as it unpacked keeps what came, and makes nothing of it
  throwIfCancelled('making the emulator');
  await writeAvd(avds, name, system, image, ram);
  return name;
}
