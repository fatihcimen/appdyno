import { statfsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { run, type NewDevice, type Startable, type VirtualDevices } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { IosRunnerLauncher } from './runner.js';
import { assertUdid, type Simctl } from './simctl.js';

const SIMULATOR_ID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;

/** The default set's simulators, each a folder by its id. */
const DEVICES = () => join(homedir(), 'Library/Developer/CoreSimulator/Devices');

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
  ) {}

  /** What can be made: each system with the models it runs, as most pairs fail, and none at all said as such. */
  async catalog() {
    const { devicetypes, runtimes } = JSON.parse(
      await this.simctl.exec(['list', 'devicetypes', 'runtimes', '-j']),
    ) as {
      devicetypes: { name: string; identifier: string; productFamily?: string }[];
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
    const systems = ios
      .filter((r) => r.isAvailable !== false)
      .map((r) => ({
        id: r.identifier,
        name: r.name,
        ...(r.supportedDeviceTypes && { models: r.supportedDeviceTypes.map((t) => t.identifier) }),
      }));
    if (!systems.length)
      throw new DeviceError(
        'UNSUPPORTED',
        ios[0]?.availabilityError
          ? NO_RUNTIME.unusable.replace('%@', ios[0].availabilityError)
          : NO_RUNTIME.said,
        NO_RUNTIME.fix,
      );
    return {
      models: devicetypes
        .filter((t) => FAMILIES.has(t.productFamily ?? ''))
        .map((t) => ({ id: t.identifier, name: t.name })),
      systems,
    };
  }

  removedBy(id: string) {
    return `xcrun simctl delete ${id}`;
  }

  async create({ name, model, system }: NewDevice) {
    const runtime = system || (await this.simctl.runtimeFor(model));
    return (await this.simctl.exec(['create', name || typeName(model), model, runtime])).trim();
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
    return (await this.simctl.exec(['clone', from, name], 120_000)).trim();
  }

  async remove(id: string) {
    await this.simctl.exec(['delete', assertUdid(id)], 120_000);
  }

  async startable(): Promise<Startable[]> {
    const driven = (await this.simctl.list()).filter((d) => !NOT_DRIVEN.test(d.deviceType ?? ''));
    const names = await this.simctl.typeNames().catch(() => new Map<string, string>());
    return driven.map((d) => ({
      id: d.udid,
      name: `${d.name} (${runtimeName(d.runtime)})`,
      state: d.state === 'Booted' ? 'running' : 'stopped',
      ...(d.state === 'Booted' && { serial: d.udid }),
      ...(d.deviceType && { model: names.get(d.deviceType) ?? typeName(d.deviceType) }),
    }));
  }

  async boot(id: string) {
    if (!SIMULATOR_ID.test(id))
      throw new DeviceError('INVALID_ARGUMENT', `not a simulator id: ${id}`);
    await this.simctl.boot(id);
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
