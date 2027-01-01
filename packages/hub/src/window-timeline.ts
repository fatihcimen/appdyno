import type { InputEvent, ViewerTold, WindowControl } from '@appdyno/core';
import type { ActivityLine } from '@appdyno/ops';
import type { WindowSession } from './controls.js';
import type { OwnAct } from './window-network-acts.js';

/** Keys typed come faster than a person reads: what goes on is told again this far apart, and as it stands at the end. */
const GOES_ON_MS = 250;

/** What gives a person's own acts: the requests' side keeps them, so that both name one act alike. */
type Acts = {
  input(e: InputEvent): OwnAct | undefined;
  heard(line: ActivityLine): OwnAct | undefined;
};

/**
 * The timeline under a window's device: a person's own acts told to it, each once and again as it goes on. An agent's
 * calls, the requests, the log and the readings reach the window by their own messages, which the timeline reads too.
 */
export function windowTimeline(session: () => Pick<WindowSession, 'tell'>, acts: Acts) {
  let waiting: OwnAct | undefined;
  let told: number | undefined;
  let timer: NodeJS.Timeout | undefined;

  const tell = (act: OwnAct) => {
    const { id, at, ms, said, on, touched } = act;
    const mine = [{ id, at, ms, said, ...(on && { on }), ...(touched && { touched }) }];
    session().tell({ op: 'timeline', mine } satisfies ViewerTold<'timeline'> & { op: 'timeline' });
  };
  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    if (waiting) tell(waiting);
    waiting = undefined;
  };
  const take = (act: OwnAct | undefined) => {
    if (!act) return;
    if (act.id === told) {
      waiting = act;
      timer ??= setTimeout(flush, GOES_ON_MS).unref();
      return;
    }
    flush();
    told = act.id;
    tell(act);
  };

  return {
    input: (e: InputEvent) => take(acts.input(e)),
    heard: (line: ActivityLine) => take(acts.heard(line)),

    /** The timeline shows or hides, which the log's and the requests' readers heard before; false: another's. */
    onWindow: (m: WindowControl): boolean => m.op === 'paneWatch' && m.pane === 'timeline',

    /** The window closed: nothing more is told. */
    end() {
      clearTimeout(timer);
      waiting = undefined;
    },
  };
}
