import type { WindowControl } from '@appdyno/core';
import type { WindowSession } from './controls.js';

/** The most deeds kept to be taken back: the oldest goes first. */
const MOST = 20;
export const UNDO_GONE = 'That can no longer be undone';

/** What puts each deed back, by its number, whichever window of this process did it: no two have one. */
const kept = new Map<number, (m: Undone) => unknown>();
let last = 0;

/** The controls whose deeds are put back: the window has its words for each by its name. */
export type Undoes =
  | 'auditBaselineUpdate'
  | 'dataPush'
  | 'dataSet'
  | 'figma'
  | 'networkRuleRemove'
  | 'networkStart'
  | 'networkStop';

/** What a window says as it takes a deed back: `file`, where what is put back is a file a person chose a place for. */
export type Undone = { file?: string | undefined };

/**
 * A deed a window did at once, with no question first, by the control `undoes` names, and how it is put back: its answer
 * carries the number, and the window offers Undo by it. What putting it back takes, a value the window shows hidden
 * among it, stays in this process, for `forMs` where it is not to stay longer.
 */
export const undoable = (undoes: Undoes, back: (m: Undone) => unknown, forMs?: number) => {
  const id = (last += 1);
  kept.set(id, back);
  for (const old of kept.keys()) if (kept.size > MOST) kept.delete(old);
  if (forMs !== undefined) setTimeout(() => kept.delete(id), forMs).unref();
  return { undo: id, undoes };
};

/** A deed put back by its number, once; refused where nothing is kept of it any more. */
export async function takeBack(id: number | undefined, m: Undone = {}) {
  const back = id === undefined ? undefined : kept.get(id);
  if (!back) throw new Error(UNDO_GONE);
  kept.delete(Number(id));
  await back(m);
}

/** What a person takes back in a device's window, told why where it could not be. */
export const windowUndo = (window: () => Pick<WindowSession, 'tell'>) => ({
  onWindow: (m: WindowControl) => {
    if (m.op !== 'control' || m.name !== 'undo') return false;
    takeBack(m.id, { file: m.file }).catch((e: unknown) => {
      window().tell({ op: 'toast', text: e instanceof Error ? e.message : String(e) });
    });
    return true;
  },
});
