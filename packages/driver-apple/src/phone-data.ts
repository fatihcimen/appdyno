import { lstatSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { dataPath, run, type AppData, type DataEntry } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { prefsOfPlist } from './apple-prefs.js';
import type { Devicectl } from './devicectl.js';
import { groupApps, isGroup } from './phone-group.js';
import { assertBundle } from './simctl.js';

const DATA_MS = 600_000;

/** Why an iPhone's preferences are read and not written. */
export const PHONE_PREFS =
  "an iPhone's preferences daemon keeps an app's preferences in memory and writes them back over a file put in their place: on an iPhone they are read, and set in the app itself or on a simulator";
const PREFS = 'Library/Preferences';

/** A file as `devicectl device info files` lists it (Xcode 27), its path from the folder asked for. */
type Listed = {
  relativePath?: string;
  metadata?: { size?: number };
  resources?: { isDirectory?: boolean };
};

/** A preferences plist by its domain, as a caller gives it. */
const plistOf = (name: string) => {
  const bare = name.replace(/\.plist$/, '');
  if (!/^[\w.-]+$/.test(bare))
    throw new DeviceError('INVALID_ARGUMENT', `not a preferences domain: ${name}`);
  return `${PREFS}/${bare}.plist`;
};

/** A folder of this Mac's for what is copied off the phone, gone after `use`. */
async function inFolder<T>(use: (dir: string) => Promise<T>) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-phone-data-'));
  try {
    return await use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * An iPhone app's data, by `devicectl`, which opens the container of an app signed for development alone; an App Group's
 * for an app in it. Its preferences are read from their files, which the daemon that holds them writes within seconds of
 * a change.
 */
export class PhoneData implements AppData {
  /** A suite named after the app, or after its group, as `UserDefaults` keeps the standard one. */
  readonly ownPrefs = (app: string) => app;

  constructor(private readonly ctl: Devicectl) {}

  private on(app: string) {
    return [
      '--device',
      this.ctl.udid,
      '--domain-type',
      isGroup(app) ? 'appGroupDataContainer' : 'appDataContainer',
      '--domain-identifier',
      assertBundle(app),
    ];
  }

  async files(app: string, path: string) {
    const from = dataPath(path);
    if (isGroup(app)) await groupApps(this.ctl, app);
    const j = await this.ctl.json(
      ['device', 'info', 'files', ...this.on(app), ...(from ? ['--subdirectory', from] : [])],
      DATA_MS,
    );
    const listed = (j.result as { files?: Listed[] } | undefined)?.files ?? [];
    return listed.flatMap((f): DataEntry[] => {
      const rel = dataPath(f.relativePath);
      if (!rel) return [];
      const at = from ? `${from}/${rel}` : rel;
      const folder = f.resources?.isDirectory === true;
      return [
        folder ? { path: at, size: 0, folder: true } : { path: at, size: f.metadata?.size ?? 0 },
      ];
    });
  }

  async copyOut(app: string, paths: string[], to: string) {
    for (const p of paths.map(dataPath)) {
      mkdirSync(dirname(join(to, p)), { recursive: true });
      await this.ctl.json(
        ['device', 'copy', 'from', ...this.on(app), '--source', p, '--destination', join(to, p)],
        DATA_MS,
      );
    }
  }

  async copyIn(app: string, from: string, path: string) {
    await this.ctl.json(
      ['device', 'copy', 'to', ...this.on(app), '--source', from, '--destination', dataPath(path)],
      DATA_MS,
    );
  }

  /** Each plist read on this Mac, as XML. */
  private read(app: string, plists: string[]) {
    return inFolder(async (dir) => {
      await this.copyOut(app, plists, dir);
      const files = [];
      for (const p of plists) {
        // the app wrote what was copied: a link among it would have a file of this Mac read as its preferences
        if (!lstatSync(join(dir, p)).isFile())
          throw new DeviceError(
            'INVALID_ARGUMENT',
            `${p} is no file of the app's data but a link or a folder: only a file is read`,
          );
        const { stdout } = await run('plutil', ['-convert', 'xml1', '-o', '-', join(dir, p)]);
        files.push({
          name: p.slice(PREFS.length + 1, -'.plist'.length),
          prefs: prefsOfPlist(stdout),
        });
      }
      return files;
    });
  }

  async prefs(app: string, name?: string) {
    const plists = name
      ? [plistOf(name)]
      : (await this.files(app, PREFS))
          .filter((f) => !f.folder && f.path.endsWith('.plist'))
          .map((f) => f.path);
    return { files: await this.read(app, plists), unread: [] };
  }

  /**
   * Seen on an iPhone 13 Pro Max on iOS 27.2: a plist copied in with the app stopped is written over from the daemon's
   * memory at the app's next start, so the write would read back and then be lost.
   */
  setPref(): Promise<void> {
    return Promise.reject(new DeviceError('UNSUPPORTED', PHONE_PREFS));
  }
}
