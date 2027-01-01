import { ToolError } from '@appdyno/ops';
import { MIN_BASELINE_RUNS } from '@appdyno/perf';
import type { PathCall, PathId, PathState } from './path-checks.js';
import { otherApp, PUTS } from './path-builds.js';
import { notePath, notePut, openPath } from './path-state.js';
import { pathOf } from './paths.js';

/** How far a step that measures more than once is: the run it is at, of how many; `waits`, for this Mac to quiet down. */
export type Run = { at: number; of: number; waits?: true };

/**
 * A build put on the device: the app it is of and what the device says of that install; or why it did not go, and what
 * to do.
 */
export type PutBuild = {
  ok: boolean;
  text: string;
  hint?: string;
  app?: string;
  installed?: string;
};

/** What a step's button reaches of the device's window: the calls its panes make, and its Flows pane's Record. */
export type PathWindow = {
  /** An op as a pane calls it, the person's own, on the window's session: what it said, or why it would not. */
  call: (
    op: string,
    args: Record<string, unknown>,
    app?: string,
  ) => Promise<{ ok: boolean; text: string; hint?: string; no?: true }>;
  /**
   * A step's measures, one after the other, which have the device to themselves: `busy` where the Mac was too busy for a
   * number to stand by, and nothing where the Performance pane's Stop ended them.
   */
  measure: (
    calls: PathCall[],
    app: string | undefined,
    at: (run: Run) => void,
  ) => Promise<{ busy?: boolean } | undefined>;
  /** The measure under way ends at its next call to the device, as by that pane's Stop. */
  stop: () => void;
  /** A build a comparison puts over what is there, its data kept: what came of it, as `PutBuild` says it. */
  install: (file: string) => Promise<PutBuild>;
  /** The Flows pane's Record, as a click on it: settled once a recording runs, or once the one running is saved. */
  record: () => Promise<void>;
  recording: () => boolean;
  /** The app in front, where it is a person's own. */
  front: () => Promise<string | undefined>;
  /** What a goal's steps began in the window ends with the goal: the flight recorder it runs, where it runs one. */
  end: () => Promise<void>;
};

/** A step whose op the person, asked in the window, did not allow, after a call of its own that was done. */
export const STOPPED = 'Stopped: its question in the window got no yes';

/** A goal's app is to start again, and there is none: none was chosen, and none of the person's is in front. */
export const NO_APP_TO_START =
  'No app of yours is in front. Open it on the device, or choose it in Tests.';
/** A device chosen a moment ago that did not come up in the hub's window. */
export const NO_WINDOW =
  'The device did not come up here. Choose it in the sidebar, then try again.';

/** A step that would not be done: what was said of it, and what to do where that is known. */
export class StepRefused extends Error {
  constructor(
    readonly said: string,
    /** What to do, where it is known: a tool's hint, said where a person's words for it are known, or those words. */
    readonly fix?: string,
    readonly theirs = false,
  ) {
    super(fix ? `${said}: ${fix}` : said);
  }
}

/** The steps a goal's own button in Tests does, one after the other, once the goal is open. */
export const BEGINS: Partial<Record<PathId, readonly string[]>> = {
  reproduce_bug: ['start', 'keep', 'record'],
  check_slowdown: ['measure-before'],
};
/**
 * The steps a step's button goes on with: It Happened saves what was recorded, and replays it once; the new build, once
 * measured, is compared with the old one.
 */
const GOES_ON: Record<string, readonly string[]> = {
  happened: ['happened', 'save', 'replay'],
  'measure-after': ['measure-after', 'verdict'],
};
export const stepsOf = (id: string): readonly string[] => GOES_ON[id] ?? [id];

/** Whether a step on the way is needless as things stand: the app is not started again under a recording. */
const NEEDLESS: Record<string, (s: PathState) => boolean> = {
  start: (s) => s.recording !== undefined,
  keep: (s) => s.flying,
  record: (s) => s.recording !== undefined,
  save: (s) => s.flow?.parsed !== undefined,
};
export const needless = (id: string, s: PathState) => NEEDLESS[id]?.(s) ?? false;

/** A person's word on a step, which its `done` reads: the button says it, and nothing else of the hub does. */
const WORD: ReadonlySet<string> = new Set(['fragile', 'clean', 'ci']);
/** The steps that measure: the device is asked nothing else while one is under way. */
export const MEASURES: ReadonlySet<string> = new Set(['measure-before', 'measure-after']);
/** What a measure needs an app for: a flow may start one itself. */
const NEEDS_APP = (id: string, s: PathState) =>
  id === 'start' || (MEASURES.has(id) && !s.open.measure?.endsWith('.flow'));
/**
 * A step's measures as the window makes them: the new build's as many times as the old one's, so that an answer counts
 * the same for both, and each once, as what would measure one again is this Mac's load, which is waited for before each.
 */
function asWindow(id: string, calls: PathCall[]): PathCall[] {
  const once = calls.map((c) =>
    c.tool === 'compare_performance' || c.args.baseline === true
      ? c
      : { ...c, args: { ...c.args, remeasure: 0 } },
  );
  return id === 'measure-after' ? (Array(MIN_BASELINE_RUNS).fill(once).flat() as PathCall[]) : once;
}

/** Not measured, or no number of it can be held to: what a person reads where two builds cannot be told apart too. */
const BUSY = 'This Mac was too busy for a fair measure. Measure again when it is quiet.';
const MEASURE_ENDED = 'Measure stopped';
/** A measure needs the device to itself, and taking over from an agent leaves it held. */
const HELD =
  'An agent or another run is using this device. Measure once it is done, or choose another device.';
const RECORDS = 'A measure restarts the app: stop the recording first';
/** A step whose answer is what came of it, kept for the line under it. */
const ANSWERED: ReadonlySet<string> = new Set(['verdict']);
/** Where the Flows pane's own Record does the step, as a person's click there would: it writes what is in front. */
const BY_PANE: Record<string, (w: PathWindow) => boolean> = {
  record: (w) => !w.recording(),
  save: (w) => w.recording(),
};

/** What the window threw, as the step says it. */
const refused = (e: unknown): never => {
  const { message, hint, code } = e as Error & { hint?: string; code?: string };
  throw code === 'DEVICE_CLAIMED' ? new StepRefused(HELD) : new StepRefused(message, hint);
};

/** A build of a comparison put on the device, where nothing is recorded there: what it installs is of the goal's app. */
async function putBuild(serial: string, id: string, file: string, s: PathState, w: PathWindow) {
  if (w.recording()) throw new StepRefused(RECORDS);
  const { ok, text, hint, app, installed } = await w.install(file).catch(refused);
  if (!ok) throw new StepRefused(text, hint, true);
  // a bundle's app is known only as it is installed
  if (app && s.open.app && app !== s.open.app) throw new StepRefused(otherApp(app, s.open.app));
  notePath(serial, id);
  if (id === 'install') notePut(serial, installed);
}

/**
 * A step done in the hub's window, as its button asks: the calls the goal gives an agent, made as the window's panes
 * make them, so that what ticks it is what ticks an agent's; a recording by the Flows pane's own Record; a person's
 * word where the step is one; a build of a comparison, installed from its file. A goal opened with no app takes the one
 * in front, where it is a person's own.
 */
export async function runStep(
  serial: string,
  id: string,
  s: PathState,
  w: PathWindow,
  at: (run: Run) => void = () => undefined,
) {
  const step = pathOf(s.open.path).steps.find((st) => st.id === id);
  const which = s.open.builds && PUTS[id];
  if (!step?.act && !which)
    throw new ToolError(`${s.open.path} has no step ${id} a button does`, 'INVALID_ARGUMENT');
  if (WORD.has(id)) {
    notePath(serial, id);
    return;
  }
  if (BY_PANE[id]?.(w)) {
    await w.record().catch(refused);
    return;
  }
  const file = which && s.open.builds?.[which].file;
  if (file) return putBuild(serial, id, file, s, w);
  let open = s.open;
  const front = open.app ? undefined : await w.front();
  if (front) {
    const opened = await openPath(serial, { path: open.path, dir: open.dir, app: front });
    if ('open' in opened) open = opened.open;
  }
  if (NEEDS_APP(id, s) && !open.app) throw new StepRefused(NO_APP_TO_START);
  const calls = step?.calls?.(open, s) ?? [];
  if (MEASURES.has(id)) {
    if (w.recording()) throw new StepRefused(RECORDS);
    const measured = await w.measure(asWindow(id, calls), open.app, at).catch(refused);
    if (!measured) throw new StepRefused(MEASURE_ENDED);
    if (measured.busy) throw new StepRefused(BUSY);
    return;
  }
  let said = '';
  for (const [i, { tool, args }] of calls.entries()) {
    const a = await w.call(tool, args, open.app);
    // a no after a call that went through is no "nothing was done": that call's work stands, as Run Twice's first run
    if (!a.ok) throw a.no && i > 0 ? new StepRefused(STOPPED) : new StepRefused(a.text, a.hint);
    said = a.text;
  }
  const [result] = said.split('\n');
  if (ANSWERED.has(id) && result) notePath(serial, id, { result });
}
