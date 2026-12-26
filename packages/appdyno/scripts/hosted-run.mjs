// Which run of `.github/workflows/ci.yml` GitHub has passed a commit in, so that a release does not run the same jobs
// on it once more: release.yml asks for main's own, and release-evidence.mjs for one of the content it sweeps. The
// newest run answers and no older one, and a run by its jobs' names: a trial branch's run ends in success with the
// Mac's jobs left out.
//   node packages/appdyno/scripts/hosted-run.mjs main
//     run=<id> of main's run that passed the commit checked out, else nothing, and why on stderr
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';

const repo = join(import.meta.dirname, '../../..');

/** Every job of ci.yml, by the name GitHub lists it under: hosted-run.test.ts holds them to the workflow. */
export const JOBS = [
  'linux-first',
  'check (26)',
  'check (22)',
  'viewer-self-test',
  'native-lint',
  'sim-smoke',
  'linux-unit',
  'android-smoke',
];
/** What a release attaches of that run, each kept 30 days: with one gone, the jobs that make them run again. */
const ATTACHED = [/^sim-smoke-attempt-\d+$/, /^android-smoke$/];

/**
 * A run, a job and an artifact as GitHub's API says them, as far as this reads them.
 * @typedef {{ id: number; run_number: number; event: string; status: string; conclusion: string | null; head_sha: string; head_branch: string | null; head_repository: { full_name: string } | null; created_at: string }} HostedRun
 * @typedef {{ name: string; status: string; conclusion: string | null }} HostedJob
 * @typedef {{ name: string; expired: boolean }} Artifact
 */

const repository = () => process.env.GITHUB_REPOSITORY ?? 'fatihcimen/appdyno';

/**
 * What GitHub answers of this repository: a public one is read with no token, which a workflow gives for its rate.
 * @param {string} path
 * @returns {Promise<unknown>}
 */
async function asked(path) {
  const token = process.env.GH_TOKEN;
  const api = process.env.GITHUB_API_URL ?? 'https://api.github.com';
  const r = await fetch(`${api}/repos/${repository()}/${path}`, {
    headers: {
      accept: 'application/vnd.github+json',
      ...(token && { authorization: `Bearer ${token}` }),
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${path}`);
  return r.json();
}

/**
 * What a run lacks to stand for the jobs of these names, where it lacks anything.
 * @param {HostedRun} run
 * @param {HostedJob[]} jobs
 * @param {string[]} [names]
 */
export function runLacks(run, jobs, names = JOBS) {
  if (run.status !== 'completed') return `run ${run.id} has not ended: ${run.status}`;
  if (run.conclusion !== 'success') return `run ${run.id} ended in ${String(run.conclusion)}`;
  return jobsLack(run, jobs, names);
}

/** What of these jobs did not pass in a run. @param {HostedRun} run @param {HostedJob[]} jobs @param {string[]} names */
function jobsLack(run, jobs, names) {
  const not = names.flatMap((name) => {
    const of = jobs.filter((j) => j.name === name);
    if (!of.length) return [`no ${name}`];
    return of
      .filter((j) => j.conclusion !== 'success')
      .map((j) => `${name} ${j.conclusion ?? j.status}`);
  });
  return not.length ? `run ${run.id}: ${not.join(', ')}` : undefined;
}

/**
 * The newest run of a commit that `takes` takes, of this repository's own branches: a pull request's runs on the merge
 * GitHub makes of it, which is no commit of a branch, and a fork's is of anybody's code.
 * @param {HostedRun[]} runs
 * @param {(run: HostedRun) => boolean} takes
 */
export const newestOf = (runs, takes) =>
  runs
    .filter(
      (r) =>
        ['push', 'workflow_dispatch'].includes(r.event) &&
        r.head_repository?.full_name === repository() &&
        takes(r),
    )
    .sort((a, b) => b.run_number - a.run_number)
    .at(0);

/**
 * The newest run of ci.yml that `takes` takes, its jobs, and what it lacks to stand for them all: nothing said of it is
 * a pass of each. No run where there is none.
 * @param {string} query what narrows the runs asked for
 * @param {(run: HostedRun) => boolean} takes
 * @returns {Promise<{ run?: HostedRun; jobs: HostedJob[]; lacks?: string }>}
 */
export async function hostedRun(query, takes) {
  const said = /** @type {{ workflow_runs: HostedRun[] }} */ (
    await asked(`actions/workflows/ci.yml/runs?${query}per_page=100`)
  );
  const run = newestOf(said.workflow_runs, takes);
  if (!run) return { jobs: [], lacks: 'GitHub has no run of it' };
  const { jobs } = /** @type {{ jobs: HostedJob[] }} */ (
    await asked(`actions/runs/${run.id}/jobs?per_page=100`)
  );
  const lacks = runLacks(run, jobs);
  return { run, jobs, ...(lacks && { lacks }) };
}

/**
 * What GitHub's newest run of a commit made of the jobs of these names, whatever became of its others: which passed, why
 * the rest did not, and whether they still may, as a job is listed only once it may start. A trial branch's run leaves
 * jobs out, and is not asked. GitHub not answering is no pass.
 * @param {string} commit
 * @param {string[]} names
 * @returns {Promise<{ run?: number; passed: string[]; lacks?: string; going: boolean }>}
 */
export async function jobsOn(commit, names) {
  const found = await hostedRun(
    `head_sha=${commit}&`,
    (r) => r.head_sha === commit && !r.head_branch?.startsWith('ci-trial/'),
  ).catch((/** @type {unknown} */ e) => ({
    run: undefined,
    jobs: [],
    lacks: `GitHub did not answer: ${e instanceof Error ? e.message : String(e)}`,
  }));
  const { run, jobs } = found;
  if (!run) return { passed: [], going: false, ...(found.lacks && { lacks: found.lacks }) };
  const passed = names.filter((name) => !jobsLack(run, jobs, [name]));
  const ended = jobs.filter((j) => names.includes(j.name) && j.conclusion !== null);
  const going = run.status !== 'completed' && ended.every((j) => j.conclusion === 'success');
  // the ones that ended red say why, where any did, and not those that still go on
  const red = names.filter((name) =>
    ended.some((j) => j.name === name && j.conclusion !== 'success'),
  );
  const lacks = jobsLack(run, jobs, red.length ? red : names);
  return { run: run.id, passed, going, ...(lacks && { lacks }) };
}

/**
 * Main's own run of a commit, passed whole and with what a release attaches of it still kept, or why there is none.
 * @param {string} commit
 * @returns {Promise<{ run?: HostedRun; lacks?: string }>}
 */
export async function mainRun(commit) {
  const found = await hostedRun(
    `head_sha=${commit}&`,
    (r) => r.head_sha === commit && r.head_branch === 'main',
  );
  if (!found.run || found.lacks) return { lacks: found.lacks ?? 'GitHub has no run of it' };
  const { artifacts } = /** @type {{ artifacts: Artifact[] }} */ (
    await asked(`actions/runs/${found.run.id}/artifacts?per_page=100`)
  );
  const kept = artifacts.filter((a) => !a.expired).map((a) => a.name);
  const gone = ATTACHED.filter((name) => !kept.some((k) => name.test(k)));
  return gone.length
    ? { lacks: `run ${found.run.id} keeps no ${gone.map((g) => g.source).join(', ')}` }
    : found;
}

/** @param {string[]} args */
async function main([command]) {
  if (command !== 'main') {
    console.error('usage: hosted-run.mjs main');
    return 2;
  }
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
  const { run, lacks } = await mainRun(commit).catch((/** @type {unknown} */ e) => ({
    run: undefined,
    lacks: `GitHub did not answer: ${e instanceof Error ? e.message : String(e)}`,
  }));
  if (run) console.log(`run=${run.id}`);
  console.error(
    run
      ? `::notice::main passed ${commit} in run ${run.id}: its jobs are not run again`
      : `::notice::no run of main stands for ${commit}, and its jobs run here: ${String(lacks)}`,
  );
  return 0;
}

if (realpathSync(process.argv[1] ?? '') === import.meta.filename)
  process.exitCode = await main(process.argv.slice(2));
