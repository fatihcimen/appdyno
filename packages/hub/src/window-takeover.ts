import type { MirrorSession, WindowControl } from '@appdyno/core';
import { handBack, notesOf, takenOver, takeOver, tellAgent, untellAgent } from '@appdyno/ops';

/** A word an agent read stays in the window this long, by whom. */
export const READ_SHOWN_MS = 10_000;

/**
 * What a person does about an agent in a device's window: takes the device over, which has what the agent sends wait
 * until it is handed back, and leaves it a word for its next answer. The device is handed back as the window ends.
 */
export function windowTakeover(
  serial: string,
  window: () => Pick<MirrorSession, 'tell'>,
  named: (said: string) => string = (said) => said,
) {
  let mine = false;
  let shown = '[]';
  const tell = () => window().tell({ op: 'taken', on: mine });
  const look = (anew = false) => {
    // handed back from its row in the hub or from the menu bar, which this window hears of here
    if (mine && !takenOver(serial)) {
      mine = false;
      tell();
    }
    const now = Date.now();
    const notes = notesOf(serial).filter((n) => {
      const past = n.read !== undefined && now - n.read >= READ_SHOWN_MS;
      if (past) untellAgent(serial, n.id);
      return !past;
    });
    const said = JSON.stringify(notes);
    if (said === shown && !(anew && notes.length > 0)) return;
    shown = said;
    // a server writes down the name its client gave itself: the window has it as everywhere else
    window().tell({
      op: 'notes',
      notes: notes.map((n) => (n.by ? { ...n, by: named(n.by) } : n)),
    });
  };
  return {
    onWindow: (m: WindowControl) => {
      if (m.op !== 'control') return false;
      switch (m.name) {
        case 'takeOver':
          takeOver(serial);
          mine = true;
          tell();
          return true;
        case 'handBack':
          handBack(serial);
          mine = false;
          tell();
          return true;
        case 'tellAgent':
          if (m.text.trim()) tellAgent(serial, m.text);
          look();
          return true;
        case 'untellAgent':
          untellAgent(serial, m.note);
          look();
          return true;
        default:
          return false;
      }
    },
    /** Whether an agent read what was left for it, or the device was handed back elsewhere, with the device's calls. */
    look: () => look(),
    /** All of it again, to a viewer that came up anew and knows none of it. */
    again: () => {
      if (mine) tell();
      look(true);
    },
    /** Hands the device back where the person still has it, and says whether they had. */
    end: () => {
      const had = mine;
      if (mine) handBack(serial);
      mine = false;
      return had;
    },
  };
}
