import type {
  CrashesAnswer,
  CrashesQuery,
  DebugSource,
  LogsAnswer,
  LogsQuery,
  PassiveSource,
} from '@appdyno/core';
import type { SettingsLinks } from './settings-pages.js';

/** What differs between a simulator and a phone: whether it is up, app lifecycle, links, location. */
export type IosDeviceOps = {
  /** Up and usable (a simulator booted, a phone connected); asked only before a new runner starts. */
  up(): Promise<boolean>;
  launch(bundle: string): Promise<void>;
  terminate(bundle: string): Promise<void>;
  openUrl(url: string, bundle?: string): Promise<void>;
  setLocation(lat: number, lon: number): Promise<void>;
  clearLocation(): Promise<void>;
  /** A link to an app first asks "Open in …?" (the simulator does, a link given to the app does not). */
  linkPrompt: boolean;
  /** The device, for messages. */
  name: string;
  /** The process id of a running app (for the trace tool). */
  pid(bundle: string): Promise<number>;
  /** Settings' pages this device has a link to, and how a private link gets there. */
  settingsLinks: SettingsLinks;
  openSettings(link: string): Promise<void>;
  logs(q: LogsQuery): Promise<LogsAnswer>;
  crashes(q: CrashesQuery): Promise<CrashesAnswer>;
  /** What is read with nothing of this tool's on the device, where this kind of device has a way. */
  passive?: PassiveSource;
  /** Xcode's debugger on a running app. */
  debug?: DebugSource;
};

/**
 * A device's turn, which its runner alone reads and makes: `start` brings the runner up, `now` reads the turn where it
 * is up and nothing where it is not, and `set` turns it.
 */
export type RunnerTurn = {
  start(): Promise<void>;
  now(): Promise<number | undefined>;
  set(rotation: 0 | 1 | 2 | 3): Promise<void>;
};
