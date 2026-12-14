import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  type NewDevice,
  type VirtualDevices,
  type Startable,
  type VirtualCatalog,
  endChild,
  freeAt,
  noteInAnswer,
  onMac,
  pause,
  run,
  studioSdk,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import type { Adb } from './adb.js';
import {
  apiOfAvd,
  fetchable,
  fetchedEmulator,
  fetchedSdk,
  fetchImage,
  offeredImages,
  PIXEL,
  systemName,
  writtenAvd,
  writtenCatalog,
} from './emulator-fetch.js';
import { leanRam, leanStart, madeLean, ramNormal, withLean } from './emulator-lean.js';
import { listedImages } from './image-list.js';
import { sizeOf } from './sizes.js';
import { ON_DISK } from './settings.js';

export const sdkDir = () => process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? studioSdk();

/** The AVDs' folder: ANDROID_AVD_HOME, where both `avdmanager` and the emulator look when it is set. */
export const avdDir = () => process.env.ANDROID_AVD_HOME ?? join(homedir(), '.android/avd');

/** When an AVD was made, by its folder's birth: undefined where the folder is not there to say. */
const madeAt = (avd: string) => {
  try {
    return Math.round(statSync(join(avdDir(), `${avd}.avd`)).birthtimeMs) || undefined;
  } catch {
    return undefined;
  }
};

const BOOT_MS = 300_000;
/** What a start ended before it could be driven has to go on its own, before it is killed. */
const END_MS = 5_000;

const AVD_NAME = /^[\w.-]+$/;
export const avdmanager = () => join(sdkDir(), 'cmdline-tools/latest/bin/avdmanager');
/** The SDK's emulator, or where it has none, the one appdyno fetched, once there is one. */
export const emulatorBin = () => {
  const own = join(sdkDir(), 'emulator/emulator');
  return existsSync(own) || !existsSync(fetchedEmulator()) ? own : fetchedEmulator();
};
/** Of the many profiles `avdmanager` has, what a person making a phone or a tablet would pick. */
const PROFILE = /^(pixel_|medium_|small_phone)/;
const profileName = (id: string) =>
  id.replace(/_/g, ' ').replace(/\b([a-z])/g, (c) => c.toUpperCase());

/** Where the search for a free console port starts: a Mac shared with other work may keep some. */
const firstPort = () => Number(process.env.APPDYNO_EMULATOR_FIRST_PORT ?? 5554);

const LAST_PORT = 5680;

/**
 * The console port an emulator starts on: the one it ran as, so that the serial an allow list names comes back, else the
 * first free one. shortcut: one taken since it stopped gives it another serial, which boot's answer names.
 */
export function portFor(taken: Set<string>, ranAs?: string) {
  const was = Number(/^emulator-(\d+)$/.exec(ranAs ?? '')?.[1]);
  if (Number.isInteger(was) && !taken.has(`emulator-${was}`)) return was;
  let port = firstPort();
  while (taken.has(`emulator-${port}`) && port < LAST_PORT) port += 2;
  return port;
}

/** A port nothing here listens on now; the emulator takes it a moment later. */
const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });

/**
 * The emulator's own gRPC port, not ours, behind a token it writes to a file only this user reads: a window's
 * picture comes by it, with nothing in the guest. Whoever names `-grpc` has their own way.
 */
export const grpcArgs = (extra: string[], port: number) =>
  extra.includes('-grpc') ? [] : ['-grpc', String(port), '-grpc-use-token'];

const readOr = (file: string) => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

/**
 * On a Mac, the flags that have an AVD draw by ANGLE over the Mac's Vulkan (GuestAngle), not by the emulator's GL
 * translator: on Apple's GL over Metal that one let two threads use one context and aborted mid-stream. Cold, as it
 * was seen to work: a snapshot holds the GL driver the guest booted with.
 * shortcut: only emulator 37.2.12 and images of API 37 were seen to work; widen once an older one is seen to boot so.
 */
export function guestAngle(bin: string, avd: string): string[] {
  if (!onMac()) return [];
  const props = readOr(join(dirname(bin), 'source.properties'));
  const emulator = /^Pkg\.Revision\s*=\s*([\d.]+)/m.exec(props)?.[1];
  const config = readOr(join(avdDir(), `${avd}.avd/config.ini`));
  const api = apiOfAvd(config) ?? 0;
  const seen = emulator && emulator.localeCompare('37.2.12', 'en', { numeric: true }) >= 0;
  return seen && api >= 37 ? ['-feature', 'GuestAngle', '-no-snapshot-load'] : [];
}

/** The flags an AVD starts with where APPDYNO_EMULATOR_ARGS names none, beside those of a lean one's profile. */
export const defaultArgs = (avd: string, bin = emulatorBin()) => [
  '-no-snapshot-save',
  '-no-boot-anim',
  ...guestAngle(bin, avd),
];

/** The AVDs the emulator lists, which are those it can start: none yet where it is not here but can be fetched. */
export const avdNames = () =>
  new Promise<string[]>((resolve, reject) => {
    if (!existsSync(emulatorBin()) && fetchable()) {
      resolve([]);
      return;
    }
    const p = spawn(emulatorBin(), ['-list-avds'], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', (b: Buffer) => (out += b.toString()));
    p.on('error', () =>
      reject(
        new DeviceError(
          'UNSUPPORTED',
          // which file was missing says nothing a person can act on
          'the Android emulator is not installed',
          "Android Studio's SDK Manager installs it, under SDK Tools",
        ),
      ),
    );
    p.on('close', () => resolve(out.split(/\r?\n/).filter((l) => /^[\w.-]+$/.test(l))));
  });

/** The system images of the SDK at `sdk`, by the ids avdmanager takes, each with its folder. */
function imagesIn(sdk: string) {
  const root = join(sdk, 'system-images');
  if (!existsSync(root)) return [];
  const under = (...path: string[]) =>
    readdirSync(join(root, ...path)).filter((f) => !f.startsWith('.'));
  return under().flatMap((api) =>
    under(api).flatMap((tag) =>
      under(api, tag).map((abi) => ({
        id: `system-images;${api};${tag};${abi}`,
        dir: join(root, api, tag, abi),
      })),
    ),
  );
}

/**
 * The system images the SDK has, and appdyno's own that it lacks, by the ids avdmanager takes; `sized`: with the bytes
 * each takes on the disk.
 */
function sdkImages(sized = false) {
  const own = imagesIn(sdkDir());
  const fetched = imagesIn(fetchedSdk()).filter((f) => !own.some((o) => o.id === f.id));
  // the newest last, as a list of them reads and a new one is made of: android-37.0 after android-36
  return [...own, ...fetched.map((f) => ({ ...f, models: [PIXEL.id] }))]
    .sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))
    .map(({ dir, ...image }) => ({
      ...image,
      name: systemName(image.id),
      ...(sized && { bytes: sizeOf(dir) }),
    }));
}

/** The hardware profile an AVD was made from, as people name it. */
function avdModel(avd: string) {
  try {
    const config = readFileSync(join(avdDir(), `${avd}.avd/config.ini`), 'utf8');
    const profile = /^hw\.device\.name\s*=\s*(.+)$/m.exec(config)?.[1]?.trim();
    return profile && profileName(profile);
  } catch {
    return undefined;
  }
}

/** The AVDs of this machine, started by the SDK's own `emulator`. */
export class AndroidEmulators implements VirtualDevices {
  readonly kind = 'emulator';
  readonly platform = 'android';

  constructor(
    private readonly adb: Adb,
    /** Flags every start of this one adds to the emulator's, as `-read-only` for the pool's instances. */
    private readonly own: string[] = [],
  ) {}

  /** The serial each AVD was last listed running as: a window, like an allow list, knows it by that serial. */
  private readonly lastSerial = new Map<string, string>();

  /**
   * The process of each AVD started here that cannot be driven yet, until it can or it ends: one shut down meanwhile,
   * as the hub's Stop shuts down a start, has no serial yet to be killed by.
   */
  private readonly starting = new Map<string, ChildProcess>();

  /**
   * By avdmanager's own lists; where it is missing or has no image, what an AVD written here is made of. `downloads`:
   * the images Google lists that are not here first, each with its size, then those here with theirs.
   */
  async catalog(downloads = false): Promise<VirtualCatalog | undefined> {
    const catalog = await this.listed(downloads);
    return catalog && { ...catalog, systems: catalog.systems.map(withLean) };
  }

  private async listed(downloads: boolean): Promise<VirtualCatalog | undefined> {
    const [made, listed] = await Promise.all([
      this.made(sdkImages(downloads)),
      downloads ? listedImages() : undefined,
    ]);
    if (!listed) return made;
    const offered = await offeredImages(sdkDir(), emulatorBin(), listed.images);
    if (!made && offered.length === 0) return undefined;
    return {
      models: made?.models ?? [{ id: PIXEL.id, name: PIXEL.name }],
      systems: [...offered, ...(made?.systems ?? [])],
      free: await freeAt(fetchedSdk()),
      ...(listed.unread && { unread: `Google's list of system images: ${listed.unread}` }),
    };
  }

  private async made(systems: VirtualCatalog['systems']): Promise<VirtualCatalog | undefined> {
    const written = () => writtenCatalog(sdkDir(), emulatorBin(), systems);
    if (!existsSync(avdmanager()) || systems.length === 0) return written();
    // avdmanager runs on Java, which a Mac with Android Studio need not have on its own
    const listed = await run(avdmanager(), ['list', 'device', '-c'], { timeout: 60_000 }).catch(
      () => undefined,
    );
    if (!listed) return written();
    const { stdout } = listed;
    const models = stdout
      .split(/\r?\n/)
      .filter((id) => PROFILE.test(id))
      .map((id) => ({ id, name: profileName(id) }));
    return { models, systems };
  }

  /** An image Google lists, or the pinned one, into appdyno's own SDK, with the emulator where this Mac has none. */
  fetchSystem(id: string) {
    return fetchImage(sdkDir(), emulatorBin(), id);
  }

  /**
   * `avdmanager` asks whether a custom hardware profile is wanted, and is told no. A Pixel 7, or one where avdmanager is
   * missing or the image is not the SDK's, is written here, with no Java. No name: the first `appdyno_<model>` free.
   * Either is made lean, unless `full` or APPDYNO_FULL_SIMULATORS asks otherwise, where its API has a lean profile: one
   * written here then has the RAM its API was measured lean at, and a full one Android Studio's 2048 MB.
   */
  async create({ name, model, system, fetch, full }: NewDevice) {
    let avd = name || `appdyno_${model}`;
    for (let i = 2; !name && existsSync(join(avdDir(), `${avd}.ini`)); i++)
      avd = `appdyno_${model}_${String(i)}`;
    if (!AVD_NAME.test(avd))
      throw new DeviceError('INVALID_ARGUMENT', `an emulator's name has no spaces: ${avd}`);
    const own = existsSync(join(sdkDir(), ...system.split(';')));
    const asFull = full ?? process.env.APPDYNO_FULL_SIMULATORS === '1';
    if (model === PIXEL.id || !existsSync(avdmanager()) || !own)
      await writtenAvd(
        sdkDir(),
        emulatorBin(),
        avdDir(),
        { name: avd, model, system, ...(fetch && { fetch }) },
        asFull ? undefined : leanRam(system),
      );
    else await this.avdmanagerMade(avd, model, system);
    const said = madeLean(avdDir(), avd, asFull);
    if (said) noteInAnswer(said);
    return avd;
  }

  private async avdmanagerMade(avd: string, model: string, system: string) {
    await new Promise<void>((resolve, reject) => {
      const p = spawn(avdmanager(), ['create', 'avd', '-n', avd, '-k', system, '-d', model], {
        stdio: ['pipe', 'ignore', 'pipe'],
      });
      let said = '';
      p.stderr.on('data', (b: Buffer) => (said += b.toString()));
      p.on('error', reject);
      p.on('close', (code) =>
        code === 0 ? resolve() : reject(new DeviceError('UNSUPPORTED', said.trim().slice(-200))),
      );
      p.stdin.end('no\n');
    });
  }

  /** Android Studio's Device Manager deletes one too, where it is installed. */
  removedBy(id: string) {
    const avd = join(avdDir(), id);
    return `rm -r ${avd}.avd ${avd}.ini`;
  }

  private async running() {
    const avds = new Map<string, string>();
    for (const d of await this.adb.devices()) {
      if (!d.serial.startsWith('emulator-')) continue;
      const name = await this.adb
        .run(['-s', d.serial, 'emu', 'avd', 'name'], 10_000)
        .catch(() => '');
      const avd = name.split(/\r?\n/)[0]?.trim();
      if (avd) avds.set(d.serial, avd);
    }
    return avds;
  }

  async startable(): Promise<Startable[]> {
    const names = await avdNames();
    const running = await this.running();
    for (const [serial, avd] of running) this.lastSerial.set(avd, serial);
    const withModel = (avd: string) => {
      const model = avdModel(avd);
      const made = madeAt(avd);
      return {
        name: avd,
        ...(model && { model }),
        // for the hub's room, which offers to start the one made last of those that start lean
        ...(leanStart(avdDir(), avd) && { lean: true as const }),
        ...(made !== undefined && { made }),
      };
    };
    const up = [...running].map(([serial, avd]) => ({
      id: serial,
      ...withModel(avd),
      state: 'running' as const,
      serial,
      ...(!names.includes(avd) && { bootable: false as const }),
    }));
    const idle = names
      .filter((n) => ![...running.values()].includes(n))
      .map((n) => ({ id: n, ...withModel(n), state: 'stopped' as const }));
    return [...up, ...idle];
  }

  /**
   * An AVD made lean starts with its profile's flags too, and a person's APPDYNO_EMULATOR_ARGS in place of both. One
   * whose system takes `-lowram` for a low-RAM device, as none measured did, starts again without it, saying so.
   */
  async boot(id: string, ranAs = this.lastSerial.get(id)): Promise<string> {
    if (id.startsWith('emulator-')) return id;
    const bin = emulatorBin();
    // APPDYNO_EMULATOR_ARGS: for instance -no-window on a machine with no screen to spare
    const own = process.env.APPDYNO_EMULATOR_ARGS?.split(/\s+/).filter(Boolean);
    const lean = own ? undefined : leanStart(avdDir(), id);
    const serial = await this.launch(
      id,
      ranAs,
      bin,
      own ?? [...defaultArgs(id, bin), ...(lean ?? [])],
    );
    if (!lean?.includes('-lowram') || (await ramNormal(this.adb, serial))) return serial;
    await this.shutdown(serial);
    noteInAnswer(
      `${id} started again without -lowram, as its system took it for a device of low RAM`,
    );
    const rest = lean.filter((f) => f !== '-lowram');
    return this.launch(id, serial, bin, [...defaultArgs(id, bin), ...rest]);
  }

  /** The emulator started on the port `ranAs` had, or the first free one, and waited for until its system is up. */
  private async launch(id: string, ranAs: string | undefined, bin: string, extra: string[]) {
    const port = portFor(new Set((await this.adb.devices()).map((d) => d.serial)), ranAs);
    const serial = `emulator-${port}`;
    const grpc = grpcArgs(extra, extra.includes('-grpc') ? 0 : await freePort());
    const child = spawn(bin, ['-avd', id, '-port', String(port), ...extra, ...this.own, ...grpc], {
      detached: true,
      stdio: 'ignore',
      // its SDK's root, which the emulator takes from ANDROID_HOME first, whatever SDK a person's names
      ...(bin === fetchedEmulator() && { env: { ...process.env, ANDROID_HOME: fetchedSdk() } }),
    });
    let exited: number | null | undefined;
    this.starting.set(id, child);
    const started = () => {
      if (this.starting.get(id) === child) this.starting.delete(id);
    };
    child.on('exit', (code) => {
      exited = code;
      started();
    });
    child.on('error', () => {
      exited = -1;
      started();
    });
    child.unref();
    const end = Date.now() + BOOT_MS;
    while (Date.now() < end) {
      if (exited !== undefined)
        throw new DeviceError(
          'INTERNAL',
          `the emulator ${id} exited at once (code ${String(exited)})`,
        );
      const on = (await this.adb.devices()).find((d) => d.serial === serial);
      if (on?.state === 'device') {
        const done = await this.adb.exec(serial, 'getprop sys.boot_completed').catch(() => '');
        if (done.trim() === '1') {
          started();
          return serial;
        }
      }
      await pause(1_000);
    }
    throw new DeviceError('TIMEOUT', `the emulator ${id} did not finish booting in ${BOOT_MS} ms`);
  }

  /**
   * The system's settings reach its disk first (`ON_DISK`): a kill loses what they took last. An AVD still starting has
   * no system to ask yet: its process ends, with all it began.
   */
  async shutdown(id: string): Promise<void> {
    const starting = this.starting.get(id);
    if (starting) return endChild(starting, { graceMs: END_MS, group: true });
    if (!id.startsWith('emulator-')) {
      // a Stop that comes as its start ends names the AVD, which by then runs as a serial: that one is shut down
      const serial = [...(await this.running())].find(([, avd]) => avd === id)?.[0];
      return serial ? this.shutdown(serial) : undefined;
    }
    await this.adb.exec(id, ON_DISK).catch(() => undefined);
    await this.adb.run(['-s', id, 'emu', 'kill'], 30_000);
    const end = Date.now() + 60_000;
    while (Date.now() < end) {
      if (!(await this.adb.devices()).some((d) => d.serial === id)) return;
      await pause(500);
    }
    throw new DeviceError('TIMEOUT', `${id} did not shut down`);
  }
}
