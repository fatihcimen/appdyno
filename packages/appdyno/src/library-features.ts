import { deviceFeatures as featuresOf } from '@appdyno/ops';
import { contextOf } from './allow.js';

/** One thing a light simulator or emulator goes without, and how it stands on a device. */
export type DeviceFeature = {
  /** Its short name, which `keep`, `on` and `off` take: `siri`, `widgets`, `sound`. */
  id: string;
  name: string;
  /** `part`: some of it is on and some off, as a person left it. */
  state: 'on' | 'off' | 'part';
  /** The device runs the other way still: this holds from its next start. */
  waits?: true;
  /** Why it is on though it was turned off: the device cannot start so as it is now. */
  why?: string;
  /** What does not work while it is off. */
  stops: string;
  /** What a device saves with it off, by appdyno's own measurements; `unmeasured`, where it was not measured by itself. */
  saves: 'memory' | 'unmeasured';
  measured?: string;
};

/** The features of one simulator or emulator, read from it. */
export type DeviceFeatures = {
  id: string;
  name: string;
  system?: string;
  running: boolean;
  features: DeviceFeature[];
  /** Why it can have none off. */
  why?: string;
};

/**
 * What to change: `keep`, every feature off but these; `on` and `off`, these alone; `undo`, every one on, as the device was
 * before it was made light.
 */
export type FeaturesAsked =
  | { keep: readonly string[] }
  | { on?: readonly string[]; off?: readonly string[] }
  | { undo: true };

async function read(device: string, asked?: FeaturesAsked): Promise<DeviceFeatures> {
  const ctx = contextOf({});
  try {
    return await featuresOf(ctx, device, asked);
  } finally {
    ctx.close();
  }
}

/**
 * The features of a simulator or an emulator, named by its id, its serial or its name, and how each stands on it, as
 * `appdyno simulator features --json` and `appdyno emulator features --json` give it.
 */
export function deviceFeatures(device: string): Promise<DeviceFeatures> {
  return read(device);
}

/**
 * Turns the features of a simulator or an emulator on or off, a person's own too, and answers how each stands then. One
 * that runs keeps what it runs with until its next start: `waits` says of which.
 */
export function setDeviceFeatures(device: string, asked: FeaturesAsked): Promise<DeviceFeatures> {
  return read(device, asked);
}
