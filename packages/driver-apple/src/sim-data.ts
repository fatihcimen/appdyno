import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dataPath, run, type AppData, type DataEntry, type Pref } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { prefsOfPlist } from './apple-prefs.js';
import { readBplist } from './bplist.js';
import { isGroup } from './phone-group.js';
import { assertBundle, type Simctl } from './simctl.js';

/** The data container of an installed app, on this Mac. */
export async function dataContainer(simctl: Simctl, udid: string, app: string) {
  const data = (await simctl.exec(['get_app_container', udid, assertBundle(app), 'data'])).trim();
  if (!data.includes(`/Devices/${udid}/`))
    throw new DeviceError('INTERNAL', `unexpected data container: ${data}`);
  return data;
}

/** What `simctl listapps` says of each app, by its id. */
export type ListedApp = {
  ApplicationType?: string;
  CFBundleDisplayName?: string;
  CFBundleName?: string;
  CFBundleShortVersionString?: string;
  CFBundleVersion?: string;
  GroupContainers?: Record<string, string>;
  /** The app's bundle on this Mac. */
  Path?: string;
};

const ICON_KEYS = ['CFBundleIcons', 'CFBundleIcons~ipad', 'CFBundleIconFiles', 'CFBundleIconFile'];

/**
 * A system app a person cannot open: its bundle names no icon, so it is on no home screen and in no App Library, as
 * SpringBoard, a wallpaper's poster or an intent's host are; or its icon is hidden until asked for, as Xcode's previews.
 */
export function unopenable(a: ListedApp) {
  if (a.ApplicationType !== 'System' || !a.Path) return false;
  try {
    const info = readBplist(readFileSync(join(a.Path, 'Info.plist'))) as Record<string, unknown>;
    return !ICON_KEYS.some((k) => k in info) || info.SBIconVisibilityDefaultVisible === false;
  } catch {
    // a plist written as text, or none: listed, as nothing says a person cannot open it
    return false;
  }
}

/** The simulator's apps as `simctl listapps` lists them, its plist read as JSON. */
export async function listedApps(simctl: Simctl, udid: string) {
  const plist = await simctl.exec(['listapps', udid]);
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-apps-'));
  try {
    const file = join(dir, 'apps.plist');
    writeFileSync(file, plist);
    const { stdout } = await run('plutil', ['-convert', 'json', '-o', '-', file], {
      maxBuffer: 64 * 1024 * 1024,
    });
    return JSON.parse(stdout) as Record<string, ListedApp>;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Each file and folder under `dir`, by its path from `top`: a link is listed as itself, never followed. */
export function filesUnder(top: string, dir: string): DataEntry[] {
  const out: DataEntry[] = [];
  const walk = (rel: string) => {
    let names: string[];
    try {
      names = readdirSync(join(top, rel));
    } catch {
      return;
    }
    for (const name of names.sort()) {
      const path = rel ? `${rel}/${name}` : name;
      let st;
      try {
        st = lstatSync(join(top, path));
      } catch {
        // a running app removed it since the folder was read
        continue;
      }
      out.push(st.isDirectory() ? { path, size: 0, folder: true } : { path, size: st.size });
      if (st.isDirectory()) walk(path);
    }
  };
  walk(dir);
  return out;
}

/**
 * A place in an app's container by a caller's path, refused where a link in the container leads out of it: the app
 * makes its links, and the container is a folder of this Mac, with this Mac's own files past it.
 */
function placed(top: string, path: string) {
  const at = join(top, path);
  if (!existsSync(top)) return at;
  // what is not there yet is under the nearest that is, a link that leads nowhere among them
  const there = (p: string) => {
    try {
      lstatSync(p);
      return true;
    } catch {
      return false;
    }
  };
  let near = at;
  while (!there(near)) near = dirname(near);
  let from = '..';
  try {
    from = relative(realpathSync(top), realpathSync(near));
  } catch {
    // a link to nothing leads out too: a file written by it lands where it says
  }
  if (from === '..' || from.startsWith(`..${sep}`))
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `${path} is reached by a link that leads out of the app's data: only what is in it is read or written`,
    );
  return at;
}

/** A preferences plist by its name, as `defaults` takes a file: its whole path, with no extension. */
const prefsAt = (top: string, name: string) => join(top, 'Library', 'Preferences', name);

/** The name of a preferences file, as a caller gives it: a domain, with no folder in it. */
const prefsName = (name: string) => {
  if (!/^[\w.-]+$/.test(name))
    throw new DeviceError('INVALID_ARGUMENT', `not a preferences domain: ${name}`);
  return name.replace(/\.plist$/, '');
};

const DEFAULTS_TYPES: Partial<Record<Pref['type'], string>> = {
  string: '-string',
  int: '-integer',
  long: '-integer',
  float: '-float',
  bool: '-bool',
};

/**
 * A simulator's app data, in its container on this Mac. Preferences are read and written through the simulator's own
 * `defaults`, which asks the preferences daemon that holds them: the plist on disk lags a write by the app.
 */
export class SimulatorData implements AppData {
  /** A suite named after the app, or after its group, as `UserDefaults` keeps the standard one. */
  readonly ownPrefs = (app: string) => app;

  constructor(
    private readonly simctl: Simctl,
    private readonly udid: string,
  ) {}

  /** An App Group's container, by the apps the simulator lists in it, and those apps. */
  private async group(group: string) {
    const all = await listedApps(this.simctl, this.udid);
    const apps = Object.keys(all).filter((id) => all[id]?.GroupContainers?.[group]);
    const url = apps.map((id) => all[id]?.GroupContainers?.[group]).find(Boolean);
    if (!url)
      throw new DeviceError(
        'NOT_FOUND',
        `no app on this simulator is in the App Group ${group}: its entitlements name the groups it is in`,
      );
    return { path: fileURLToPath(url), apps };
  }

  async groups(app: string) {
    if (isGroup(app)) return [];
    return Object.keys((await listedApps(this.simctl, this.udid))[app]?.GroupContainers ?? {});
  }

  async local(app: string) {
    return isGroup(app) ? (await this.group(app)).path : dataContainer(this.simctl, this.udid, app);
  }

  async files(app: string, path: string) {
    const top = await this.local(app);
    placed(top, dataPath(path));
    return filesUnder(top, dataPath(path));
  }

  async copyOut(app: string, paths: string[], to: string) {
    const top = await this.local(app);
    for (const p of paths.map(dataPath)) {
      mkdirSync(dirname(join(to, p)), { recursive: true });
      cpSync(placed(top, p), join(to, p), { recursive: true, verbatimSymlinks: true });
    }
  }

  async copyIn(app: string, from: string, path: string) {
    const to = placed(await this.local(app), dataPath(path));
    mkdirSync(dirname(to), { recursive: true });
    cpSync(from, to);
  }

  /** The simulator's own `defaults`, by a verb and what it takes. */
  private defaults(verb: string, ...args: string[]) {
    return this.simctl.exec(['spawn', this.udid, 'defaults', verb, ...args]);
  }

  async prefs(app: string, name?: string) {
    const top = await this.local(app);
    const dir = join(top, 'Library', 'Preferences');
    // the app's own domain is read where its plist is not written yet, as the daemon may hold it alone
    const names = name
      ? [prefsName(name)]
      : [
          ...new Set([
            this.ownPrefs(app),
            ...(existsSync(dir)
              ? readdirSync(dir)
                  .filter((f) => f.endsWith('.plist'))
                  .map((f) => f.slice(0, -'.plist'.length))
              : []),
          ]),
        ];
    const files = [];
    for (const n of names) {
      const xml = await this.defaults('export', prefsAt(top, n), '-').catch(() => '');
      files.push({ name: n, prefs: xml ? prefsOfPlist(xml) : [] });
    }
    return { files, unread: [] };
  }

  async setPref(app: string, name: string, key: string, value?: Omit<Pref, 'key'>) {
    const top = await this.local(app);
    // its apps hold the suite in memory, as an app holds its own
    for (const a of isGroup(app) ? (await this.group(app)).apps : [app])
      await this.simctl.terminate(this.udid, a);
    const at = prefsAt(top, prefsName(name));
    if (!value) {
      await this.defaults('delete', at, key);
      return;
    }
    const as = DEFAULTS_TYPES[value.type];
    if (!as) throw new DeviceError('INVALID_ARGUMENT', `a ${value.type} is set by the app`);
    await this.defaults('write', at, key, as, value.value);
  }
}
