import { describe, expect, it } from 'vitest';
import { jobIds, runJobs, startedWithin } from '../src/jobs.js';

const APP = 'dev.appdyno.fixture';
/** What an emulator with API 37 lists of a package's jobs, and of the history after one ran. */
const LISTED = `Registered 159 jobs:
  JOB #u0a231/2: 4ad42fa ${APP}/.FixtureJob
    u0a231 tag=*job*r/${APP}/.FixtureJob
  JOB #u0a231/7: 1b2c3d4 ${APP}/androidx.work.impl.background.systemjob.SystemJobService
  JOB #u0a99/3: 77aa00f com.other/.Job
`;
const history = (ago: string, id = '2') => `  Job history:
           -9m1s290ms   START: #u0a231/2 ${APP}/.FixtureJob
          ${ago}   START: #u0a231/${id} ${APP}/.FixtureJob
          ${ago}    STOP: #u0a231/${id} ${APP}/.FixtureJob onStartJob returned false
`;

function device(runs: Record<string, string>, ran: (id: string) => string) {
  const sent: string[] = [];
  let last = '';
  const sh = (c: string) => {
    sent.push(c);
    if (c === `dumpsys jobscheduler ${APP}`) return Promise.resolve(LISTED);
    if (c.startsWith('dumpsys jobscheduler |')) return Promise.resolve(ran(last));
    const id = new RegExp(`^cmd jobscheduler run -f ${APP} (\\S+)$`).exec(c)?.[1];
    if (id) last = id;
    if (id)
      return Promise.resolve(runs[id] ?? `Could not find job ${id} in package ${APP} / user 0\n`);
    if (c === 'dumpsys deviceidle get deep') return Promise.resolve('IDLE\n');
    return Promise.resolve('');
  };
  return { sh, sent };
}

describe("an app's jobs run now", () => {
  it("lists the app's own jobs, a worker's among them, and no other app's", () => {
    expect(jobIds(LISTED, APP)).toEqual(['2', '7']);
  });

  it('tells a start since the run from the history, not an older one, which the history keeps', () => {
    expect(startedWithin(history('-290ms'), APP, '2', 1_000)).toBe(true);
    expect(startedWithin(history('-4s100ms'), APP, '2', 1_000)).toBe(false);
    expect(startedWithin(history('-290ms'), APP, '7', 1_000)).toBe(false);
  });

  it('runs each by force, and says it ran once the history has its start', async () => {
    const { sh, sent } = device(
      { '2': 'Running job [FORCED]\n', '7': 'Running job [FORCED]\n' },
      (id) => history('-120ms', id),
    );
    expect(await runJobs(sh, APP)).toBe(`job 2 of ${APP} ran\njob 7 of ${APP} ran`);
    expect(sent.filter((c) => c.startsWith('cmd jobscheduler run'))).toEqual([
      `cmd jobscheduler run -f ${APP} 2`,
      `cmd jobscheduler run -f ${APP} 7`,
    ]);
  });

  it("says a job Doze holds waits, as an emulator's held one run by force until Doze ended", async () => {
    const { sh } = device({ '2': 'Running job [FORCED]\n' }, () => history('-9s'));
    expect(await runJobs(sh, APP, '2')).toBe(
      `job 2 of ${APP} waits: the device is in deep Doze (IDLE), which holds a job run now until it ends`,
    );
  }, 10_000);

  it('refuses a job the app has not got, an id that is no number, and an app with none', async () => {
    const { sh } = device({}, () => '');
    await expect(runJobs(sh, APP, '99')).rejects.toThrow(
      `job 99 of ${APP} did not run: Could not find job 99`,
    );
    await expect(runJobs(sh, APP, 'sync')).rejects.toThrow(/a number, not sync/);
    await expect(runJobs(sh, 'com.none')).rejects.toThrow('com.none has no job scheduled now');
  });
});
