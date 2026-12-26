import { importFlows, ownReach } from '@appdyno/ops';
import { contextOf } from './allow.js';

/** What `importMaestro` takes: `run_flow import`'s arguments, read and written where the program names them. */
export type ImportMaestroOptions = {
  /** A Maestro `.yaml` file, with the files it runs, or a folder of them. */
  file: string;
  /** The folder to write in, each flow where its file stood; the same one for beside them. With none, nothing is written. */
  to?: string;
  /** Replace a file that is there: without it nothing is written where one is. */
  overwrite?: boolean;
  /** Texts no flow may hold: see `ConnectOptions`. */
  secrets?: string[];
};

/** What became of Maestro's files: the flows, and each command that is not the same in them. */
export type MaestroImport = {
  /** Each flow: the file it is made of, where it is written or would stand, and its text. */
  flows: { from: string; to: string; text: string; steps: number }[];
  /**
   * `none`: the command has no step, and an `unrecorded` line in its place fails a run there. `differs`: its step does
   * nearly the same. `why` says how, and `instead` what to write where there is an answer.
   */
  notes: {
    file: string;
    line: number;
    command: string;
    kind: 'differs' | 'none';
    why: string;
    instead?: string;
  }[];
  /** Every command read, by what became of it. */
  counts: { same: number; differs: number; none: number };
  /** Maestro's files that could not be read. */
  refused: { file: string; line: number; why: string }[];
  /** `.yaml` files that are no Maestro flow, or have nothing to run. */
  skipped: { file: string; why: string }[];
  /** What the folder's `config.yaml` says, and what does it here. */
  workspace: string[];
};

/**
 * Maestro's flows as `.flow` files, as `appdyno run-flow import` makes them, with no device. What throws is a file or a
 * folder with no Maestro flow in it, or a flow that would replace a file.
 */
export function importMaestro(options: ImportMaestroOptions): MaestroImport {
  const ctx = contextOf({ ...(options.secrets && { secrets: options.secrets }) });
  try {
    const { base: _, ...made } = importFlows(ownReach(ctx.policy), options);
    return made;
  } finally {
    ctx.close();
  }
}
