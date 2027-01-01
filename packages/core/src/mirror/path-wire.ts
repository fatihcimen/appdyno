/**
 * A goal on a device as a window shows it: each step's words, its tick, what came of it, and, where the kind of device
 * is known, whether a run of what the step names is recorded on that kind and when, or it is only supported.
 */
export type PathView = {
  path: string;
  title: string;
  dir: string;
  began: string;
  /** The app it is about, and what a slowdown is measured by. */
  app?: string;
  measure?: string;
  /** The step the hub's window is doing now, at its button's ask. */
  doing?: string;
  /** Which of its runs that step is at, where it takes several: `at` of `of`; `waits`: for this Mac to quiet down first. */
  run?: { at: number; of: number; waits?: true };
  /**
   * The step the hub's window could not do, asked for last: why, and what to do about it where that is known; `stopped`:
   * its person ended it there.
   */
  failed?: { step: string; said: string; fix?: string; stopped?: true };
  /** Its person pressed Stop: it ends once what cannot be left half done is over. */
  stopping?: true;
  /** The two builds a comparison installs by itself: each by its file, or none for the one that was on the device. */
  builds?: {
    old: { file?: string; version?: string; made?: number };
    new: { file?: string; version?: string; made?: number };
  };
  /** What is done is being recorded now: since when, and how many of the last seconds a flight recorder keeps. */
  recording?: { since: string; last?: number };
  steps: {
    id: string;
    title: string;
    why: string;
    doneWhen: string;
    person: boolean;
    optional: boolean;
    done: boolean;
    said?: string;
    seen?: { what: string; verified: boolean; date?: string };
    /** The pane of the device's Inspector that does it, where one does. */
    pane?: string;
    /** The words of the hub's button that does it, where the hub does: what an agent calls, or a person's word on it. */
    act?: string;
    /** A command it hands the person, whole, as they would run it from the top of the repository. */
    command?: string;
  }[];
};

/**
 * What the hub's window asks of a goal on a device: open one, close it, have a step done, or be told where it stands.
 * `begin` opens one and does the steps its own button in Tests promises, or those that go on from `step`, the goal open
 * there gone on with; with `builds`, a comparison's two are installed and measured one after the other, which `stop`
 * ends. It joins `HubAction` with the window's code that sends it, as the test of the wire holds each
 * member to that code.
 */
export type PathAsk = {
  action: 'path';
  do: 'open' | 'begin' | 'close' | 'step' | 'state' | 'stop';
  serial: string;
  path?: string;
  step?: string;
  /** What a goal opens with, where it takes one: its app, the flow a test is made of, what a slowdown is measured by. */
  app?: string;
  flow?: string;
  measure?: string;
  /** The files of the two builds to compare: with no old one, the build on the device now is the old one. */
  builds?: { old?: string; new: string };
};

/**
 * Where a goal on a device stands, as the window is told it, or the other goal open there that it asked over. It joins
 * `ViewerOrder` with the window's code that reads it.
 */
export type PathTold = { op: 'path'; serial: string; view?: PathView; other?: string };
