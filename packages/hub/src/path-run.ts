import { ToolError } from '@appdyno/ops';
import type { PathId, PathState } from './path-checks.js';
import { notePath, openPath } from './path-state.js';
import { pathOf } from './paths.js';

/** What a step's button reaches of the device's window: the calls its panes make, and its Flows pane's Record. */
export type PathWindow = {
  /** An op as a pane calls it, the person's own, on the window's session: what it said, or why it would not. */
  call: (
    op: string,
    args: Record<string, unknown>,
    app?: string,
  ) => Promise<{ ok: boolean; text: string; hint?: string; no?: true }>;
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
    readonly fix?: string,
  ) {
    super(fix ? `${said}: ${fix}` : said);
  }
}

/** The steps a goal's own button in Tests does, one after the other, once the goal is open. */
export const BEGINS: Partial<Record<PathId, readonly string[]>> = {
  reproduce_bug: ['start', 'keep', 'record'],
};
/** The steps a step's button goes on with: It Happened saves what was recorded, and replays it once. */
const GOES_ON: Record<string, readonly string[]> = { happened: ['happened', 'save', 'replay'] };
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
/** A step whose answer is what came of it, kept for the line under it. */
const ANSWERED: ReadonlySet<string> = new Set(['verdict']);
/** Where the Flows pane's own Record does the step, as a person's click there would: it writes what is in front. */
const BY_PANE: Record<string, (w: PathWindow) => boolean> = {
  record: (w) => !w.recording(),
  save: (w) => w.recording(),
};

/**
 * A step done in the hub's window, as its button asks: the calls the goal gives an agent, made as the window's panes
 * make them, so that what ticks it is what ticks an agent's; a recording by the Flows pane's own Record; a person's
 * word where the step is one. A goal opened with no app takes the one in front, where it is a person's own.
 */
export async function runStep(serial: string, id: string, s: PathState, w: PathWindow) {
  const step = pathOf(s.open.path).steps.find((st) => st.id === id);
  if (!step?.act)
    throw new ToolError(`${s.open.path} has no step ${id} a button does`, 'INVALID_ARGUMENT');
  if (WORD.has(id)) {
    notePath(serial, id);
    return;
  }
  if (BY_PANE[id]?.(w)) {
    await w.record().catch((e: unknown) => {
      const { message, hint } = e as Error & { hint?: string };
      throw new StepRefused(message, hint);
    });
    return;
  }
  let open = s.open;
  const front = open.app ? undefined : await w.front();
  if (front) {
    const opened = await openPath(serial, { path: open.path, dir: open.dir, app: front });
    if ('open' in opened) open = opened.open;
  }
  if (id === 'start' && !open.app) throw new StepRefused(NO_APP_TO_START);
  let said = '';
  for (const [i, { tool, args }] of (step.calls?.(open, s) ?? []).entries()) {
    const a = await w.call(tool, args, open.app);
    // a no after a call that went through is no "nothing was done": that call's work stands, as Run Twice's first run
    if (!a.ok) throw a.no && i > 0 ? new StepRefused(STOPPED) : new StepRefused(a.text, a.hint);
    said = a.text;
  }
  const [result] = said.split('\n');
  if (ANSWERED.has(id) && result) notePath(serial, id, { result });
}
