import type { WindowControl } from '@appdyno/core';
import type { windowInspector } from './inspect.js';

/**
 * What of a window wants its screen read. A covered or minimised window shows no one what it reads, but a recording
 * takes what an agent does under it.
 */
export function windowReads(want: (on: boolean) => void) {
  const shown = new Set<string>();
  let recording = false;
  let inSight = true;
  const tell = () => want(recording || (inSight && shown.size > 0));
  return {
    recording(on: boolean) {
      recording = on;
      tell();
    },
    sight(on: boolean) {
      inSight = on;
      tell();
    },
    /** A pane that shows the screen's elements, or the pointer's: each wants it read while it shows. */
    pane(name: string, on: boolean) {
      if (on) shown.add(name);
      else shown.delete(name);
      tell();
    },
    end() {
      shown.clear();
      recording = false;
      tell();
    },
  };
}

/** What of the screen the window shows: true, it is these reads' alone; false, another part's too; else none of theirs. */
export function windowShows(
  reads: ReturnType<typeof windowReads>,
  inspector: ReturnType<typeof windowInspector>,
  wake: () => void,
) {
  let auditing = false;
  return {
    onWindow(m: WindowControl): boolean | undefined {
      if (m.op === 'sight') {
        reads.sight(m.on);
        return false;
      }
      const accessibility = m.op === 'paneWatch' && m.pane === 'accessibility';
      if (m.op === 'inspect' || accessibility) {
        if (accessibility) auditing = m.on;
        else inspector.pointing(m.on);
        inspector.audits(auditing);
        if (m.on) wake();
        reads.pane(accessibility ? 'accessibility' : 'inspect', m.on);
        return true;
      }
      // the Views and Data panes read again as each screen settles, which the follower reads while one shows
      if (m.op === 'paneWatch' && (m.pane === 'views' || m.pane === 'data')) {
        reads.pane(m.pane, m.on);
        return false;
      }
      return undefined;
    },
    end() {
      auditing = false;
      reads.end();
    },
  };
}
