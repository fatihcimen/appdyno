import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { readBplist } from './bplist.js';
import { LEAN_LISTS, type LeanList } from './lean-list.js';
import { assertUdid, type Simctl, type Simulator } from './simctl.js';

/**
 * Where launchd_sim keeps each simulator's own files on this Mac, by the simulator's id: the store of the jobs turned
 * off among them, read as the simulator boots and kept through its boots. A test points it at a folder of its own.
 */
export const launchdFiles = { folder: '/private/var/tmp' };

/** launchd's store of one simulator: true for a job turned off, false for one turned on again. */
type Store = Record<string, boolean>;

const folderOf = (udid: string) =>
  join(launchdFiles.folder, `com.apple.CoreSimulator.SimDevice.${assertUdid(udid)}`);
const storeOf = (udid: string) => join(folderOf(udid), 'disabled.plist');

/**
 * Why a simulator's launchd folder is not one to write in or read: the place is anyone's to write in, so the folder
 * must be a folder itself, never a link to one, this user's, and no one else's to write in.
 */
function notOurs(folder: string) {
  const at = lstatSync(folder);
  if (!at.isDirectory()) return `${folder} is ${at.isSymbolicLink() ? 'a link' : 'not a folder'}`;
  if (at.uid !== process.getuid?.()) return `${folder} is another user's`;
  if (at.mode & 0o022) return `${folder} is open to others to write in`;
  return undefined;
}

/** The folder, made where none is yet as launchd makes it, this user's alone; one that is not is refused, saying why. */
function ourFolder(udid: string) {
  const folder = folderOf(udid);
  try {
    mkdirSync(folder, { mode: 0o700 });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
  }
  const why = notOurs(folder);
  if (why)
    throw new DeviceError('UNSUPPORTED', `launchd's store not written: ${why}`, `delete ${folder}`);
  return folder;
}

/** A job's label in a launchd plist, XML or binary, as a runtime has both. */
function labelIn(file: Buffer) {
  if (file.toString('latin1', 0, 8) === 'bplist00') {
    const top = readBplist(file);
    const label =
      top && typeof top === 'object' && !Array.isArray(top) && !Buffer.isBuffer(top)
        ? top.Label
        : undefined;
    return typeof label === 'string' ? label : undefined;
  }
  return /<key>Label<\/key>\s*<string>([^<]+)<\/string>/.exec(file.toString('utf8'))?.[1];
}

/**
 * launchd's store, an XML property list as launchd writes it: none where nothing was ever turned off, or where its
 * folder is not this user's alone, as what is there then was not its launchd's.
 */
export function readStore(udid: string): Store {
  try {
    if (notOurs(folderOf(udid))) return {};
    const xml = readFileSync(storeOf(udid), 'utf8');
    return Object.fromEntries(
      [...xml.matchAll(/<key>([^<]+)<\/key>\s*<(true|false)\/>/g)].map((m): [string, boolean] => [
        m[1] ?? '',
        m[2] === 'true',
      ]),
    );
  } catch {
    return {};
  }
}

/**
 * Written as launchd writes it, whole: a new file of its own in the folder, renamed onto the store, so a simulator that
 * boots meanwhile reads the old store or the new, and nothing a link points at is written.
 */
function writeStore(udid: string, store: Store) {
  const file = join(ourFolder(udid), 'disabled.plist');
  const entries = Object.entries(store).map(
    ([job, isOff]) => `\t<key>${job}</key>\n\t<${String(isOff)}/>\n`,
  );
  const next = `${file}.${String(process.pid)}.appdyno`;
  writeFileSync(
    next,
    `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n${entries.join('')}</dict>\n</plist>\n`,
    { flag: 'wx', mode: 0o644 },
  );
  try {
    renameSync(next, file);
  } catch (e) {
    rmSync(next, { force: true });
    throw e;
  }
}

/** A copy of one simulator takes its store, as a clone is made of its folder alone and launchd's files are elsewhere. */
export function copyStore(from: string, to: string) {
  const store = readStore(from);
  if (Object.keys(store).length) writeStore(to, store);
}

/**
 * A simulator deleted leaves nothing of launchd's behind: `simctl delete` takes its folder of devices, not launchd's,
 * with its log and store. That simulator's folder alone, where it is a folder of this user's alone.
 */
export function forgetLaunchd(udid: string) {
  const folder = folderOf(udid);
  try {
    if (notOurs(folder)) return;
  } catch {
    // there was none
    return;
  }
  rmSync(folder, { recursive: true, force: true });
}

/** Each runtime's jobs, by its root: a runtime does not change while it is installed. */
const labels = new Map<string, Set<string>>();

/** The labels of a runtime's launchd jobs, read from its own folders of them; an older runtime has no LaunchAngels. */
export function labelsOf(root: string) {
  let known = labels.get(root);
  if (known) return known;
  known = new Set(
    ['LaunchDaemons', 'LaunchAgents', 'LaunchAngels'].flatMap((folder) => {
      const dir = join(root, 'System/Library', folder);
      if (!existsSync(dir)) return [];
      return readdirSync(dir)
        .filter((f) => f.endsWith('.plist'))
        .flatMap((f) => labelIn(readFileSync(join(dir, f))) ?? []);
    }),
  );
  labels.set(root, known);
  return known;
}

/** The list for a runtime, by the major version its id names: iOS-27-2, and iOS-27-2-iPhone19-4 of one model. */
export const leanListOf = (runtime: string): LeanList | undefined =>
  LEAN_LISTS[Number(/SimRuntime\.iOS-(\d+)-/.exec(runtime)?.[1])];

const jobsOf = (list: LeanList) => list.off.flatMap((g) => g.jobs);

/**
 * Whether a simulator is lean, by launchd's own store: the jobs of its runtime's list that the store names are all off,
 * and it names one at least. A job its runtime lacks is never written, and one turned on again is kept as on.
 */
export function isLean(udid: string, runtime: string) {
  const list = leanListOf(runtime);
  if (!list) return false;
  const store = readStore(udid);
  const named = jobsOf(list).filter((j) => j in store);
  return named.length > 0 && named.every((j) => store[j]);
}

/** A runtime as simctl lists it: its name as people say it, and its root, where its jobs are. */
type Runtime = { identifier: string; name: string; runtimeRoot?: string };

async function runtimeNamed(simctl: Simctl, id: string): Promise<Runtime> {
  const { runtimes } = JSON.parse(await simctl.exec(['list', 'runtimes', '-j'])) as {
    runtimes: Runtime[];
  };
  const found = runtimes.find((r) => r.identifier === id);
  if (!found) throw new DeviceError('NOT_FOUND', `no runtime ${id} on this Mac`);
  return found;
}

/** What the list did to one simulator: the jobs it turned off or on, and those of the list its runtime lacks. */
export type LeanChange = {
  runtime: string;
  /** None where the runtime has no list, and nothing was done. */
  list?: LeanList;
  changed: string[];
  /** What an earlier appdyno's list had off on it and this one keeps on, turned on again with either. */
  back: string[];
  lacks: string[];
  /** It was running: what changed takes hold as it boots next. */
  booted: boolean;
};

/**
 * Turns the list's jobs off on one simulator, or on again (`undo`), and those alone, with what an earlier list had off:
 * its own word that it was lean is a job of the list off already, as without one what is off is a person's choice. One
 * shut down has its store written, which launchd reads as it boots, a first boot too; a booted one is told by its own
 * launchctl, which keeps the store.
 */
export async function setLean(simctl: Simctl, sim: Simulator, undo = false): Promise<LeanChange> {
  const runtime = await runtimeNamed(simctl, sim.runtime);
  const list = leanListOf(sim.runtime);
  const booted = sim.state === 'Booted';
  const none = { runtime: runtime.name, changed: [], back: [], lacks: [], booted };
  if (!list) return none;
  const here = runtime.runtimeRoot ? labelsOf(runtime.runtimeRoot) : undefined;
  const all = jobsOf(list);
  const jobs = here ? all.filter((j) => here.has(j)) : all;
  const store = readStore(sim.udid);
  const changed = jobs.filter((j) => (store[j] ?? false) === undo);
  const wasLean = all.some((j) => store[j]);
  const back = list.kept.flatMap((k) => (k.wasOff && wasLean && store[k.job] ? [k.job] : []));
  const next: Store = Object.fromEntries([
    ...changed.map((j) => [j, !undo] as const),
    ...back.map((j) => [j, false] as const),
  ]);
  if (booted)
    for (const [job, isOff] of Object.entries(next))
      await simctl.exec([
        'spawn',
        sim.udid,
        'launchctl',
        isOff ? 'disable' : 'enable',
        `system/${job}`,
      ]);
  else if (Object.keys(next).length) writeStore(sim.udid, { ...store, ...next });
  return { ...none, list, changed, back, lacks: all.filter((j) => !jobs.includes(j)) };
}
