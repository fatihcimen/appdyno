import type { Platform } from '@appdyno/protocol';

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
   * downloaded before one is made of it.
   */
  systems: { id: string; name: string; models?: string[]; fetch?: Download }[];
};

/** `fetch`: the person said yes to the system's `fetch`, which is downloaded only then. */
export type NewDevice = { name: string; model: string; system: string; fetch?: boolean };

/** Starting and stopping the virtual devices of a driver. */
export type VirtualDevices = {
  readonly kind: 'simulator' | 'emulator';
  readonly platform: Platform;
  startable(): Promise<Startable[]>;
  /** Starts it and answers its serial once it can be driven; `serial`: the one it ran as, taken again where it is free. */
  boot(id: string, serial?: string): Promise<string>;
  shutdown(id: string): Promise<void>;
  /** What can be made; none where the tools that make one are missing, and a refusal where nothing can be. */
  catalog?(): Promise<VirtualCatalog | undefined>;
  /** Makes one and answers its id; with no `system` on the newest that runs the model, where a driver can tell. */
  create?(device: NewDevice): Promise<string>;
  /** What a person runs to remove one that was made: there is no tool for it here. */
  removedBy?(id: string): string;
  /**
   * A device like `from`, for appdyno's pool, named `name` where the driver names it: its id, to boot. A simulator's
   * clone carries the apps installed on `from`; an emulator's is an instance of the AVD that keeps nothing, running.
   */
  copy?(from: string, name: string): Promise<string>;
  /** Deletes a copy, shut down: one that is gone with its last run has nothing to delete. */
  remove?(id: string): Promise<void>;
};
