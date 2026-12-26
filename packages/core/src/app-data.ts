import { DeviceError } from '@appdyno/protocol';

/** A file or a folder of an app's data, by its path from the top of the container, `/` between its folders. */
export type DataEntry = { path: string; size: number; folder?: true };

/** What a preference is, as the platform keeps it: Android's `set` is of strings, iOS's `array` and `dict` are JSON. */
export const PREF_TYPES = [
  'string',
  'int',
  'long',
  'float',
  'bool',
  'date',
  'data',
  'array',
  'dict',
  'set',
] as const;
export type PrefType = (typeof PREF_TYPES)[number];

/** One preference, its value as text. */
export type Pref = { key: string; type: PrefType; value: string };

/**
 * One preferences file and what it holds: an Android SharedPreferences file by its name, `settings` for
 * `shared_prefs/settings.xml`; an iOS domain, the app's own or a suite's, by its plist's name among its preferences.
 */
export type PrefsFile = { name: string; prefs: Pref[] };

/**
 * An app's data where the device opens it to this tool: a simulator's container, a debuggable Android app's, an iPhone
 * app's signed for development. `app` may be an App Group's id, `group.…`, on iOS.
 */
export type AppData = {
  /** The file a new key goes to where none is named, as iOS's own domain of the app; none: the only file there is. */
  ownPrefs?(app: string): string;
  /** An `int` is 32 bits and a `long` 64, as SharedPreferences keeps them; else an integer is 64 bits. */
  readonly longs?: boolean;
  /** Every file and folder under `path`, '' the top, with its size. */
  files(app: string, path: string): Promise<DataEntry[]>;
  /** The files at these paths copied into a folder of this Mac under the same paths, together where the device can. */
  copyOut(app: string, paths: string[], to: string): Promise<void>;
  /** A file of this Mac put at `path`, the app's own folders made where they are missing. */
  copyIn(app: string, from: string, path: string): Promise<void>;
  /** The preferences files, or the one named; and what the app keeps that is no file this reads, a line each. */
  prefs(app: string, name?: string): Promise<{ files: PrefsFile[]; unread: string[] }>;
  /** One key set, or with no value removed, with the app stopped first: its memory would write the old one back. */
  setPref(app: string, name: string, key: string, value?: Omit<Pref, 'key'>): Promise<void>;
  /** Where the container is on this Mac, a simulator's, which Finder can show. */
  local?(app: string): Promise<string>;
  /** The App Groups the app is in, whose containers `app` takes by their ids: none for a group. */
  groups?(app: string): Promise<string[]>;
};

/**
 * A path in an app's data as a caller gives it: from its top, no part of it `..`, with no leading or trailing `/`. What
 * reaches a device's shell or a folder of this Mac never leaves the container.
 */
export function dataPath(path: string | undefined) {
  const parts = (path ?? '').split('/').filter((p) => p !== '' && p !== '.');
  if (parts.some((p) => p === '..' || p.includes('\0')))
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `path is a place in the app's data, from its top, never above it: ${path ?? ''}`,
    );
  return parts.join('/');
}
