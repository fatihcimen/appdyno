import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative } from 'node:path';
import {
  deviceState,
  installedApp,
  must,
  notePromptTried,
  readState,
  versionSaid,
  type PathView,
} from '@appdyno/core';
import { parseFlow, refusedRun, RunRecord } from '@appdyno/flows';
import {
  activitySince,
  DEFAULT_FLIGHT_SECONDS,
  flightFolder,
  flowRecordings,
  REPRO_FLOW,
  type Session,
} from '@appdyno/ops';
import {
  loadAnswer,
  loadBaseline,
  MIN_BASELINE_RUNS,
  runFiles,
  runKeys,
  runsIn,
} from '@appdyno/perf';
import { z } from 'zod';
import {
  PATH_IDS,
  scenarioOf,
  type KeptRun,
  type OpenPath,
  type PathState,
  type StepNote,
} from './path-checks.js';
import { pathOf } from './paths.js';
import { CAPABILITY_WORDS, seenOn, type DeviceKind } from './path-verified.js';

const Note = z.object({
  at: z.number(),
  result: z.string().optional(),
  file: z.string().optional(),
});

const Build = z.object({
  file: z.string().optional(),
  version: z.string().optional(),
  made: z.number().optional(),
});

const Open: z.ZodType<OpenPath> = z.object({
  path: z.enum(PATH_IDS),
  dir: z.string(),
  began: z.number(),
  app: z.string().optional(),
  flow: z.string().optional(),
  measure: z.string().optional(),
  perf: z.string().optional(),
  found: z
    .object({
      pid: z.string().optional(),
      build: z.string().optional(),
      installed: z.string().optional(),
    })
    .optional(),
  builds: z.object({ old: Build, new: Build, put: z.string().optional() }).optional(),
  steps: z.record(z.string(), Note),
});

/** The path open on each device, one at a time: the hub and a client's server each read and write it. */
const openPaths = deviceState('paths', Open);

/** What the device says of the path's app now: its process, where it runs, its build, and which install of it that is. */
export type AppLook = {
  pid(app: string): Promise<string | undefined>;
  build(app: string): Promise<string | undefined>;
  installed?(app: string): Promise<string | undefined>;
};

const readBy = async (look: AppLook, app: string) => ({
  pid: await look.pid(app),
  build: await look.build(app),
  installed: await look.installed?.(app),
});

/** A session's look at an app: a device that gives no process id says only that it runs. */
export const lookOf = (s: Pick<Session, 'device'>): AppLook => {
  /** Its build and its install are one read of the device. */
  let read: { app: string; info: ReturnType<typeof installedApp> } | undefined;
  return {
    pid: async (app) =>
      s.device.appPid
        ? s.device.appPid(app)
        : (await s.device.appRunning(app))
          ? 'running'
          : undefined,
    build: async (app) => {
      read = { app, info: installedApp(s.device.apps, app) };
      return versionSaid(await read.info);
    },
    installed: async (app) => {
      const info = await (read?.app === app ? read.info : installedApp(s.device.apps, app));
      read = undefined;
      return info && 'installed' in info ? info.installed : undefined;
    },
  };
};

export type Opened =
  /** `closed`: the path `fresh` closed to open this one. */
  | { open: OpenPath; was: 'opened' | 'continued'; closed?: OpenPath }
  /** Another path is open there, or this one on another file, app or measure, which `differs` names: nothing changed. */
  | { other: OpenPath; differs?: 'app' | 'flow' | 'measure' };

/** What the open path was asked with that this ask names otherwise. */
const differing = (o: OpenPath, want: Partial<OpenPath>) =>
  (['app', 'flow', 'measure'] as const).find(
    (k) => want[k] !== undefined && o[k] !== undefined && want[k] !== o[k],
  );

/** The path open on a device, as its file holds it. */
export const pathOn = (serial: string) => openPaths.read(serial);

/**
 * A path on a device: opened, the same one gone on with, or what is open there left as it is. `want` holds what the
 * asker named, and only that is held against the open one; `app` is the one a new path opens with where none is named.
 * `fresh` closes what is open and opens this one. Opening reads the app as the path finds it, where `look` is given.
 */
export async function openPath(
  serial: string,
  want: Omit<OpenPath, 'began' | 'steps' | 'found'>,
  { look, fresh = false, app = want.app }: { look?: AppLook; fresh?: boolean; app?: string } = {},
): Promise<Opened> {
  const found =
    (fresh || !openPaths.read(serial)) && look && app ? await readBy(look, app) : undefined;
  const result: { opened?: Opened } = {};
  openPaths.update(serial, (o) => {
    const differs = o && !fresh ? differing(o, want) : undefined;
    if (o && !fresh && (o.path !== want.path || differs)) {
      result.opened = { other: o, ...(differs && { differs }) };
      return o;
    }
    const goOn = o && !fresh;
    const open = goOn
      ? { ...want, ...o }
      : { ...want, ...(app && { app }), began: Date.now(), steps: {}, ...(found && { found }) };
    result.opened = { open, was: goOn ? 'continued' : 'opened', ...(o && fresh && { closed: o }) };
    return open;
  });
  // a goal is a prompt, whoever opened it: the hub's welcome ticks it
  if (result.opened && 'was' in result.opened) notePromptTried();
  return must(result.opened, 'the path');
}

/** What a step left, written by whoever did it; nothing when no path is open there. */
export const notePath = (serial: string, step: string, note: Omit<StepNote, 'at'> = {}) =>
  openPaths.update(
    serial,
    (o) => o && { ...o, steps: { ...o.steps, [step]: { at: Date.now(), ...note } } },
  );

/** The new build of a comparison is on the device, which says so of its install. */
export const notePut = (serial: string, put: string | undefined) =>
  openPaths.update(
    serial,
    (o) => o && { ...o, ...(o.builds && put && { builds: { ...o.builds, put } }) },
  );

export const closePath = (serial: string) => openPaths.remove(serial);

const mtime = (path: string) => {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return undefined;
  }
};

/** The git repository a file is in: the folder with a `.git`, its own or one above it. */
function repositoryOf(file: string) {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) return dir;
    if (dirname(dir) === dir) return undefined;
  }
}

/** A path as a job checked out from its repository names it: from the repository's top. */
const fromRepository = (path: string) => {
  const top = isAbsolute(path) ? repositoryOf(path) : undefined;
  return top ? relative(top, path) || '.' : path;
};

/** The path's flow file as read now. */
function flowAt(file: string | undefined): PathState['flow'] {
  const at = file === undefined ? undefined : mtime(file);
  if (file === undefined || at === undefined) return undefined;
  const inRepo = repositoryOf(file) !== undefined;
  try {
    return { at, parsed: parseFlow(readFileSync(file, 'utf8')), inRepository: inRepo };
  } catch (e) {
    return { at, error: (e as Error).message, inRepository: inRepo };
  }
}

/** The folder's files, and the test runs kept in its folders, oldest first. */
function folderOf(dir: string) {
  const files: Record<string, number> = {};
  const runs: KeptRun[] = [];
  const entries = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : [];
  for (const e of entries) {
    const path = join(dir, e.name);
    if (e.isFile()) files[e.name] = mtime(path) ?? 0;
    const run = e.isDirectory() && existsSync(join(path, 'run.json')) ? readRun(path) : undefined;
    if (run) runs.push(run);
  }
  return { files, runs: runs.sort((a, b) => a.began - b.began) };
}

function readRun(folder: string): KeptRun | undefined {
  const record = readState(join(folder, 'run.json'), RunRecord);
  // a run the person said no to reproduced nothing, and passed nothing twice
  if (!record || refusedRun(record)) return undefined;
  const failure = record.cases.flatMap((c) => c.attempts.at(-1)?.failure ?? [])[0];
  return {
    began: Date.parse(record.began),
    passed: record.verdict === 'PASS',
    ...(failure && { failed: failure.n === undefined ? failure.message : `step ${failure.n}` }),
  };
}

/** What the gate keeps of the app's scenario, on any device class: a baseline, the runs and the why-answers by time. */
async function perfOf(o: OpenPath, measurements: string, perfDir: string) {
  if (!o.app) return undefined;
  const keys = await runKeys(measurements, { app: o.app, scenario: scenarioOf(o) });
  const runs: number[] = [];
  const why: number[] = [];
  let baseline = false;
  for (const k of keys) {
    baseline ||= runsIn(await loadBaseline(o.perf ?? perfDir, k)) >= MIN_BASELINE_RUNS;
    for (const f of await runFiles(measurements, k))
      runs.push(mtime(join(measurements, 'runs', k.app, k.scenario, k.deviceClass, f)) ?? 0);
    const answer = await loadAnswer(measurements, k);
    if (answer) why.push(Date.parse(answer.at));
  }
  return { baseline, runs, why };
}

/**
 * The path open on a device with what is there now, for its steps' `done`. `look` asks the device about the app; left
 * out, nothing of the device is read. What it sees first is kept in the file: when the recording was open, and when
 * the new build was.
 */
export async function pathState(
  serial: string,
  o: { look?: AppLook; measurements?: string; perfDir?: string } = {},
): Promise<PathState | undefined> {
  const open = openPaths.read(serial);
  if (!open) return undefined;
  const recording = flowRecordings.read(serial);
  const flight = mtime(flightFolder(serial));
  const flowFile =
    open.path === 'reproduce_bug'
      ? join(open.dir, REPRO_FLOW)
      : open.path === 'make_regression_test'
        ? open.flow
        : undefined;
  const app = open.app;
  const state: PathState = {
    open,
    calls: activitySince(serial, open.began).map((l) => ({
      tool: l.tool,
      at: l.at,
      ok: l.ok,
      args: (l.args ?? {}) as Record<string, unknown>,
    })),
    ...(recording?.running && { recording: { steps: recording.steps.length } }),
    flying: flight !== undefined && flight >= open.began,
    ...folderOf(open.dir),
    ...(flowFile !== undefined && { flow: flowAt(flowFile) }),
    ...(o.look && app && { device: await readBy(o.look, app) }),
    ...(open.path === 'check_slowdown' &&
      o.measurements &&
      o.perfDir && { perf: await perfOf(open, o.measurements, o.perfDir) }),
  };
  return { ...state, open: firstSeen(serial, state) };
}

/** Steps whose truth the device alone tells, kept once seen: the device need not be asked again. */
const SEEN_ONCE: ReadonlySet<string> = new Set(['start', 'install']);

/** What only seeing it says when it happened, kept in the file: a recording open, a restart, a new build. */
function firstSeen(serial: string, s: PathState): OpenPath {
  const seen = [
    ...(s.open.path === 'reproduce_bug' && s.recording ? ['record'] : []),
    ...pathOf(s.open.path)
      .steps.filter((st) => SEEN_ONCE.has(st.id) && st.done(s))
      .map((st) => st.id),
  ].filter((id) => !s.open.steps[id]);
  if (seen.length === 0) return s.open;
  const at = Date.now();
  const notes = Object.fromEntries(seen.map((id) => [id, { at }]));
  return openPaths.update(serial, (o) => o && { ...o, steps: { ...notes, ...o.steps } }) ?? s.open;
}

/** Each step of the path with whether it is done, and what came of it. */
export const ticks = (s: PathState) =>
  pathOf(s.open.path).steps.map((st) => ({ id: st.id, done: st.done(s), said: st.said?.(s) }));

/**
 * The path as a window or a program shows it: each step's words, its tick and what came of it, the words of the hub's
 * button that does it, and, given the kind of device, whether a run of what it names is recorded on that kind, or it is
 * only supported. `now`: the step the hub's window is doing and which of its runs, or the one it could not.
 */
export function viewOf(
  s: PathState,
  kind?: DeviceKind,
  now: Pick<PathView, 'doing' | 'run' | 'failed' | 'stopping'> = {},
): PathView {
  const path = pathOf(s.open.path);
  const since = s.recording && s.open.steps.record?.at;
  return {
    path: path.id,
    title: path.shown,
    dir: s.open.dir,
    began: new Date(s.open.began).toISOString(),
    ...(s.open.app && { app: s.open.app }),
    ...(s.open.measure && { measure: s.open.measure }),
    ...(now.doing && { doing: now.doing }),
    ...(now.run && { run: now.run }),
    ...(now.failed && { failed: now.failed }),
    ...(now.stopping && { stopping: true }),
    ...(s.open.builds && { builds: { old: s.open.builds.old, new: s.open.builds.new } }),
    ...(since && {
      recording: {
        since: new Date(since).toISOString(),
        ...(s.flying && { last: DEFAULT_FLIGHT_SECONDS }),
      },
    }),
    steps: path.steps.map((st) => {
      const command = st.command?.(s.open).map(fromRepository).join(' ');
      const needs = typeof st.needs === 'function' ? st.needs(s.open) : st.needs;
      const seen = needs && kind ? seenOn(needs, kind) : undefined;
      const said = st.said?.(s);
      return {
        id: st.id,
        title: st.title,
        why: st.why,
        doneWhen: st.doneWhen,
        person: st.person === true,
        optional: st.optional === true,
        done: st.done(s),
        ...(said && { said }),
        ...(st.pane && { pane: st.pane }),
        ...(st.act && { act: st.act }),
        ...(command && { command }),
        ...(needs &&
          kind && {
            seen: {
              what: CAPABILITY_WORDS[needs],
              verified: seen !== undefined,
              ...(seen && { date: seen.date }),
            },
          }),
      };
    }),
  };
}
