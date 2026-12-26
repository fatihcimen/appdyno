import { statSync, statfsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  freeAt,
  keptAsMade,
  leanTurns,
  noteInAnswer,
  run,
  type LeanAsk,
  type NewDevice,
  type Startable,
  type VirtualCatalog,
  type VirtualDevices,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { IosRunnerLauncher } from './runner.js';
import { appleOffers, downloadRuntime, installedRuntimes, type Offer } from './runtimes.js';
import { LEAN_FEATURES, LEAN_LISTS } from './lean-list.js';
import {
  copyStore,
  forgetLaunchd,
  isLean,
  leanListOf,
  setLean,
  simulatorFeatures,
} from './sim-lean.js';
import { listedApps } from './sim-data.js';
import { memoryNote } from './sim-memory.js';
import { appsElsewhere, forgetApps } from './sim-settle.js';
import { assertUdid, type Simctl, type Simulator } from './simctl.js';

const SIMULATOR_ID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;

/** The default set's simulators, each a folder by its id. */
const DEVICES = () => join(homedir(), 'Library/Developer/CoreSimulator/Devices');

/** When a simulator was made, by its folder's birth: undefined where the folder is not there to say. */
const madeAt = (udid: string) => {
  try {
    return Math.round(statSync(join(DEVICES(), udid)).birthtimeMs) || undefined;
  } catch {
    return undefined;
  }
};

const gb = (bytes: number) => `${(bytes / 2 ** 30).toFixed(1)} GB`;

/** Kinds of simulator this Mac may have that nothing here drives. */
const NOT_DRIVEN = /Apple-(TV|Vision)/;

/** The systems and the families of model that are driven. */
const SYSTEMS = new Set(['iOS', 'watchOS']);
const FAMILIES = new Set(['iPhone', 'iPad', 'Apple Watch']);

/** Where no runtime can make a simulator, and what to do. */
export const NO_RUNTIME = {
  said: 'No iOS runtime is installed',
  unusable: 'No iOS runtime can be used: %@',
  fix: 'Xcode, Settings, Components: get iOS, then try again',
};

/** A runtime's id as people name it: iOS 27.2, for a runtime of one model's own too (iOS-27-2-iPhone19-4). */
const runtimeName = (runtime: string) => {
  const m = /SimRuntime\.([A-Za-z]+)((?:-\d+)+)/.exec(runtime);
  return m?.[1] && m[2] ? `${m[1]} ${m[2].slice(1).replaceAll('-', '.')}` : runtime;
};

/** A version as CoreSimulator packs it, to compare with a device type's bounds: 27.0 is 27 << 16. */
const packed = (version: string) => {
  const [major = 0, minor = 0, patch = 0] = version.split('.').map(Number);
  return major * 65536 + minor * 256 + patch;
};

/** An offer of Apple's as a system to make one of: what it downloads, from Apple, under no terms of its own. */
const offered = (o: Offer, models: string[]) => ({
  id: o.build,
  name: o.name,
  models,
  ...(LEAN_LISTS[Number(o.version.split('.')[0])] && { lean: true as const }),
  fetch: {
    parts: [`${o.name} Simulator Runtime (${o.build})`],
    bytes: o.bytes,
    disk: o.bytes,
    terms: '',
  },
});

/** A device type's id as people name it: the same words, with spaces. */
const typeName = (deviceType: string) =>
  deviceType.replace(/^.*SimDeviceType\./, '').replaceAll('-', ' ');

/** A simulator's model as Xcode names its device type. */
export async function modelOf(simctl: Simctl, udid: string) {
  const me = (await simctl.list()).find((d) => d.udid === udid);
  if (!me?.deviceType) return undefined;
  return (
    (await simctl.typeNames().catch(() => undefined))?.get(me.deviceType) ?? typeName(me.deviceType)
  );
}

/** This Mac's simulators. */
export class Simulators implements VirtualDevices {
  readonly kind = 'simulator';
  readonly platform = 'ios';

  constructor(
    private readonly simctl: Simctl,
    private readonly endRunner = (udid: string) => new IosRunnerLauncher(udid).killServing(),
    /** The runtimes Apple offers this Xcode, read over the network. */
    private readonly offers = appleOffers,
  ) {}

  /**
   * What can be made: each system with the models it runs, as most pairs fail, and none at all said as such.
   * `downloads`: the iOS runtimes Apple offers this Xcode that are not here first, each with its size, then those here
   * with theirs.
   */
  async catalog(downloads = false): Promise<VirtualCatalog> {
    const { devicetypes, runtimes } = JSON.parse(
      await this.simctl.exec(['list', 'devicetypes', 'runtimes', '-j']),
    ) as {
      devicetypes: {
        name: string;
        identifier: string;
        productFamily?: string;
        minRuntimeVersion?: number;
        maxRuntimeVersion?: number;
      }[];
      runtimes: {
        name: string;
        identifier: string;
        isAvailable?: boolean;
        availabilityError?: string;
        platform?: string;
        supportedDeviceTypes?: { identifier: string }[];
      }[];
    };
    const ios = runtimes.filter((r) => SYSTEMS.has(r.platform ?? ''));
    const [here, offers] = downloads
      ? await Promise.all([installedRuntimes(this.simctl), this.offers()])
      : [[], undefined];
    const systems = ios
      .filter((r) => r.isAvailable !== false)
      .map((r) => {
        const bytes = here.find((h) => h.runtimeIdentifier === r.identifier)?.sizeBytes;
        return {
          id: r.identifier,
          name: r.name,
          ...(r.supportedDeviceTypes && {
            models: r.supportedDeviceTypes.map((t) => t.identifier),
          }),
          ...(bytes !== undefined && { bytes }),
          ...(leanListOf(r.identifier) && { lean: true as const }),
        };
      });
    const types = devicetypes.filter((t) => FAMILIES.has(t.productFamily ?? ''));
    // the models a runtime not here will run, by each model's bounds, as it lists none before it is here
    const runs = (version: string) =>
      types
        .filter(
          (t) =>
            (t.minRuntimeVersion ?? 0) <= packed(version) &&
            packed(version) <= (t.maxRuntimeVersion ?? Infinity),
        )
        .map((t) => t.identifier);
    const toGet = (offers?.offers ?? [])
      .filter((o) => !here.some((h) => h.version === o.version))
      .map((o) => offered(o, runs(o.version)));
    if (!systems.length && !toGet.length)
      throw new DeviceError(
        'UNSUPPORTED',
        ios[0]?.availabilityError
          ? NO_RUNTIME.unusable.replace('%@', ios[0].availabilityError)
          : NO_RUNTIME.said,
        NO_RUNTIME.fix,
      );
    return {
      models: types.map((t) => ({ id: t.identifier, name: t.name })),
      systems: [...toGet, ...systems],
      features: LEAN_FEATURES,
      ...(offers && { free: await freeAt(homedir()) }),
      ...(offers?.unread && { unread: `Apple's list of simulator runtimes: ${offers.unread}` }),
    };
  }

  /** An iOS runtime Apple offers this Xcode, by its build; its id once it is here. */
  private async download(build: string) {
    const offer = (await this.offers()).offers.find((o) => o.build === build);
    if (!offer)
      throw new DeviceError('NOT_FOUND', `Apple offers this Xcode no iOS runtime ${build}`);
    return downloadRuntime(this.simctl, offer);
  }

  async fetchSystem(id: string) {
    await this.download(id);
  }

  removedBy(id: string) {
    return `xcrun simctl delete ${id}`;
  }

  /** A runtime not here, by an offer's build, is downloaded first where the person said yes to it (`fetch`). */
  async create({ name, model, system, fetch, full, keep }: NewDevice) {
    const asFull = full ?? process.env.APPDYNO_FULL_SIMULATORS === '1';
    const kept = asFull ? [] : keptAsMade('simulator', keep);
    // a name it does not have is refused before anything is downloaded or made
    leanTurns('simulator', { keep: kept });
    const offeredBuild = system && !system.startsWith('com.apple.');
    if (offeredBuild && !fetch)
      throw new DeviceError(
        'PERMISSION_REQUIRED',
        `making it downloads the iOS runtime ${system} from Apple first, which a person agrees to: nothing was downloaded`,
        'ask the person',
      );
    const runtime = offeredBuild
      ? await this.download(system)
      : system || (await this.simctl.runtimeFor(model));
    const made = name || typeName(model);
    const id = (await this.simctl.exec(['create', made, model, runtime])).trim();
    if (!asFull)
      noteInAnswer(await this.madeLean({ udid: id, name: made, state: 'Shutdown', runtime }, kept));
    return id;
  }

  /**
   * One just made, lean before its first boot: launchd reads the jobs its store turns off as it boots, the first time
   * too, so it costs no boot of its own. One that could not be made lean says so, and stands, full.
   */
  private async madeLean(sim: Simulator, keep: readonly string[]) {
    const how = `appdyno simulator lean ${sim.udid} --undo turns them on`;
    try {
      const { list, off, runtime } = await setLean(this.simctl, sim, { keep });
      if (!list) return `made full: ${runtime} has no lean list here`;
      if (!off.length) return 'made full: every feature is kept on';
      const but = keep.length ? ` but for ${keep.join(', ')}` : '';
      const widgets = keep.includes('widgets') ? '' : ', its widgets and Live Activities with them';
      return `made lean${but}: ${String(off.length)} services a test device does not use are off${widgets} (${how})`;
    } catch (e) {
      return `made full: ${e instanceof Error ? e.message : String(e)}`;
    }
  }

  /**
   * A clone of the simulator `from`, shut down, in the default set: one in a set of its own is out of reach, as
   * xcodebuild's `-destination` and the helpers and live window find a simulator in the default set alone. A clone
   * shares its disk with `from` until it changes, and may grow to `from`'s size: the disk must hold that.
   */
  async copy(from: string, name: string) {
    const base = join(DEVICES(), assertUdid(from));
    const { stdout } = await run('du', ['-sk', base], { timeout: 120_000 });
    const needs = Number(stdout.split('\t')[0]) * 1024;
    const { bavail, bsize } = statfsSync(DEVICES());
    if (needs > bavail * bsize)
      throw new DeviceError(
        'UNSUPPORTED',
        `a clone of ${from} may grow to its ${gb(needs)}, and this disk has ${gb(bavail * bsize)} free`,
        'free some disk first',
      );
    const id = assertUdid((await this.simctl.exec(['clone', from, name], 120_000)).trim());
    // as lean as `from`: launchd keeps what is off apart from the simulator's folder, which is all a clone copies
    copyStore(from, id);
    // its own apps, not its base's, from its first boot on
    forgetApps(join(DEVICES(), id));
    return id;
  }

  /**
   * A clone, booted, running its own apps: one that lists them in its base's folder, as a clone made with its base's
   * records did through every boot, is shut down, its records forgotten, and booted again, and answers true.
   */
  async settled(id: string) {
    const udid = assertUdid(id);
    const list = () => listedApps(this.simctl, udid);
    if ((await appsElsewhere(list, udid)).length === 0) return false;
    await this.shutdown(udid);
    forgetApps(join(DEVICES(), udid));
    await this.boot(udid);
    await appsElsewhere(list, udid, true);
    return true;
  }

  private async simulator(id: string) {
    const found = (await this.simctl.listNow()).find((s) => s.udid === id);
    if (!found) throw new DeviceError('NOT_FOUND', `no simulator ${id} on this Mac`);
    return found;
  }

  async features(id: string) {
    return simulatorFeatures(this.simctl, await this.simulator(id));
  }

  async setFeatures(id: string, ask: LeanAsk) {
    await setLean(this.simctl, await this.simulator(id), ask);
    return this.features(id);
  }

  async remove(id: string) {
    await this.simctl.exec(['delete', assertUdid(id)], 120_000);
    forgetLaunchd(id);
  }

  async startable(): Promise<Startable[]> {
    const driven = (await this.simctl.list()).filter((d) => !NOT_DRIVEN.test(d.deviceType ?? ''));
    const names = await this.simctl.typeNames().catch(() => new Map<string, string>());
    return driven.map((d) => {
      const made = madeAt(d.udid);
      return {
        id: d.udid,
        name: `${d.name} (${runtimeName(d.runtime)})`,
        state: d.state === 'Booted' ? 'running' : 'stopped',
        ...(d.state === 'Booted' && { serial: d.udid }),
        ...(d.deviceType && { model: names.get(d.deviceType) ?? typeName(d.deviceType) }),
        // for the hub's room, which offers to start the one made last of those made lean
        ...(isLean(d.udid, d.runtime) && { lean: true as const }),
        ...(made !== undefined && { made }),
      };
    });
  }

  async boot(id: string) {
    if (!SIMULATOR_ID.test(id))
      throw new DeviceError('INVALID_ARGUMENT', `not a simulator id: ${id}`);
    await this.simctl.boot(id);
    const note = await memoryNote(this.simctl, id);
    if (note) noteInAnswer(note);
    return id;
  }

  /**
   * Its runner ends first, whoever started it: one alive as its simulator shut down booted it again 1 to 3 s later, and
   * shut it down once more about 30 s after, so a boot just after it answered up and the simulator was off again.
   */
  async shutdown(id: string) {
    await this.endRunner(id);
    await this.simctl.shutdown(id);
  }
}
