import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inCall } from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeBplist } from '../src/bplist.js';
import { LEAN_LISTS } from '../src/lean-list.js';
import { simulatorProvider } from '../src/provider.js';
import { isLean, labelsOf, launchdFiles, readStore, setLean } from '../src/sim-lean.js';
import type { Simctl, Simulator } from '../src/simctl.js';
import { Simulators } from '../src/simulators.js';

const IOS_27 = 'com.apple.CoreSimulator.SimRuntime.iOS-27-2';
const IOS_26 = 'com.apple.CoreSimulator.SimRuntime.iOS-26-5';
const MADE = '0A000000-0000-4000-8000-0000000000A1';
const COPY = '0A000000-0000-4000-8000-0000000000C1';
const LIST = LEAN_LISTS[27]?.off.flatMap((g) => g.jobs) ?? [];
/** What the list of 1.6.0 and 1.6.1 had off, which this one keeps on. */
const WAS_OFF = LEAN_LISTS[27]?.kept.flatMap((k) => (k.wasOff ? [k.job] : [])) ?? [];
/** Two jobs of the list this test's runtime lacks. */
const LACKS = ['com.apple.tipsd', 'com.apple.financed'];
/** A job of the runtime's that no list names, which a person turned off themselves. */
const THEIRS = 'com.apple.Preferences.remote';

const apple = (name: string) => `com.apple.${name}`;

let home: string;
let root: string;

/** A runtime root, its jobs' plists as iOS keeps them: most binary, some XML, one file named apart from its label. */
function runtimeRoot() {
  const at = mkdtempSync(join(tmpdir(), 'appdyno-runtime-'));
  const daemons = join(at, 'System/Library/LaunchDaemons');
  const agents = join(at, 'System/Library/LaunchAgents');
  // where iOS keeps those that draw over apps, PosterBoard's among them; a runtime of old has no such folder
  const angels = join(at, 'System/Library/LaunchAngels');
  for (const folder of [daemons, agents, angels]) mkdirSync(folder, { recursive: true });
  const jobs = [...LIST.filter((j) => !LACKS.includes(j)), THEIRS];
  jobs.forEach((label, i) => {
    const folder = label.endsWith('PosterBoard') ? angels : i % 2 ? agents : daemons;
    const file = join(folder, `${label === THEIRS ? 'apart' : label}.plist`);
    writeFileSync(
      file,
      i % 3
        ? writeBplist({ Label: label, ProgramArguments: ['/usr/libexec/x'] })
        : `<?xml version="1.0"?>\n<plist version="1.0"><dict>\n\t<key>Label</key>\n\t<string>${label}</string>\n</dict></plist>\n`,
    );
  });
  return at;
}

const was = launchdFiles.folder;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'appdyno-sim-home-'));
  root = runtimeRoot();
  launchdFiles.folder = mkdtempSync(join(tmpdir(), 'appdyno-launchd-'));
  vi.stubEnv('HOME', home);
  vi.stubEnv('APPDYNO_FULL_SIMULATORS', '');
});
afterEach(() => {
  launchdFiles.folder = was;
  vi.unstubAllEnvs();
});

const device = (udid: string) => join(home, 'Library/Developer/CoreSimulator/Devices', udid);
/** launchd's store of a simulator, where launchd_sim keeps it. */
const storeFile = (udid: string) =>
  join(launchdFiles.folder, `com.apple.CoreSimulator.SimDevice.${udid}`, 'disabled.plist');
/** A store as launchd writes one. */
const writeStore = (udid: string, store: Record<string, boolean>) => {
  mkdirSync(join(storeFile(udid), '..'), { recursive: true });
  writeFileSync(
    storeFile(udid),
    `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n${Object.entries(store)
      .map(([k, v]) => `\t<key>${k}</key>\n\t<${String(v)}/>\n`)
      .join('')}</dict>\n</plist>\n`,
  );
};

/** simctl as this test's Mac has it: iOS 27.2 at `root`, iOS 26.5 with no list; what it was asked, in `said`. */
function fakeSimctl(said: string[] = []) {
  return {
    said,
    exec: (args: string[]) => {
      said.push(args.join(' '));
      if (args[0] === 'list')
        return Promise.resolve(
          JSON.stringify({
            runtimes: [
              { identifier: IOS_27, name: 'iOS 27.2', runtimeRoot: root },
              { identifier: IOS_26, name: 'iOS 26.5', runtimeRoot: join(root, 'none') },
            ],
          }),
        );
      if (args[0] === 'create') {
        mkdirSync(join(device(MADE), 'data'), { recursive: true });
        return Promise.resolve(`${MADE}\n`);
      }
      // a clone is the device's folder copied whole, as CoreSimulator makes one
      if (args[0] === 'clone') cpSync(device(args[1] ?? ''), device(COPY), { recursive: true });
      return Promise.resolve(args[0] === 'clone' ? `${COPY}\n` : '');
    },
  } as unknown as Simctl & { said: string[] };
}

/** A new simulator of `runtime`, and the lines its answer gained. */
async function create(runtime: string, full?: boolean, simctl = fakeSimctl()) {
  const notes: string[] = [];
  const id = await inCall({ notes }, () =>
    new Simulators(simctl).create({
      name: 'appdyno-leanlane',
      model: 'iPhone 17 Pro',
      system: runtime,
      ...(full !== undefined && { full }),
    }),
  );
  return { id, notes, simctl };
}

const off = (udid: string) =>
  Object.entries(readStore(udid))
    .filter(([, isOff]) => isOff)
    .map(([job]) => job);

describe('a simulator appdyno makes', () => {
  it('is lean before its first boot: the store launchd reads as it boots turns the list off', async () => {
    const { id, notes, simctl } = await create(IOS_27);
    expect(id).toBe(MADE);
    expect(off(MADE).toSorted()).toEqual(LIST.filter((j) => !LACKS.includes(j)).toSorted());
    expect(isLean(MADE, IOS_27)).toBe(true);
    // nothing is booted to make it so
    expect(simctl.said.filter((s) => /^(boot|spawn|shutdown)/.test(s))).toEqual([]);
    expect(notes).toEqual([
      `made lean: ${String(LIST.length - LACKS.length)} services a test device does not use are off, its widgets and Live Activities with them (appdyno simulator lean ${MADE} --undo turns them on)`,
    ]);
  });

  it("leaves out the list's jobs its runtime lacks, by the labels its plists give, not their files' names", async () => {
    expect(labelsOf(root).has(THEIRS)).toBe(true);
    const sim: Simulator = { udid: MADE, name: 'x', state: 'Shutdown', runtime: IOS_27 };
    const change = await setLean(fakeSimctl(), sim);
    expect(change.lacks).toEqual(LACKS);
    for (const job of LACKS) expect(readStore(MADE)).not.toHaveProperty(job);
  });

  it('of a runtime with no list stays full, and says so', async () => {
    const { notes } = await create(IOS_26);
    expect(readStore(MADE)).toEqual({});
    expect(isLean(MADE, IOS_26)).toBe(false);
    expect(notes).toEqual(['made full: iOS 26.5 has no lean list here']);
  });

  it('is full where a person asks, by --full, the sheet or APPDYNO_FULL_SIMULATORS, and says nothing of it', async () => {
    const asked = await create(IOS_27, true);
    expect(readStore(MADE)).toEqual({});
    expect(asked.notes).toEqual([]);
    vi.stubEnv('APPDYNO_FULL_SIMULATORS', '1');
    expect((await create(IOS_27)).notes).toEqual([]);
    expect(readStore(MADE)).toEqual({});
    // the sheet's Lighter, checked, is a lean one whatever the variable says
    await create(IOS_27, false);
    expect(isLean(MADE, IOS_27)).toBe(true);
  });

  it("copied for the pool, is as its source is: launchd's store, kept apart from the folder a clone copies, goes with it", async () => {
    const { simctl } = await create(IOS_27);
    const before = simctl.said.length;
    const simulators = new Simulators(simctl);
    expect(await simulators.copy(MADE, 'appdyno-pool-1')).toBe(COPY);
    expect(readStore(COPY)).toEqual(readStore(MADE));
    expect(isLean(COPY, IOS_27)).toBe(true);
    // nothing turned on or off on the way: a copy of a full one is full
    expect(simctl.said.slice(before)).toEqual([`clone ${MADE} appdyno-pool-1`]);
    await simulators.remove(COPY);
    expect(readStore(COPY)).toEqual({});
    writeStore(MADE, {});
    await simulators.copy(MADE, 'appdyno-pool-2');
    expect(isLean(COPY, IOS_27)).toBe(false);
  });
});

describe('the lean list on a simulator a person names', () => {
  const sim = (state: string): Simulator => ({ udid: MADE, name: 'Mine', state, runtime: IOS_27 });
  it('turned off and undone, changes exactly the jobs of the list, and leaves their own as it was', async () => {
    writeStore(MADE, { [THEIRS]: true });
    const simctl = fakeSimctl();
    const on = await setLean(simctl, sim('Shutdown'));
    expect(on.changed).toHaveLength(LIST.length - LACKS.length);
    expect(isLean(MADE, IOS_27)).toBe(true);
    // again, nothing is left to change
    expect((await setLean(simctl, sim('Shutdown'))).changed).toEqual([]);
    const undone = await setLean(simctl, sim('Shutdown'), true);
    expect(undone.changed.toSorted()).toEqual(on.changed.toSorted());
    expect(off(MADE)).toEqual([THEIRS]);
    expect(isLean(MADE, IOS_27)).toBe(false);
    expect(simctl.said.filter((s) => s.startsWith('spawn'))).toEqual([]);
  });

  it("made lean by an earlier appdyno, has on again what that one's list had off and this one keeps", async () => {
    // as 1.6.1 made one: without what is off since, and with what is on again
    const before = Object.fromEntries([...LIST.slice(4), ...WAS_OFF].map((j) => [j, true]));
    writeStore(MADE, { ...before, [THEIRS]: true });
    expect(isLean(MADE, IOS_27)).toBe(true);
    const change = await setLean(fakeSimctl(), sim('Shutdown'));
    expect(change.back).toEqual(WAS_OFF);
    expect(change.changed).toEqual(LIST.slice(0, 4).filter((j) => !LACKS.includes(j)));
    expect(off(MADE)).not.toEqual(expect.arrayContaining([expect.stringMatching(/gamed$/)]));
    expect(off(MADE)).toContain(THEIRS);
    // and undone without being made lean anew first, nothing of either list stays off
    writeStore(MADE, { ...before, [THEIRS]: true });
    const undone = await setLean(fakeSimctl(), sim('Shutdown'), true);
    expect(undone.back).toEqual(WAS_OFF);
    expect(off(MADE).filter((j) => !LACKS.includes(j))).toEqual([THEIRS]);
  });

  it('keeps off what a person turned off themselves on one no list was on, though an earlier list had it', async () => {
    writeStore(MADE, { 'com.apple.gamed': true });
    expect((await setLean(fakeSimctl(), sim('Shutdown'))).back).toEqual([]);
    expect(readStore(MADE)['com.apple.gamed']).toBe(true);
  });

  it('booted, is asked of its own launchctl, which keeps the store, job by job', async () => {
    const simctl = fakeSimctl();
    const change = await setLean(simctl, sim('Booted'));
    expect(change.booted).toBe(true);
    expect(simctl.said.filter((s) => s.startsWith('spawn'))).toEqual(
      change.changed.map((j) => `spawn ${MADE} launchctl disable system/${j}`),
    );
    expect(readStore(MADE)).toEqual({});
  });

  it('is not read as lean once one job of the list is turned on again', async () => {
    await setLean(fakeSimctl(), sim('Shutdown'));
    const [first] = LIST;
    // as launchctl enable writes it
    writeStore(MADE, { ...readStore(MADE), [first ?? '']: false });
    expect(isLean(MADE, IOS_27)).toBe(false);
  });

  it("is said by list_devices' own words, from the store", async () => {
    await setLean(fakeSimctl(), sim('Shutdown'));
    const p = simulatorProvider(() => Promise.resolve([sim('Booted')]));
    expect((await p.list()).map((d) => d.model)).toEqual(['lean iOS simulator Mine']);
  });
});

describe("launchd's store, in a place anyone can write in", () => {
  const folder = (udid: string) =>
    join(launchdFiles.folder, `com.apple.CoreSimulator.SimDevice.${udid}`);
  const sim = (): Simulator => ({ udid: MADE, name: 'Mine', state: 'Shutdown', runtime: IOS_27 });

  it("is made this user's alone where launchd has not made it yet, and written whole, by a rename", async () => {
    await setLean(fakeSimctl(), sim());
    expect(statSync(folder(MADE)).mode & 0o777).toBe(0o700);
    expect(readdirSync(folder(MADE))).toEqual(['disabled.plist']);
  });

  it('is never written through a link, nor in a folder others can write in, and says why', async () => {
    const elsewhere = mkdtempSync(join(tmpdir(), 'appdyno-elsewhere-'));
    symlinkSync(elsewhere, folder(MADE));
    await expect(setLean(fakeSimctl(), sim())).rejects.toThrow(`${folder(MADE)} is a link`);
    expect(readdirSync(elsewhere)).toEqual([]);
    // one made so is made full, and says why
    const { notes } = await create(IOS_27);
    expect(notes).toEqual([`made full: launchd's store not written: ${folder(MADE)} is a link`]);
    mkdirSync(folder(COPY));
    chmodSync(folder(COPY), 0o777);
    const theirs = { ...sim(), udid: COPY };
    await expect(setLean(fakeSimctl(), theirs)).rejects.toThrow('is open to others to write in');
    // nor is a store there read as lean
    writeStore(COPY, Object.fromEntries(LIST.map((j) => [j, true])));
    expect(isLean(COPY, IOS_27)).toBe(false);
  });

  it("goes with its simulator, launchd's folder of it whole, once the delete went, where it is this user's alone", async () => {
    await setLean(fakeSimctl(), sim());
    writeFileSync(join(folder(MADE), 'launchd.log'), '');
    const refused = fakeSimctl();
    refused.exec = () => Promise.reject(new Error('Invalid device'));
    await expect(new Simulators(refused).remove(MADE)).rejects.toThrow('Invalid device');
    expect(readdirSync(folder(MADE)).sort()).toEqual(['disabled.plist', 'launchd.log']);
    await new Simulators(fakeSimctl()).remove(MADE);
    expect([existsSync(folder(MADE)), existsSync(launchdFiles.folder)]).toEqual([false, true]);
    // one others can write in is left as it is, and another simulator's folder too
    mkdirSync(folder(COPY));
    writeFileSync(join(folder(COPY), 'launchd.log'), '');
    chmodSync(folder(COPY), 0o777);
    await new Simulators(fakeSimctl()).remove(COPY);
    expect(readdirSync(folder(COPY))).toEqual(['launchd.log']);
  });
});

describe('the list of iOS 27', () => {
  it('has off the widgets, Live Activities and wallpapers, and on the seven a list before it had off', () => {
    expect(LIST).toEqual(
      expect.arrayContaining(['chronod', 'liveactivitiesd', 'PosterBoard'].map(apple)),
    );
    expect(WAS_OFF.toSorted()).toEqual(
      [
        'gamed',
        'assistantd',
        'routined',
        'nanoregistrylaunchd',
        'nanotimekitcompaniond',
        'nanobackupd',
        'ScreenTimeAgent',
      ]
        .map(apple)
        .toSorted(),
    );
  });

  /** iOS 27.2's own launchd jobs, by the file each is in and the Label it gives, as read from the runtime. */
  const jobs = readFileSync(join(import.meta.dirname, 'fixtures/ios-27.2-launchd-jobs.tsv'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => line.split('\t') as [string, string]);
  const labels = new Set(jobs.map(([, label]) => label));
  const files = new Map(jobs.map(([file, label]) => [file.replace(/^.*\/|\.plist$/g, ''), label]));
  const list = LEAN_LISTS[27];

  it("names each job by a Label iOS 27.2 has, never by its plist's file name where the two differ", () => {
    const named = [
      ...(list?.off.flatMap((g) => g.jobs) ?? []),
      ...(list?.kept.map((k) => k.job) ?? []),
    ];
    expect(named).toHaveLength(89);
    expect(
      named
        .filter((job) => !labels.has(job))
        .map((job) =>
          files.has(job) ? `${job} is a file, whose Label is ${String(files.get(job))}` : job,
        ),
    ).toEqual([]);
  });

  it('is the one list there is: a runtime of another major gets one by a measurement of its own', () => {
    expect(Object.keys(LEAN_LISTS).map(Number)).toEqual([27]);
  });

  it('turns off 79 jobs, each once, and keeps on none that it turns off', () => {
    const off = list?.off.flatMap((g) => g.jobs) ?? [];
    expect(new Set(off).size).toBe(79);
    expect(off).toHaveLength(79);
    expect(list?.kept.filter((k) => off.includes(k.job))).toEqual([]);
  });
});
