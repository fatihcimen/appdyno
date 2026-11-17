import { runTests, type RunRecord } from 'appdyno';

/** Runs a folder of flows, a failed file once more, and says each that did not pass and how to run it alone. */
export async function check(folder: string, artifacts: string, log: (line: string) => void) {
  const run: RunRecord = await runTests({ files: [folder], artifacts, retries: 1 });
  for (const c of run.cases)
    if (c.outcome !== 'passed') log(`${c.outcome} ${c.device} ${c.label}: ${c.rerun}`);
  return run.verdict === 'PASS';
}
