import { basename } from 'node:path';
import { asForPerson, must } from '@appdyno/core';
import type { CaseFailure, RunCase, RunResult } from '@appdyno/flows';
import { hintSaid } from '../listed.js';
import type { JourneyAnswer } from './journey.js';
import type { FlowRunner } from './runner.js';
import { evidenceOf } from './test-evidence.js';

/**
 * One go at a file: how its run ended, or what kept it from one; and, where the project names a cleanup command, what
 * it said failing after the go, a line each: none where it ran clean.
 */
export type Attempt = {
  result?: RunResult;
  journey?: JourneyAnswer;
  error?: Error;
  cleanup?: string[];
  /**
   * What appdyno could not put back after the go, a line each, as a setting or the mock rules its steps added: the
   * next go and the next file on the device would start from it.
   */
  unrestored?: string[];
  /** Its video, where the run kept one: see `videosOf`. */
  video?: string;
  /** Where its JSON answers changed shape from the project's network baseline, a line each: see `withShapes`. */
  drift?: string[];
};

/** What a report line shows of a message, whose next lines are for a person reading the one failure. */
const firstLine = (s: string) => must(s.split('\n')[0], 'a first line');

/** What a go's teardown could not clean up, a line a failure: none where it ran clean or there is none. */
export const leftBy = (file: string, { result }: Attempt) =>
  (result?.teardown?.failed ?? []).map(
    (f) =>
      `teardown ${basename(f.file ?? file)} line ${f.line}, step ${f.n}: ${firstLine(f.message)}`,
  );

/**
 * What kept a go from its first step, whole: its words, and what to do next on a line of its own, as the log and a
 * client's refusal say it; once, where the words end with it.
 */
const refusedBefore = (error: Error | undefined) => {
  const said = error?.message ?? '';
  const hint = (error as { hint?: string } | undefined)?.hint;
  return hint && !said.endsWith(hint) ? `${said}\nhint: ${hintSaid(hint)}` : said;
};

export const failureOf = (
  runner: FlowRunner,
  file: string,
  { result, error }: Attempt,
): CaseFailure => {
  const f = result?.failure;
  return {
    message: f
      ? `${f.file ? `${basename(f.file)} ` : ''}line ${f.line}, step ${f.n}: ${firstLine(f.message)}`
      : firstLine(error?.message ?? 'failed'),
    // the files it left are the record's to name, by where the run's folder is read
    detail: asForPerson(() => (f ? runner.failureText(file, f) : refusedBefore(error))),
  };
};

const codeOf = (e: Error | undefined) =>
  e && 'code' in e && typeof e.code === 'string' ? e.code : undefined;

/** A go as the record keeps it: how it ended, and what its failure left, by `pathOf`. */
export const attemptOf = (
  runner: FlowRunner,
  file: string,
  go: Attempt,
  n: number,
  ms: number,
  pathOf: (file: string) => string,
): RunCase['attempts'][number] => {
  const f = go.result?.failure;
  const video = go.video === undefined ? {} : { video: pathOf(go.video) };
  if (go.result?.passed) return { n, outcome: 'passed', ms, evidence: video };
  return {
    n,
    outcome: 'failed',
    ms,
    failure: {
      ...failureOf(runner, file, go),
      // what refused it before any step, as a no to a fresh clear: said by its code, as a step's is
      ...(!f && codeOf(go.error) && { code: codeOf(go.error) }),
      ...(f && {
        line: f.line,
        n: f.n,
        step: f.step,
        ...(f.code && { code: f.code }),
        ...(f.file && { file: f.file }),
        ...(f.phase && { phase: f.phase }),
        ...(f.screen && { screen: f.screen }),
      }),
    },
    evidence: { ...evidenceOf(f?.saved, pathOf), ...video },
  };
};
