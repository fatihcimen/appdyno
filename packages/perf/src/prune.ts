import { existsSync } from 'node:fs';
import { appendFile, lstat, readdir, readFile, rm, stat } from 'node:fs/promises';
import { basename, isAbsolute, join, resolve, sep } from 'node:path';
import { tracesDir, writeWhole } from '@appdyno/core';
import { z } from 'zod';
import type { Baseline } from './compare.js';
import {
  baselineFile,
  isKeyName,
  loadBaseline,
  readRun,
  runFiles,
  runKeys,
  type RunKey,
} from './store.js';
import type { PerfRecord } from './record.js';

/** What a limit of nothing asked for is: a phone's trace is tens of MB, and the Mac's disk is not ours. */
export const DEFAULT_TRACE_LIMIT_GB = 10;

/** A run's trace stays while the run is one of its key's newest this many, which is what a trend shows. */
const RECENT_RUNS = 30;
/** Nothing younger goes: a query of the gate may be about to read it, and it may not be a run's yet. */
const GRACE_MS = 86_400_000;

/** A flight recorder's saved pages, and a simulator's frame probe's reads, go by the same rules: nobody named them. */
const TRACE = /\.(?:pftrace|perfetto-trace|trace|xcresult|timeline\.html|jsonl)$/;
const HEAP = /\.(?:hprof|memgraph)$/;
const NAMED = /[\w.-]+\.(?:pftrace|perfetto-trace|trace|xcresult|jsonl|hprof|memgraph)\b/g;

export type PruneOptions = {
  /**
   * The one folder all of it goes by: the runs read are its `measurements`, and nothing outside it is ever removed. The
   * traces of a state folder are its own runs' to name, so no other folder's runs can speak for them.
   */
  state: string;
  /** Where this project's baselines are. */
  project: string;
  limitBytes: number;
  dryRun?: boolean;
};

export type PruneReport = {
  limitBytes: number;
  /** All of it, before and after. */
  beforeBytes: number;
  afterBytes: number;
  /** What went, or on a dry run what would have. */
  removed: { name: string; bytes: number }[];
  /** Still over the limit with nothing left that may go. */
  over: boolean;
  /** Why nothing went: what names the traces could not be read, so none of them can be called free. */
  stopped?: string;
  /** Every removal, with its time and size. */
  log: string;
};

/** What stops a prune: not knowing what is needed is never the same as nothing being needed. */
class Unread extends Error {}

const fileOf = (state: string) => ({
  traces: tracesDir(state),
  measurements: join(state, 'measurements'),
  pins: join(state, 'traces-pins.json'),
  // older builds sharing this cache read and write the names alone, here, so it lists every name held
  mirror: join(state, 'traces-pinned.json'),
  log: join(state, 'traces-pruned.log'),
});

/** What a path holds, its folders walked: a symbolic link counts as itself. */
async function sizeOf(path: string): Promise<number> {
  const info = await lstat(path);
  if (!info.isDirectory()) return info.size;
  let total = 0;
  for (const n of await readdir(path)) total += await sizeOf(join(path, n));
  return total;
}

const textOf = (file: string) =>
  readFile(file, 'utf8').catch(() => {
    throw new Unread(`cannot read ${file}`);
  });

/** What a run's records lead to: `raw` is its measurement, or in an older record the trace itself. */
async function namedBy(records: PerfRecord[]): Promise<string[]> {
  const names: string[] = [];
  for (const raw of new Set(records.map((r) => r.raw).filter(Boolean))) {
    names.push(basename(raw));
    if (!raw.endsWith('.txt')) continue;
    const text = `${await textOf(raw)}\n${await textOf(raw.replace(/\.txt$/, '.json'))}`;
    for (const [name] of text.matchAll(NAMED)) names.push(name);
  }
  return names;
}

/**
 * How long a name alone holds, as a build before 1.5.0 pins one, from its file's last write: nothing can say when the
 * baseline that took it is gone. 30 days lets a project that still needs it take that baseline again, which pins it
 * with an owner, and no longer: such pins once held 13.5 GB on one Mac that nothing could free.
 */
const OWNERLESS_MS = 30 * GRACE_MS;

const Name = z.string().refine(isKeyName);
/**
 * A pin: the trace, the time of the run that took it, and whose it is, the project whose baseline of that key holds the
 * run. A name alone, of an older build, has no owner.
 */
const Pin = z.object({
  trace: z.string(),
  at: z.string(),
  project: z.string().refine(isAbsolute).optional(),
  key: z.object({ app: Name, scenario: Name, deviceClass: Name }).optional(),
});
type Pin = z.infer<typeof Pin>;

const Pins = z.array(Pin);
const Names = z.array(z.string());
/** What a file of pins holds, read: none where it is not there. */
const listIn = async (file: string) =>
  existsSync(file) ? (JSON.parse(await textOf(file)) as unknown) : [];

/**
 * The pins kept, each list `Unread` where it is not one. A name of the mirror's that the pins do not list can only be
 * an older build's, the whole list where there are no pins yet: a pin of nobody, dated by the mirror's last write. A
 * name the pins list goes by its pin alone, so the mirror never holds what has lapsed.
 */
async function pinsOf(f: { pins: string; mirror: string }): Promise<Pin[]> {
  const owned = Pins.safeParse(await listIn(f.pins));
  if (!owned.success) throw new Unread(`${f.pins} is not a list of pins`);
  const names = Names.safeParse(await listIn(f.mirror));
  if (!names.success) throw new Unread(`${f.mirror} is not a list of names`);
  const listed = new Set(owned.data.map((p) => p.trace));
  const theirs = names.data.filter((n) => !listed.has(n));
  if (theirs.length === 0) return owned.data;
  const at = (await stat(f.mirror)).mtime.toISOString();
  return [...owned.data, ...theirs.map((trace) => ({ trace, at }))];
}

/** The times of the runs a baseline holds, as each run was kept. */
const runTimes = (b: Baseline | undefined) =>
  Object.values(b?.metrics ?? {}).flatMap((m) => m.runs.map((r) => r.at));

/**
 * The run times of the baseline in a file: none where it or its project is gone, and none known where it is there and
 * does not read, which holds every pin of it, as not knowing is never nothing needed. A folder macOS keeps from this
 * process is one of those, where a look that took any error for gone would free what it took.
 */
async function timesIn(file: string): Promise<string[] | undefined> {
  try {
    return runTimes(JSON.parse(await readFile(file, 'utf8')) as Baseline);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    return code === 'ENOENT' || code === 'ENOTDIR' ? [] : undefined;
  }
}

/**
 * The pins that hold: one with an owner while that project's baseline of its key holds the run that took it, so a
 * project or a baseline deleted, or a baseline taken again without that run, frees what it took; one with none for 30
 * days from its date. Each baseline is read once.
 */
async function holding(pins: Pin[]): Promise<Pin[]> {
  const read = new Map<string, Promise<string[] | undefined>>();
  const out: Pin[] = [];
  for (const p of pins) {
    if (!p.project || !p.key) {
      if (Date.now() - Date.parse(p.at) < OWNERLESS_MS) out.push(p);
      continue;
    }
    const file = baselineFile(p.project, p.key);
    if (!read.has(file)) read.set(file, timesIn(file));
    const times = await read.get(file);
    if (!times || times.includes(p.at)) out.push(p);
  }
  return out;
}

/**
 * What a baseline took stays whichever project asks, while that baseline holds it: one project cannot see another's
 * baselines, so each says what it took and whose it is, once its baseline is saved. A pin that no longer holds is left
 * out as the list is written again, and a name alone goes into it with its date. The pins are written first, then the
 * mirror of their names, each whole.
 */
export async function pinBaseline(state: string, project: string, records: PerfRecord[]) {
  const f = fileOf(state);
  const held = await holding(await pinsOf(f));
  for (const r of records) {
    const key = { app: r.app, scenario: r.scenario, deviceClass: r.deviceClass };
    for (const trace of await namedBy([r]))
      held.push({ trace, at: r.at, project: resolve(project), key });
  }
  const once = [...new Map(held.map((p) => [JSON.stringify(p), p])).values()];
  writeWhole(f.pins, JSON.stringify(once));
  writeWhole(f.mirror, JSON.stringify([...new Set(once.map((p) => p.trace))]));
}

/** A key's run files a baseline took its numbers from: a run file's name begins with its time. */
const inBaseline = async (project: string, k: RunKey) => {
  const b = await loadBaseline(project, k).catch(() => {
    throw new Unread(`cannot read the baseline of ${k.scenario}`);
  });
  return runTimes(b).map((at) => at.replace(/[:.]/g, '-'));
};

/**
 * The names of what kept runs need. A baseline holds samples and no path, and a run names only its measurement, so it
 * goes baseline to run by the run's time, run to measurement by its `raw`, and measurement to trace by the text of both
 * its files. Any of those it cannot read, or no run at all, is `Unread`.
 */
async function namedByRuns(dir: string, project: string): Promise<Set<string>> {
  const names = new Set<string>();
  const keys = await runKeys(dir);
  if (keys.length === 0) throw new Unread(`no kept runs in ${dir} to go by`);
  for (const key of keys) {
    const files = await runFiles(dir, key);
    const times = await inBaseline(project, key);
    const recent = new Set(files.slice(-RECENT_RUNS));
    for (const file of files) {
      if (!recent.has(file) && !times.some((t) => file.startsWith(t))) continue;
      const records = await readRun(dir, key, file).catch(() => {
        throw new Unread(`cannot read the run ${file}`);
      });
      if (!Array.isArray(records)) throw new Unread(`the run ${file} is no list of records`);
      for (const name of await namedBy(records)) names.add(name);
    }
  }
  return names;
}

/** The entries of a folder that match, as paths; none for a folder that is not there. A linked folder is not walked. */
const entries = async (dir: string, kind: RegExp) => {
  if (!existsSync(dir)) return [];
  if ((await lstat(dir)).isSymbolicLink()) throw new Unread(`${dir} is a link`);
  return (await readdir(dir)).filter((n) => kind.test(n)).map((n) => join(dir, n));
};

/** Refuses what is not a direct entry of the state folder's two: the last check before anything goes. */
function assertInside(state: string, path: string) {
  const root = resolve(state);
  const parent = resolve(path, '..');
  if (parent !== tracesDir(root) && parent !== join(root, 'measurements'))
    throw new Error(`refusing to remove ${path}: it is not in ${root}${sep}`);
}

/**
 * Down to the limit, oldest first, and never what a baseline or a recent run names, or what is under a day old. It goes
 * by one state folder and removes only in it. With no kept run to go by, or any of it unreadable, it removes nothing and
 * says why. Each removal is logged as it happens; a dry run lists the same and touches nothing.
 */
export async function pruneTraces(o: PruneOptions): Promise<PruneReport> {
  const f = fileOf(o.state);
  const report = (beforeBytes: number, removed: PruneReport['removed'], stopped?: string) => {
    const afterBytes = beforeBytes - removed.reduce((a, r) => a + r.bytes, 0);
    return {
      limitBytes: o.limitBytes,
      beforeBytes,
      afterBytes,
      removed,
      over: afterBytes > o.limitBytes,
      ...(stopped && { stopped }),
      log: f.log,
    };
  };
  let paths: string[];
  try {
    paths = [...(await entries(f.traces, TRACE)), ...(await entries(f.measurements, HEAP))];
  } catch (e) {
    if (e instanceof Unread) return report(0, [], e.message);
    throw e;
  }
  const held = await Promise.all(
    paths.map(async (path) => {
      const info = await lstat(path);
      return { path, bytes: await sizeOf(path), ms: info.mtimeMs, link: info.isSymbolicLink() };
    }),
  );
  const beforeBytes = held.reduce((a, e) => a + e.bytes, 0);
  if (beforeBytes <= o.limitBytes) return report(beforeBytes, []);
  let named: Set<string>;
  try {
    named = new Set((await holding(await pinsOf(f))).map((p) => p.trace));
    for (const name of await namedByRuns(f.measurements, o.project)) named.add(name);
  } catch (e) {
    if (e instanceof Unread || e instanceof SyntaxError) return report(beforeBytes, [], e.message);
    throw e;
  }
  const young = Date.now() - GRACE_MS;
  const mayGo = (e: (typeof held)[number]) =>
    !e.link && e.ms < young && !named.has(basename(e.path));
  let left = beforeBytes;
  const removed: PruneReport['removed'] = [];
  for (const e of held.filter(mayGo).sort((a, b) => a.ms - b.ms)) {
    if (left <= o.limitBytes) break;
    assertInside(o.state, e.path);
    if (!o.dryRun) {
      await rm(e.path, { recursive: true, force: true });
      await appendFile(f.log, `${new Date().toISOString()}\t${e.bytes}\t${basename(e.path)}\n`);
    }
    left -= e.bytes;
    removed.push({ name: basename(e.path), bytes: e.bytes });
  }
  return report(beforeBytes, removed);
}
