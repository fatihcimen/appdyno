import { statfs } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Platform } from '@appdyno/protocol';
import type { DeviceFeatures, LeanAsk, LeanFeature } from './lean.js';

/** A simulator or emulator that can be started, whatever its state. */
export type Startable = {
  id: string;
  name: string;
  state: 'running' | 'stopped';
  serial?: string;
  /** The hardware it stands for, as people name it. */
  model?: string;
  /** Once stopped, this Mac's tools could not start it again: an emulator of another SDK or AVD folder. */
  bootable?: false;
  /** Lean: services a test device does not use are off in it. */
  lean?: true;
  /** When it was made, in ms since 1970, by its folder on this Mac: the newest is the one a person made last. */
  made?: number;
};

/**
 * What making one downloads first, which a person agrees to, with its terms: each part, how many bytes come, and how
 * many the disk needs while they are unpacked.
 */
export type Download = { parts: string[]; bytes: number; disk: number; terms: string };

/** What a new virtual device is made from, by the ids a driver's own tools take. */
export type VirtualCatalog = {
  models: { id: string; name: string }[];
  /**
   * `models`: the ids of the models it runs, where its driver can tell; any model where it cannot. `fetch`: what is
   * downloaded before one is made of it. `bytes`: what one here takes on this Mac's disk. `lean`: one made of it may be
   * lean, with the services a test device does not use off.
   */
  systems: {
    id: string;
    name: string;
    models?: string[];
    fetch?: Download;
    bytes?: number;
    lean?: true;
  }[];
  /** What one of a system that says `lean` may have off, each to be kept on by its name. */
  features?: readonly LeanFeature[];
  /** The bytes free on the disk the systems are kept on, where the driver read them. */
  free?: number;
  /** Why the systems to download are not all listed: a list that could not be read, as offline. */
  unread?: string;
};

/** What a large download leaves free on its disk beside it, at the most: a Mac left with less fails its builds. */
export const KEPT_FREE = 5e9;

/** Whether `free` bytes hold a download that takes `need`, leaving its own size again free, and 5 GB for a larger one. */
export const roomFor = (need: number, free: number) => free - need >= Math.min(KEPT_FREE, need);

/** The bytes free on the disk of `dir`, or of the nearest folder above it, where it is not made yet. */
export async function freeAt(dir: string): Promise<number> {
  try {
    const { bavail, bsize } = await statfs(dir);
    return bavail * bsize;
  } catch (e) {
    if (dirname(dir) === dir) throw e;
    return freeAt(dirname(dir));
  }
}

/**
 * `fetch`: the person said yes to the system's `fetch`, which is downloaded only then. `full`: a simulator with every
 * service on, where one is made lean otherwise; `keep`: the features that stay on where it is made lean.
 */
export type NewDevice = {
  name: string;
  model: string;
  system: string;
  fetch?: boolean;
  full?: boolean;
  keep?: readonly string[];
};

/** Starting and stopping the virtual devices of a driver. */
export type VirtualDevices = {
  readonly kind: 'simulator' | 'emulator';
  readonly platform: Platform;
  startable(): Promise<Startable[]>;
  /** Starts it and answers its serial once it can be driven; `serial`: the one it ran as, taken again where it is free. */
  boot(id: string, serial?: string): Promise<string>;
  shutdown(id: string): Promise<void>;
  /**
   * What can be made; none where the tools that make one are missing, and a refusal where nothing can be. `downloads`:
   * with the systems that can be downloaded, as their makers list them over the network; else those here alone.
   */
  catalog?(downloads?: boolean): Promise<VirtualCatalog | undefined>;
  /** Downloads one of the catalog's systems by its id, how far along told as it comes, and makes no device of it. */
  fetchSystem?(id: string): Promise<void>;
  /** Makes one and answers its id; with no `system` on the newest that runs the model, where a driver can tell. */
  create?(device: NewDevice): Promise<string>;
  /** What one device may have off, and how each stands on it, read from the device. */
  features?(id: string): Promise<DeviceFeatures>;
  /** Turns them on and off as asked, a person's own device too, never by itself; answers how each stands then. */
  setFeatures?(id: string, ask: LeanAsk): Promise<DeviceFeatures>;
  /** What a person runs to remove one that was made: there is no tool for it here. */
  removedBy?(id: string): string;
  /**
   * A device like `from`, for appdyno's pool, named `name` where the driver names it: its id, to boot. A simulator's
   * clone carries the apps installed on `from`; an emulator's is an instance of the AVD that keeps nothing, running.
   */
  copy?(from: string, name: string): Promise<string>;
  /**
   * Makes a copy, booted, run its own apps where it does not, and answers whether it had to: a simulator's clone made
   * with its base's records of the apps runs each from the base's folder and keeps its data there, through every boot.
   * Refused where it cannot, naming what is still elsewhere.
   */
  settled?(id: string): Promise<boolean>;
  /** Deletes a copy, shut down: one that is gone with its last run has nothing to delete. */
  remove?(id: string): Promise<void>;
};
