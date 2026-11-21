import { must, sleep } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { assertPkg } from './adb.js';
import { parseDuration } from './perf/parse-battery.js';

type Shell = (command: string) => Promise<string>;

/** How long a job run now has to start: the system hands it to the app at once, and a busy one takes a moment. */
const STARTS_MS = 5_000;
const READ_AGAIN_MS = 250;

/** The ids of the app's scheduled jobs, from the list `dumpsys jobscheduler` gives of them: `JOB #u0a190/2: …`. */
export function jobIds(dump: string, pkg: string) {
  const ids = new Set<string>();
  for (const m of dump.matchAll(/^\s*JOB #u\d+a?\d+\/(-?\d+): \S+ (\S+)\//gm))
    if (m[2] === pkg) ids.add(must(m[1], 'an id'));
  return [...ids];
}

/**
 * Whether the job started within the last `ms`, from `Job history:`: `-2s367ms START: #u0a190/2 pkg/.Job`. A count of its
 * lines would not do: the history keeps a few, and drops the oldest as each comes.
 */
export const startedWithin = (dump: string, pkg: string, id: string, ms: number) =>
  [...dump.matchAll(/^\s*(-\S+)\s+START(?:-P)?: #u\d+a?\d+\/(-?\d+) (\S+)\//gm)].some(
    (m) => m[2] === id && m[3] === pkg && parseDuration(must(m[1], 'a time')) <= ms,
  );

const HISTORY = "dumpsys jobscheduler | sed -n '/^ *Job history:/,/^$/p'";

/**
 * Runs the app's jobs now, past what they wait for (`cmd jobscheduler run -f`), each read after in the system's own
 * history: one that started is said to have run.
 */
export async function runJobs(sh: Shell, app: string, job?: string) {
  const pkg = assertPkg(app);
  if (job !== undefined && !/^-?\d+$/.test(job))
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `run_job: service is a job's id, a number, not ${job}`,
    );
  const ids = job === undefined ? jobIds(await sh(`dumpsys jobscheduler ${pkg}`), pkg) : [job];
  if (ids.length === 0)
    throw new DeviceError(
      'NOT_FOUND',
      `${pkg} has no job scheduled now`,
      'schedule one in the app first',
    );
  const lines: string[] = [];
  for (const id of ids) {
    const sent = Date.now();
    const said = (await sh(`cmd jobscheduler run -f ${pkg} ${id}`)).trim();
    if (!said.startsWith('Running job'))
      throw new DeviceError(
        'NOT_FOUND',
        `job ${id} of ${pkg} did not run: ${said.split('\n')[0] ?? ''}`,
      );
    const end = sent + STARTS_MS;
    let ran = false;
    while (!ran && Date.now() < end) {
      await sleep(READ_AGAIN_MS);
      ran = startedWithin(await sh(HISTORY), pkg, id, Date.now() - sent);
    }
    lines.push(ran ? `job ${id} of ${pkg} ran` : await notStarted(sh, pkg, id));
  }
  return lines.join('\n');
}

/** Why a job sent to run has not started: Doze holds even one run so until it ends, as seen on an emulator. */
async function notStarted(sh: Shell, pkg: string, id: string) {
  const deep = (await sh('dumpsys deviceidle get deep')).trim();
  if (deep !== 'ACTIVE')
    return `job ${id} of ${pkg} waits: the device is in deep Doze (${deep}), which holds a job run now until it ends`;
  const state = (await sh(`cmd jobscheduler get-job-state ${pkg} ${id}`)).trim().split('\n')[0];
  return `job ${id} of ${pkg} was sent to run and did not start in ${STARTS_MS / 1000} s: it reads ${state ?? 'nothing'}`;
}
