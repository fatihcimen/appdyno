import { isAbsolute, join } from 'node:path';
import { parseFlow, stepLine, type Flow, type FlowStep } from '@appdyno/flows';
import { readRun, readWhose, type RunRecord } from '@appdyno/ops';
import { failedWith, type Says } from './flow-words.js';

/** A test that failed or did not run, for the page its run was started on: a line of its own, and a way to its step. */
export type RunFailure = {
  /** The run by its record's id, as a later one may take its folder, and the test's place in it. */
  run: string;
  case: number;
  name: string;
  /** Why it failed, with what its step looked for. */
  says: Says;
  /** The step it failed at, of its `setup` file where that is said; none where no step ran. */
  step?: number;
  setup?: true;
  device: string;
};

/** How many of a run's failures its row says: the others are in its report. */
const SAID = 3;

type Case = RunRecord['cases'][number];

/** The go that settled how a test ended is the last that failed. */
const failureOf = (c: Case) => c.attempts.findLast((a) => a.failure)?.failure;

/** A step's own words, after where it stands in its file. */
export const ownWords = (message: string) => message.replace(/^(?:.* )?line \d+, step \d+: /, '');

/** A step read back from its line, as a record keeps it; none where this version reads no such line. */
function stepIn(line: string | undefined): FlowStep | undefined {
  try {
    return line === undefined ? undefined : parseFlow(line).steps[0];
  } catch {
    return undefined;
  }
}

/**
 * The tests that failed in the run a folder holds, then those that did not run, a few at most: a person sees what to
 * look at without its report. None of a folder that holds no whole run, as one just stopped: its count has said it.
 */
export function failuresOf(folder: string): RunFailure[] {
  let r: RunRecord;
  try {
    r = readRun(folder);
  } catch {
    return [];
  }
  const of = (outcome: Case['outcome']) => r.cases.filter((c) => c.outcome === outcome);
  const fell = [...of('failed'), ...of('not_run')];
  return fell.slice(0, SAID).map((c) => {
    const f = failureOf(c);
    const name = c.label.replace(/\.flow$/, '');
    const several = fell.some((o) => o !== c && o.label === c.label);
    const on = r.devices.find((d) => d.serial === c.device)?.name ?? c.device;
    return {
      run: r.id,
      case: r.cases.indexOf(c),
      name: several ? `${name}, ${on}` : name,
      says: f ? failedWith(stepIn(f.step), f.code, ownWords(f.message)) : ['Not run'],
      ...(f?.n !== undefined && { step: f.n }),
      ...(f?.phase === 'setup' && { setup: true as const }),
      device: c.device,
    };
  });
}

/** Said where what a person asks to see is no more: the run by a later one's record, or the test's file. */
export const REPLACED = "A later run took this one's place. Run the tests again.";
export const TEST_GONE = "This test's file is gone. Open the report to see its step.";
/** Said of a test that lost the step it failed at, which is shown as it is now. */
export const STEP_GONE = 'This test was changed after the run: its step is gone';
/** All a person may read in a failed step's place. */
export const STEP_LOST = [REPLACED, TEST_GONE, STEP_GONE];

/** The failed step a person asked for, as its run's record has it: its file, what was said and what ran before it. */
export function failedStepOf(folder: string, run: string, at: number) {
  let read: ReturnType<typeof readWhose>;
  try {
    read = readWhose(folder);
  } catch {
    throw new Error(REPLACED);
  }
  const { record, from } = read;
  const c = record.cases[at];
  const failure = c && failureOf(c);
  if (!c || record.id !== run || !failure?.n) throw new Error(REPLACED);
  // a setup's step is in a file of its own, which is the one to look at; one a `run` step ran stands in the test's steps
  const file = (failure.phase === 'setup' ? failure.file : undefined) ?? c.file;
  return {
    file: isAbsolute(file) ? file : join(from ?? folder, file),
    failure: { ...failure, n: failure.n },
    ran: failure.phase === 'setup' ? [] : (c.steps ?? []),
  };
}

/**
 * Where a step of a run stands in its file as it is now, from 1: at its own place, else the one place its line has moved
 * to; none where the file lost it.
 */
export function placeOf(flow: Pick<Flow, 'steps'>, n: number, line: string | undefined) {
  const lines = flow.steps.map(stepLine);
  if (line === undefined || lines[n - 1] === line) return n <= lines.length ? n : undefined;
  const at = lines.indexOf(line);
  return at >= 0 && at === lines.lastIndexOf(line) ? at + 1 : undefined;
}
