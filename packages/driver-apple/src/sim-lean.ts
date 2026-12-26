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
import { leanTurns, type DeviceFeatures, type LeanAsk, type LeanState } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { readBplist } from './bplist.js';
import { featureOf, LEAN_LISTS, type LeanList } from './lean-list.js';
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
 * launchd's store, an XML property list as launchd writes it, or a binary one, as `defaults write` leaves it: none where
 * nothing was ever turned off, or where its folder is not this user's alone, as what is there then was not its launchd's.
 */
export function readStore(udid: string): Store {
  try {
    if (notOurs(folderOf(udid))) return {};
    const file = readFileSync(storeOf(udid));
    if (file.toString('latin1', 0, 8) === 'bplist00')
      return Object.fromEntries(
        Object.entries(readBplist(file) ?? {}).filter(
          (e): e is [string, boolean] => typeof e[1] === 'boolean',
        ),
      );
    const xml = file.toString('utf8');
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

type Group = LeanList['off'][number];

/**
 * Whether a simulator is lean, by launchd's own store: of one feature at least of its runtime's list, the jobs the store
 * names are all off, and it names one at least. A job its runtime lacks is never written, and one turned on again is kept
 * as on.
 */
export function isLean(udid: string, runtime: string) {
  const list = leanListOf(runtime);
  if (!list) return false;
  const store = readStore(udid);
  return list.off.some((g) => {
    const named = g.jobs.filter((j) => j in store);
    return named.length > 0 && named.every((j) => store[j]);
  });
}

/**
 * What an operation says where what it needs is a feature off on a simulator, by the job that does it: the way back turns
 * that feature on alone. None where the job is on.
 */
export const offNote = (udid: string, id: Group['id'], job: string, what: string) =>
  readStore(udid)[job]
    ? `this simulator's ${what}: appdyno simulator features ${udid} --on ${id} turns that on from its next boot`
    : undefined;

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

/** Whether a runtime has a job, by its own folders of them; every one where its root is not known. */
function hasJob(runtime: Runtime) {
  const here = runtime.runtimeRoot ? labelsOf(runtime.runtimeRoot) : undefined;
  return (job: string) => here?.has(job) ?? true;
}

/** Why a runtime's simulators have no feature to turn off. */
const noList = (runtime: Runtime) => `${runtime.name} has no lean list here`;

/**
 * The jobs off on a simulator, and on again, as a boot from now would read them: a booted one's launchd says them itself, as
 * it writes its store seconds after a change, up to a minute as it was seen to.
 */
async function storeNow(simctl: Simctl, { udid, state }: Simulator): Promise<Store> {
  if (state !== 'Booted') return readStore(udid);
  const said = await simctl.exec(['spawn', udid, 'launchctl', 'print-disabled', 'system']);
  return Object.fromEntries(
    [...said.matchAll(/"([^"]+)" => (disabled|enabled)/g)].map((m): [string, boolean] => [
      m[1] ?? '',
      m[2] === 'disabled',
    ]),
  );
}

/** As many jobs as launchctl is told of at once: each is a process in the simulator, near a second on a loaded Mac. */
const AT_ONCE = 8;

async function tellLaunchd(simctl: Simctl, udid: string, next: Store) {
  const jobs = Object.entries(next);
  for (let at = 0; at < jobs.length; at += AT_ONCE)
    await Promise.all(
      jobs
        .slice(at, at + AT_ONCE)
        .map(([job, isOff]) =>
          simctl.exec(['spawn', udid, 'launchctl', isOff ? 'disable' : 'enable', `system/${job}`]),
        ),
    );
}

/** What was asked did to one simulator: the jobs it turned off and on, and those of the list its runtime lacks. */
export type LeanChange = {
  runtime: string;
  /** None where the runtime has no list, and nothing was done. */
  list?: LeanList;
  off: string[];
  on: string[];
  /** What an earlier appdyno's list had off on it and this one keeps on, turned on again with either. */
  back: string[];
  lacks: string[];
  /** It was running: what changed takes hold as it boots next. */
  booted: boolean;
};

/**
 * Turns the jobs of the list's features off on one simulator, or on again, as asked (every feature off, where nothing is),
 * and those alone, with what an earlier list had off: its own word that it was lean is a job of the list off already, as
 * without one what is off is a person's choice. One shut down has its store written, which launchd reads as it boots, a
 * first boot too; a booted one is told by its own launchctl, which keeps the store.
 */
export async function setLean(
  simctl: Simctl,
  sim: Simulator,
  ask: LeanAsk = { keep: [] },
): Promise<LeanChange> {
  const turns = leanTurns('simulator', ask);
  // its launchd is up and not to be asked yet, or no more: a store written under it is lost, or told half
  if (['Booting', 'Shutting Down'].includes(sim.state))
    throw new DeviceError(
      'UNSUPPORTED',
      `${sim.name} is ${sim.state.toLowerCase()}: nothing was changed`,
      'ask again once it runs or is shut down',
    );
  const runtime = await runtimeNamed(simctl, sim.runtime);
  const list = leanListOf(sim.runtime);
  const booted = sim.state === 'Booted';
  const none = { runtime: runtime.name, off: [], on: [], back: [], lacks: [], booted };
  if (!list) return none;
  const has = hasJob(runtime);
  const store = await storeNow(simctl, sim);
  const turned = (to: 'on' | 'off') =>
    list.off
      .filter((g) => turns.get(g.id) === to)
      .flatMap((g) => g.jobs)
      .filter((j) => has(j) && (store[j] ?? false) === (to === 'on'));
  const [off, on] = [turned('off'), turned('on')];
  const all = list.off.flatMap((g) => g.jobs);
  const wasLean = all.some((j) => store[j]);
  const back = list.kept.flatMap((k) => (k.wasOff && wasLean && store[k.job] ? [k.job] : []));
  const next: Store = Object.fromEntries([
    ...off.map((j) => [j, true] as const),
    ...[...on, ...back].map((j) => [j, false] as const),
  ]);
  if (booted) await tellLaunchd(simctl, sim.udid, next);
  else if (Object.keys(next).length) writeStore(sim.udid, { ...store, ...next });
  return { ...none, list, off, on, back, lacks: all.filter((j) => !has(j)) };
}

/** The labels a booted simulator's launchd has now, running or to be started: a job off as it booted is not among them. */
async function loadedOn(simctl: Simctl, udid: string) {
  const listed = await simctl.exec(['spawn', udid, 'launchctl', 'list']);
  return new Set(listed.split('\n').flatMap((line) => line.split('\t')[2]?.trim() ?? []));
}

/** How one feature stands by the store, and whether what runs is still the other way. */
function stateOf(
  group: Group,
  jobs: string[],
  store: Store,
  loaded?: Set<string>,
): Pick<LeanState, 'state' | 'waits'> {
  const off = jobs.filter((j) => store[j]);
  const on = jobs.filter((j) => !store[j]);
  const state =
    off.length === 0 ? 'on' : on.every((j) => group.later?.includes(j)) ? 'off' : 'part';
  // launchd lists every job that was on as it booted, running or not: all 79 were, on a simulator with none off
  const missing = (j: string) => !loaded?.has(j) && !group.flagged?.includes(j);
  const waits = loaded && (off.some((j) => loaded.has(j)) || on.some(missing));
  return { state, ...(waits && { waits }) };
}

/**
 * The features of one simulator, each as its launchd's store has it, so that one made lean by any version, or by hand, reads
 * as it is; of a booted one, against the jobs its launchd has, which are those it booted with.
 */
export async function simulatorFeatures(simctl: Simctl, sim: Simulator): Promise<DeviceFeatures> {
  const runtime = await runtimeNamed(simctl, sim.runtime);
  const list = leanListOf(sim.runtime);
  const running = sim.state === 'Booted';
  const said = { id: sim.udid, name: sim.name, system: runtime.name, running };
  if (!list) return { ...said, features: [], why: noList(runtime) };
  const has = hasJob(runtime);
  const store = await storeNow(simctl, sim);
  const loaded = running ? await loadedOn(simctl, sim.udid) : undefined;
  return {
    ...said,
    features: list.off.map((g) => ({
      ...featureOf(g),
      ...stateOf(g, g.jobs.filter(has), store, loaded),
    })),
  };
}
