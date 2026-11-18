import { notable, verdictWord, type RunRecord } from '@appdyno/flows';
import { readRun, shareLines } from '@appdyno/ops';

/**
 * What the Mac app's run page shows at the head of a run's own page, from its folder as `test share` reads it: the
 * verdict and its counts, each file on each device with the ones to look at first, and what the folder holds, with how
 * many files of each kind a copy may leave out. A folder that holds no run says why.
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
  return {
    folder,
    verdict: verdictWord(r),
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
    kinds: { video: videos, logs: logs + crashes, trees },
  };
}
