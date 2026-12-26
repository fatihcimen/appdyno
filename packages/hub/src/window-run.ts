import {
  becauseOf,
  cameTo,
  FLAKY_FAILS,
  notable,
  verdictWord,
  type RunRecord,
} from '@appdyno/flows';
import { readRun, reproPage, shareLines } from '@appdyno/ops';

/** Why a run fails on a file that passed on a retry, with no command line's flag in it. */
const FAILS_ON_FLAKY = 'The run was set to fail on a flaky file.';

/**
 * What the Mac app's run page shows at the head of a run's own page, from its folder as `test share` reads it: the
 * verdict, what it came to and its counts, why where the counts do not say it, each file on each device with the ones to
 * look at first, and what the folder holds, with how many files of each kind a copy may leave out. A folder that holds
 * no run says why.
 */
export function runPageOf(folder: string) {
  let r: RunRecord;
  try {
    r = readRun(folder);
  } catch (e) {
    return { folder, error: e instanceof Error ? e.message : String(e) };
  }
  const look = notable(r);
  const { videos, logs, crashes, trees } = r.contents;
  const because = becauseOf(r);
  return {
    folder,
    verdict: verdictWord(r),
    said: cameTo(r),
    because: because?.startsWith(FLAKY_FAILS) ? FAILS_ON_FLAKY : because,
    // a file that passed on a retry passed, as Run Flows counts it
    passed: r.cases.filter((c) => c.outcome === 'passed' || c.outcome === 'flaky').length,
    all: r.cases.length,
    cases: [...look, ...r.cases.filter((c) => !look.includes(c))].map((c) => ({
      n: r.cases.indexOf(c),
      label: c.label,
      device: c.device,
      outcome: c.outcome,
      look: look.includes(c),
    })),
    holds: shareLines(r),
    // a reproduction's page goes whole, its log and screens in it: only its videos can be left out
    kinds: reproPage(folder) ? { video: videos } : { video: videos, logs: logs + crashes, trees },
  };
}
