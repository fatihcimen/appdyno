/**
 * A goal on a device as a window shows it: each step's words, its tick, what came of it, and, where the kind of device
 * is known, whether a run of what the step names is recorded on that kind and when, or it is only supported.
 */
export type PathView = {
  path: string;
  title: string;
  dir: string;
  began: string;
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
  }[];
};

/**
 * What the hub's window asks of a goal on a device: open one, close it, have a step done, or be told where it stands.
 * It joins `HubAction` with the window's code that sends it, as the test of the wire holds each member to that code.
 */
export type PathAsk = {
  action: 'path';
  do: 'open' | 'close' | 'step' | 'state';
  serial: string;
  path?: string;
  step?: string;
  /** What a goal opens with, where it takes one: its app, the flow a test is made of, what a slowdown is measured by. */
  app?: string;
  flow?: string;
  measure?: string;
};

/**
 * Where a goal on a device stands, as the window is told it, or the other goal open there that it asked over. It joins
 * `ViewerOrder` with the window's code that reads it.
 */
export type PathTold = { op: 'path'; serial: string; view?: PathView; other?: string };
