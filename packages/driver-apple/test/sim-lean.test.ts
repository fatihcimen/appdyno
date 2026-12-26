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
import { inCall, LEAN_IDS } from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeBplist } from '../src/bplist.js';
import { LEAN_LISTS } from '../src/lean-list.js';
import { simulatorProvider } from '../src/provider.js';
import {
  isLean,
  labelsOf,
  launchdFiles,
  readStore,
  setLean,
  simulatorFeatures,
} from '../src/sim-lean.js';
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
  const simctl = {
    said,
    /** The jobs a booted one's launchd has, as `launchctl list` gives them. */
    loaded: [] as string[],
    /** What a booted one's launchd was told since its store was written, which it writes there seconds later. */
    told: {} as Record<string, boolean>,
    exec: (args: string[]) => {
      said.push(args.join(' '));
      const [verb, , , what, job = ''] = args;
      if (verb === 'spawn' && (what === 'disable' || what === 'enable'))
        simctl.told[job.replace('system/', '')] = what === 'disable';
      if (verb === 'spawn' && what === 'print-disabled')
        return Promise.resolve(
          [
            '\tdisabled services = {',
            ...Object.entries({ ...readStore(args[1] ?? ''), ...simctl.told }).map(
              ([j, isOff]) => `\t\t"${j}" => ${isOff ? 'disabled' : 'enabled'}`,
            ),
            '\t}',
          ].join('\n'),
        );
      if (args[0] === 'spawn' && args.at(-1) === 'list')
        return Promise.resolve(
          ['PID\tStatus\tLabel', ...simctl.loaded.map((j) => `-\t0\t${j}`)].join('\n'),
        );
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
  };
  return simctl as unknown as Simctl & Pick<typeof simctl, 'said' | 'loaded' | 'told'>;
}

/** A new simulator of `runtime`, and the lines its answer gained. */
async function create(
  runtime: string,
  full?: boolean,
  simctl = fakeSimctl(),
  keep?: readonly string[],
) {
  const notes: string[] = [];
  const id = await inCall({ notes }, () =>
    new Simulators(simctl).create({
      name: 'appdyno-leanlane',
      model: 'iPhone 17 Pro',
      system: runtime,
      ...(full !== undefined && { full }),
      ...(keep && { keep }),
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
    expect(on.off).toHaveLength(LIST.length - LACKS.length);
    expect(isLean(MADE, IOS_27)).toBe(true);
    // again, nothing is left to change
    expect((await setLean(simctl, sim('Shutdown'))).off).toEqual([]);
    const undone = await setLean(simctl, sim('Shutdown'), { undo: true });
    expect(undone.on.toSorted()).toEqual(on.off.toSorted());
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
    expect(change.off).toEqual(LIST.slice(0, 4).filter((j) => !LACKS.includes(j)));
    expect(off(MADE)).not.toEqual(expect.arrayContaining([expect.stringMatching(/gamed$/)]));
    expect(off(MADE)).toContain(THEIRS);
    // and undone without being made lean anew first, nothing of either list stays off
    writeStore(MADE, { ...before, [THEIRS]: true });
    const undone = await setLean(fakeSimctl(), sim('Shutdown'), { undo: true });
    expect(undone.back).toEqual(WAS_OFF);
    expect(off(MADE).filter((j) => !LACKS.includes(j))).toEqual([THEIRS]);
  });

  it("keeps what a person turned off with a tool of the Mac's, which leaves the store a binary one", async () => {
    writeStore(MADE, {});
    writeFileSync(storeFile(MADE), writeBplist({ [THEIRS]: true, 'com.apple.gamed': false }));
    await setLean(fakeSimctl(), sim('Shutdown'));
    await setLean(fakeSimctl(), sim('Shutdown'), { undo: true });
    expect(off(MADE)).toEqual([THEIRS]);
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
    expect(simctl.said.filter((s) => /^spawn .*able system/.test(s))).toEqual(
      change.off.map((j) => `spawn ${MADE} launchctl disable system/${j}`),
    );
    expect(readStore(MADE)).toEqual({});
  });

  it('is read as lean while a feature of the list is off whole, and no more once each has a job on', async () => {
    await setLean(fakeSimctl(), sim('Shutdown'));
    const [first, ...rest] = (LEAN_LISTS[27]?.off ?? []).map((g) => g.jobs[0] ?? '');
    // as launchctl enable writes it
    writeStore(MADE, { ...readStore(MADE), [first ?? '']: false });
    expect(isLean(MADE, IOS_27)).toBe(true);
    writeStore(MADE, {
      ...readStore(MADE),
      ...Object.fromEntries(rest.map((j) => [j, false])),
    });
    expect(isLean(MADE, IOS_27)).toBe(false);
  });

  it("is said by list_devices' own words, from the store", async () => {
    await setLean(fakeSimctl(), sim('Shutdown'));
    const p = simulatorProvider(() => Promise.resolve([sim('Booted')]));
    expect((await p.list()).map((d) => d.model)).toEqual(['lean iOS simulator Mine']);
  });
});

describe('the single features of a simulator', () => {
  const sim = (state = 'Shutdown', runtime = IOS_27): Simulator => ({
    udid: MADE,
    name: 'Mine',
    state,
    runtime,
  });
  const jobsOf = (id: string) => LEAN_LISTS[27]?.off.find((g) => g.id === id)?.jobs ?? [];
  const states = async (simctl = fakeSimctl(), of = sim()) =>
    Object.fromEntries(
      (await simulatorFeatures(simctl, of)).features.map((f) => [
        f.id,
        f.waits ? `${f.state}, waits` : f.state,
      ]),
    );
  const all = (state: string) =>
    Object.fromEntries(LEAN_IDS.simulator.map((id) => [id, state] as const));

  it('are the groups of the list, each by its short name', () => {
    expect(LEAN_LISTS[27]?.off.map((g) => g.id)).toEqual([...LEAN_IDS.simulator]);
  });

  it('stay on where they are asked for as one is made, the rest off, and its answer names them', async () => {
    const { notes } = await create(IOS_27, false, fakeSimctl(), ['siri', 'widgets']);
    expect(await states()).toEqual({ ...all('off'), siri: 'on', widgets: 'on' });
    const kept = [...jobsOf('siri'), ...jobsOf('widgets')].length;
    expect(notes).toEqual([
      `made lean but for siri, widgets: ${String(LIST.length - LACKS.length - kept)} services a test device does not use are off (appdyno simulator lean ${MADE} --undo turns them on)`,
    ]);
    // a name no simulator has makes none
    const simctl = fakeSimctl();
    await expect(create(IOS_27, false, simctl, ['sound'])).rejects.toThrow('no feature sound');
    expect(simctl.said.filter((s) => s.startsWith('create'))).toEqual([]);
  });

  it('are turned on and off by name, the rest left as they are, and a copy has them so', async () => {
    writeStore(MADE, { [THEIRS]: true });
    const simctl = fakeSimctl();
    const one = await setLean(simctl, sim(), { off: ['maps'] });
    expect([one.off, one.on]).toEqual([jobsOf('maps'), []]);
    expect(await states()).toEqual({ ...all('on'), maps: 'off' });
    expect(isLean(MADE, IOS_27)).toBe(true);
    const other = await setLean(simctl, sim(), { on: ['maps'], off: ['widgets'] });
    expect([other.off, other.on]).toEqual([jobsOf('widgets'), jobsOf('maps')]);
    expect(await states()).toEqual({ ...all('on'), widgets: 'off' });
    expect(off(MADE)).toContain(THEIRS);
    mkdirSync(join(device(MADE), 'data'), { recursive: true });
    await new Simulators(simctl).copy(MADE, 'appdyno-pool-1');
    expect(await states(simctl, { ...sim(), udid: COPY })).toEqual({
      ...all('on'),
      widgets: 'off',
    });
  });

  it('read off on one an earlier appdyno made lean, though this list has a job more of one, and widgets on', async () => {
    const later = LEAN_LISTS[27]?.off.flatMap((g) => g.later ?? []) ?? [];
    expect(later).toEqual(['com.apple.navd']);
    // as 1.6.1 made one
    writeStore(
      MADE,
      Object.fromEntries(
        [...LIST, ...WAS_OFF]
          .filter((j) => ![...jobsOf('widgets'), ...later, ...LACKS].includes(j))
          .map((j) => [j, true]),
      ),
    );
    expect(await states()).toEqual({ ...all('off'), widgets: 'on' });
    expect(isLean(MADE, IOS_27)).toBe(true);
  });

  it('say so where a person turned a part of one on by hand', async () => {
    await setLean(fakeSimctl(), sim());
    writeStore(MADE, { ...readStore(MADE), 'com.apple.chronod': false });
    expect(await states()).toEqual({ ...all('off'), widgets: 'part' });
    // and turned on or off by name, it is whole again
    await setLean(fakeSimctl(), sim(), { on: ['widgets'] });
    expect(await states()).toEqual({ ...all('off'), widgets: 'on' });
  });

  it('of a booted one say which of them wait for its next boot, by the jobs its launchd has now', async () => {
    const simctl = fakeSimctl();
    // booted with all on but maps and most of home; then those were turned on, and widgets off
    const were = [...jobsOf('maps'), ...jobsOf('home').slice(1)];
    simctl.loaded = LIST.filter((j) => !were.includes(j));
    writeStore(MADE, {
      ...Object.fromEntries(jobsOf('maps').map((j) => [j, false])),
      ...Object.fromEntries(jobsOf('widgets').map((j) => [j, true])),
    });
    expect(await states(simctl, sim('Booted'))).toEqual({
      ...all('on'),
      maps: 'on, waits',
      home: 'on, waits',
      widgets: 'off, waits',
    });
  });

  it('wait for nothing where the runtime itself leaves a job of one out, by a feature flag of its own', async () => {
    const simctl = fakeSimctl();
    const flagged = ['com.apple.photosface', 'com.apple.intelligenceflowd'];
    simctl.loaded = LIST.filter((j) => !flagged.includes(j));
    expect(await states(simctl, sim('Booted'))).toEqual(all('on'));
  });

  it('of a booted one are as its launchd has them, whose store follows a change seconds later', async () => {
    const simctl = fakeSimctl();
    simctl.loaded = [...LIST];
    await setLean(simctl, sim('Booted'), { off: ['siri', 'maps'] });
    expect(readStore(MADE)).toEqual({});
    const waits = { siri: 'off, waits', maps: 'off, waits' };
    expect(await states(simctl, sim('Booted'))).toEqual({ ...all('on'), ...waits });
    // and a second change knows of the first
    const again = await setLean(simctl, sim('Booted'), { on: ['siri'], off: ['maps'] });
    expect([again.on, again.off]).toEqual([jobsOf('siri'), []]);
    expect(await states(simctl, sim('Booted'))).toEqual({ ...all('on'), maps: 'off, waits' });
  });

  it('are none where the runtime has no list, which is said', async () => {
    expect(await simulatorFeatures(fakeSimctl(), sim('Shutdown', IOS_26))).toEqual({
      id: MADE,
      name: 'Mine',
      system: 'iOS 26.5',
      running: false,
      features: [],
      why: 'iOS 26.5 has no lean list here',
    });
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

  it('is not written under a launchd that starts or ends, which keeps a store of its own', async () => {
    for (const state of ['Booting', 'Shutting Down'])
      await expect(setLean(fakeSimctl(), { ...sim(), state })).rejects.toThrow(
        `Mine is ${state.toLowerCase()}: nothing was changed`,
      );
    expect(existsSync(folder(MADE))).toBe(false);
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
