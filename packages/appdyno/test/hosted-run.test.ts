import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { must } from '@appdyno/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hostedRun, JOBS, mainRun } from '../scripts/hosted-run.mjs';
import { jobsOf, keyOf, workflow } from './workflow-text.js';

const root = join(import.meta.dirname, '../../..');
const REPO = 'fatihcimen/appdyno';
const COMMIT = '8df088f2dec0349fa43d763c517fad4ee41580ab';

/** Main's run 183, which passed 1.6.1's commit, as GitHub's API said it; what a case changes of it on top. */
const RUN = {
  id: 51444976731,
  run_number: 183,
  event: 'push',
  status: 'completed',
  conclusion: 'success',
  head_sha: COMMIT,
  head_branch: 'main',
  head_repository: { full_name: REPO },
  created_at: '2026-12-23T21:42:50Z',
};
type Run = Omit<typeof RUN, 'conclusion' | 'head_repository'> & {
  conclusion: string | null;
  head_repository: { full_name: string } | null;
};
const passed = JOBS.map((name) => ({ name, status: 'completed', conclusion: 'success' }));
/** Those jobs with one ended otherwise, or still going where it is given no end. */
const with_ = (name: string, conclusion: string | null) =>
  passed.map((j) =>
    j.name === name ? { name, status: conclusion ? 'completed' : 'in_progress', conclusion } : j,
  );
const kept = (...names: string[]) => names.map((name) => ({ name, expired: false }));
const KEPT = kept('sim-smoke-attempt-1', 'android-smoke');

type Answers = { runs?: Run[]; jobs?: { name: string }[]; artifacts?: object[] };
/** GitHub's answers in its own form, by the end of the path asked for; what it was asked goes into `log`. */
const answer = (url: string, o: Answers) =>
  url.includes('/workflows/ci.yml/runs')
    ? { workflow_runs: o.runs ?? [RUN] }
    : url.includes('/artifacts')
      ? { artifacts: o.artifacts ?? KEPT }
      : { jobs: o.jobs ?? passed };
const github = (o: Answers = {}) => {
  const log: string[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    log.push(url);
    return Promise.resolve(new Response(JSON.stringify(answer(url, o))));
  });
  return log;
};
afterEach(() => vi.unstubAllGlobals());

const found = async (o: Answers) => {
  github(o);
  const { run, lacks } = await mainRun(COMMIT);
  return run?.id ?? lacks;
};

describe("main's own run of a commit, in place of a release's gate", () => {
  it('is the one that passed that commit whole, asked for by the commit', async () => {
    const log = github();
    expect((await mainRun(COMMIT)).run?.id).toBe(RUN.id);
    expect(log[0]).toBe(
      `https://api.github.com/repos/${REPO}/actions/workflows/ci.yml/runs?head_sha=${COMMIT}&per_page=100`,
    );
    expect(log[1]).toBe(
      `https://api.github.com/repos/${REPO}/actions/runs/${RUN.id}/jobs?per_page=100`,
    );
  });

  it('is none where main has not run it, or only on another commit', async () => {
    const none = 'GitHub has no run of it';
    expect(await found({ runs: [] })).toBe(none);
    expect(await found({ runs: [{ ...RUN, head_sha: 'b'.repeat(40) }] })).toBe(none);
  });

  it('is no run of a pull request, a fork, a tag or another branch, whatever it passed', async () => {
    const none = 'GitHub has no run of it';
    for (const other of [
      // a pull request's runs on the merge GitHub makes of it, whatever commit it names
      { event: 'pull_request' },
      { event: 'pull_request_target' },
      { head_repository: { full_name: 'someone/appdyno' } },
      { head_repository: null },
      { head_branch: 'ci-trial/faster' },
      { head_branch: 'v1.6.1' },
    ])
      expect([other, await found({ runs: [{ ...RUN, ...other }] })]).toEqual([other, none]);
  });

  it('is none while it runs, and none where it failed, was cancelled or left out', async () => {
    for (const status of ['queued', 'in_progress', 'waiting', 'pending'])
      expect(await found({ runs: [{ ...RUN, status, conclusion: null }] })).toBe(
        `run ${RUN.id} has not ended: ${status}`,
      );
    for (const conclusion of [
      'failure',
      'cancelled',
      'skipped',
      'timed_out',
      'startup_failure',
      'action_required',
      'neutral',
    ])
      expect(await found({ runs: [{ ...RUN, conclusion }] })).toBe(
        `run ${RUN.id} ended in ${conclusion}`,
      );
  });

  it('is held to each job by its name: a run ends in success with jobs left out', async () => {
    // as trial run 51373650889 did, with the Mac's check and the native lint skipped
    const trial = passed.map((j) =>
      /^check|native-lint/.test(j.name) ? { ...j, conclusion: 'skipped' } : j,
    );
    expect(await found({ jobs: trial })).toBe(
      `run ${RUN.id}: check (26) skipped, check (22) skipped, native-lint skipped`,
    );
    for (const name of JOBS) {
      for (const conclusion of ['failure', 'cancelled', 'skipped'])
        expect(await found({ jobs: with_(name, conclusion) })).toBe(
          `run ${RUN.id}: ${name} ${conclusion}`,
        );
      expect(await found({ jobs: with_(name, null) })).toBe(`run ${RUN.id}: ${name} in_progress`);
      expect(await found({ jobs: passed.filter((j) => j.name !== name) })).toBe(
        `run ${RUN.id}: no ${name}`,
      );
    }
  });

  it('is the newest there is: one that failed after a pass takes the pass away, and the other way round', async () => {
    const later = { ...RUN, id: 2, run_number: 184 };
    const red = { conclusion: 'failure' };
    expect(await found({ runs: [RUN, { ...later, ...red }] })).toBe('run 2 ended in failure');
    expect(await found({ runs: [{ ...later, event: 'workflow_dispatch', ...red }, RUN] })).toBe(
      'run 2 ended in failure',
    );
    expect(await found({ runs: [{ ...RUN, ...red }, later] })).toBe(2);
  });

  it('is none once what the release attaches of it is gone', async () => {
    const expired = { name: 'sim-smoke-attempt-1', expired: true };
    expect(await found({ artifacts: [expired, ...kept('android-smoke')] })).toBe(
      `run ${RUN.id} keeps no ^sim-smoke-attempt-\\d+$`,
    );
    expect(await found({ artifacts: kept('sim-smoke-attempt-1') })).toBe(
      `run ${RUN.id} keeps no ^android-smoke$`,
    );
    // a job run again keeps the artifact of the attempt before beside its own
    expect(await found({ artifacts: [...KEPT, ...kept('sim-smoke-attempt-2')] })).toBe(RUN.id);
  });

  it('throws where GitHub refuses, and takes no answer for a pass', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('{}', { status: 403 })));
    await expect(hostedRun('', () => true)).rejects.toThrow('HTTP 403 for actions/workflows');
  });

  it('is looked for by every job ci.yml has, each by the name GitHub lists it under', () => {
    const names = Object.entries(jobsOf(workflow('ci.yml'))).flatMap(([key, job]) => {
      const nodes = keyOf(job, 'node', 8)?.replace(/[[\]]/g, '').split(', ');
      return nodes ? nodes.map((n) => `${key} (${n})`) : [key];
    });
    expect([...JOBS].sort()).toEqual(names.sort());
  });
});

describe('the look, as release.yml runs it', () => {
  /** The script on a GitHub of the test's own: what it printed, and its exit. */
  const look = async (o: Answers & { status?: number }) => {
    const head = (await promisify(execFile)('git', ['rev-parse', 'HEAD'], { cwd: root })).stdout;
    const runs = o.runs ?? [{ ...RUN, head_sha: head.trim() }];
    const server = createServer((request, response) => {
      response.statusCode = o.status ?? 200;
      response.end(JSON.stringify(answer(must(request.url, 'its path'), { ...o, runs })));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    try {
      return await promisify(execFile)(
        process.execPath,
        [join(root, 'packages/appdyno/scripts/hosted-run.mjs'), 'main'],
        {
          env: {
            PATH: process.env.PATH,
            GITHUB_API_URL: `http://127.0.0.1:${port}`,
            GITHUB_REPOSITORY: REPO,
          },
        },
      );
    } finally {
      server.close();
    }
  };

  it('prints the one line release.yml reads, and nothing but why where the gate is to run', async () => {
    const one = await look({});
    expect(one.stdout).toBe(`run=${RUN.id}\n`);
    expect(one.stderr).toMatch(/^::notice::main passed [0-9a-f]{40} in run 51444976731: /);
    const cases: [Parameters<typeof look>[0], string][] = [
      [{ runs: [] }, 'GitHub has no run of it'],
      [{ jobs: with_('sim-smoke', 'failure') }, `run ${RUN.id}: sim-smoke failure`],
      [{ status: 502 }, 'GitHub did not answer: HTTP 502 for actions/workflows/ci.yml/runs'],
    ];
    for (const [o, why] of cases) {
      const none = await look(o);
      expect([why, none.stdout]).toEqual([why, '']);
      expect(none.stderr).toContain(`and its jobs run here: ${why}`);
    }
  });
});
