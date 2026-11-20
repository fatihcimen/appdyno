import { ToolError } from '@appdyno/ops';
import type { PathState } from './path-checks.js';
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
  /** The Flows pane's Record, as a click on it: a recording begins, or the one running stops and is saved. */
  record: () => void;
  recording: () => boolean;
  /** The app in front, where it is a person's own. */
  front: () => Promise<string | undefined>;
  /** What a goal's steps began in the window ends with the goal: the flight recorder it runs, where it runs one. */
  end: () => Promise<void>;
};

/** A step whose op the person, asked in the window, did not allow, after a call of its own that was done. */
export const STOPPED = 'Stopped: its question in the window got no yes';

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
    w.record();
    return;
  }
  let open = s.open;
  const front = open.app ? undefined : await w.front();
  if (front) {
    const opened = await openPath(serial, { path: open.path, dir: open.dir, app: front });
    if ('open' in opened) open = opened.open;
  }
  let said = '';
  for (const [i, { tool, args }] of (step.calls?.(open, s) ?? []).entries()) {
    const a = await w.call(tool, args, open.app);
    // a no after a call that went through is no "nothing was done": that call's work stands, as Run Twice's first run
    if (!a.ok) throw new Error(a.no && i > 0 ? STOPPED : a.hint ? `${a.text}: ${a.hint}` : a.text);
    said = a.text;
  }
  const [result] = said.split('\n');
  if (ANSWERED.has(id) && result) notePath(serial, id, { result });
}
