import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { HOSTED_JOBS, HOSTED_STEPS, MAC_TIMES } from '../scripts/release-evidence-hosted.mjs';
import { root, toolsOf } from './ci-shell.js';
import {
  ADB,
  EMULATOR,
  FILE,
  GATES,
  kept,
  ran,
  record,
  repoOf,
  report,
  SIMULATOR,
  soakFile,
  mcpFile,
  step,
  type Repo,
} from './release-evidence-repo.js';
import { jobsOf, workflow } from './workflow-text.js';

const EMU = 'emulator-5554';
const UDID = '8F1C2D3E-4A5B-4C6D-8E7F-0A1B2C3D4E5F';
const RUN = 51444976731;
/** The gates a sweep runs itself where GitHub runs the rest. */
const HERE = [...GATES.filter((g) => !HOSTED_STEPS.includes(g)), 'unit-mac'];

type Job = { name: string; status: string; conclusion: string | null };
const job = (name: string, conclusion: string | null = 'success'): Job => ({
  name,
  status: conclusion ? 'completed' : 'in_progress',
  conclusion,
});
type Run = { head_sha: string; id?: number; run_number?: number; event?: string } & Record<
  string,
  unknown
>;
/** What GitHub would say, set by each case: its runs of ci.yml, the jobs of each by its id, or no answer at all. */
const github: { runs: Run[]; jobs: Record<number, Job[]>; down: boolean } = {
  runs: [],
  jobs: {},
  down: false,
};
let api = '';
const server = createServer((q, a) => {
  const path = new URL(q.url ?? '', 'http://x').pathname;
  if (github.down) return void a.writeHead(502).end('{}');
  const id = Number(/\/actions\/runs\/(\d+)\/jobs$/.exec(path)?.[1]);
  a.end(JSON.stringify(id ? { jobs: github.jobs[id] ?? [] } : { workflow_runs: github.runs }));
});
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  api = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});
afterAll(() => server.close());
beforeEach(() => Object.assign(github, { runs: [], jobs: {}, down: false }));

/** GitHub's run of a commit, of a branch pushed or a run by hand, with its jobs. */
const hosts = (
  head_sha: string,
  jobs = HOSTED_JOBS.map((n) => job(n)),
  more: Partial<Run> = {},
) => {
  const id = more.id ?? RUN;
  const going = jobs.some((j) => !j.conclusion);
  github.runs.push({
    ...{ id, run_number: 190, event: 'workflow_dispatch', head_sha, head_branch: 'release/1.4.0' },
    ...{ status: going ? 'in_progress' : 'completed', conclusion: going ? null : 'success' },
    ...{ head_repository: { full_name: 'fatihcimen/appdyno' } },
    ...more,
  });
  github.jobs[id] = jobs;
};
const but = (name: string, conclusion: string | null) =>
  HOSTED_JOBS.map((n) => job(n, n === name ? conclusion : 'success'));

/** A command beside this process, whose server answers it: one waited for as the others are would hold that up. */
const beside = (command: string, args: string[], cwd: string, env: Record<string, string>) =>
  new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve) => {
    const child = spawn(command, args, { cwd, env: { ...env, GITHUB_API_URL: api } });
    const said = { stdout: '', stderr: '' };
    child.stdout.on('data', (d: Buffer) => (said.stdout += d.toString()));
    child.stderr.on('data', (d: Buffer) => (said.stderr += d.toString()));
    child.on('close', (status) => {
      resolve({ status, ...said });
    });
  });
const run = (r: Repo, ...args: string[]) =>
  beside(
    process.execPath,
    ['packages/appdyno/scripts/release-evidence.mjs', ...args],
    r.dir,
    r.env,
  );
const headOf = (r: Repo) => r.git('rev-parse', 'HEAD');
/** Whether ci.sh, asking as a sweep begins, leaves its steps to GitHub: the run it names. */
const left = async (r: Repo) => {
  const x = await run(r, 'hosted', headOf(r));
  expect(x.status).toBe(x.stdout ? 0 : 1);
  return { run: x.stdout.trim(), why: x.stderr.trim() };
};
/** The gates of a commit run alone here, but those of GitHub's run named: their record. */
const gates = (r: Repo, hours = 5, steps = HERE.map((s) => step(s)), more = {}) =>
  record(r, hours, steps, { head: headOf(r), clean: true, hosted: RUN, ...more });
/** Both sweeps on those gates, into the evidence. */
const swept = async (r: Repo, gate: string) => {
  const said = [];
  for (const [facts, id] of [
    [SIMULATOR, UDID],
    [EMULATOR, EMU],
  ] as const)
    said.push(await run(r, 'add', ran(r, 1, { facts }), id, headOf(r), gate));
  return said;
};

describe("a sweep's lint, types and unit tests, left to GitHub's run of the commit", () => {
  it('are left where that run passed them or still runs them, and the run is named', async () => {
    const r = repoOf({ adb: ADB });
    hosts(headOf(r));
    expect(await left(r)).toEqual({ run: String(RUN), why: '' });
    hosts(headOf(r), but('check (26)', null), { id: 7, run_number: 191 });
    expect((await left(r)).run).toBe('7');
    // a run's jobs are listed as each may start: one not there yet of a run that goes on is to come
    hosts(headOf(r), [job('linux-unit', null)], { id: 8, run_number: 192 });
    expect((await left(r)).run).toBe('8');
    // the jobs that stand for the steps passed, whatever else of the run did not
    hosts(headOf(r), undefined, { id: 9, run_number: 193, conclusion: 'failure' });
    expect((await left(r)).run).toBe('9');
  });

  it('are run here where it failed, left out or was stopped in one of them, or has ended without it', async () => {
    const r = repoOf({ adb: ADB });
    for (const name of HOSTED_JOBS)
      for (const end of ['failure', 'cancelled', 'skipped', 'timed_out', 'neutral']) {
        Object.assign(github, { runs: [], jobs: {} });
        // a red one among jobs still going is no reason to wait for them
        hosts(headOf(r), [...but(name, end), job('sim-smoke', null)]);
        expect(await left(r)).toEqual({
          run: '',
          why: `run here: run ${String(RUN)}: ${name} ${end}`,
        });
      }
    Object.assign(github, { runs: [], jobs: {} });
    hosts(headOf(r), [job('linux-unit')]);
    expect((await left(r)).why).toBe(
      `run here: run ${String(RUN)}: no check (26), no viewer-self-test`,
    );
  });

  it('are run here where GitHub ran another commit, a pull request, a fork or a trial, nothing, or does not answer', async () => {
    const r = repoOf({ adb: ADB });
    const none = 'run here: GitHub has no run of it';
    expect((await left(r)).why).toBe(none);
    for (const more of [
      { head_sha: 'b'.repeat(40) },
      { event: 'pull_request' },
      { head_repository: { full_name: 'someone/appdyno' } },
      { head_repository: null },
      { event: 'push', head_branch: 'ci-trial/a' },
    ]) {
      Object.assign(github, { runs: [], jobs: {} });
      hosts(headOf(r), undefined, more);
      expect([more, await left(r)]).toEqual([more, { run: '', why: none }]);
    }
    github.down = true;
    expect((await left(r)).why).toBe(
      'run here: GitHub did not answer: HTTP 502 for actions/workflows/ci.yml/runs?head_sha=' +
        `${headOf(r)}&per_page=100`,
    );
  });

  it('are of its newest run: a red one is not looked past for the green one before it', async () => {
    const r = repoOf({ adb: ADB });
    hosts(headOf(r));
    hosts(headOf(r), but('linux-unit', 'failure'), { id: 5, run_number: 191 });
    expect((await left(r)).why).toBe('run here: run 5: linux-unit failure');
  });
});

describe('evidence whose lint, types and unit tests are of GitHub', () => {
  it('names the run and what it passed, for a sweep that ran its own gates and for the next on them', async () => {
    const r = repoOf({ adb: ADB });
    const head = headOf(r);
    hosts(head);
    const own = record(
      r,
      5,
      [...HERE, 'ios-build', 'ios.test', 'soak-fixture', 'soak'].map((s) => step(s)),
      {
        ...{ head, clean: true, hosted: RUN, facts: SIMULATOR },
      },
    );
    r.write(`.ci/logs/${own.stamp}-ios.test.json`, JSON.stringify(report()));
    r.write(`.ci/logs/${own.stamp}-soak/soak.json`, JSON.stringify(soakFile()));
    r.write(`.ci/logs/${own.stamp}-soak/soak-mcp.json`, JSON.stringify(mcpFile()));
    const first = await run(r, 'add', own.file, UDID, head);
    expect([first.status, first.stderr]).toEqual([0, '']);
    expect((await run(r, 'gate', head)).stdout).toBe(`${own.file}\n`);
    const second = await run(r, 'add', ran(r, 1, { facts: EMULATOR }), EMU, head, own.file);
    expect([second.status, second.stderr]).toEqual([0, '']);
    const passed = { run: RUN, commit: head, passed: HOSTED_JOBS };
    expect(kept(r).runs).toMatchObject([{ hosted: passed }, { gate: { hosted: passed } }]);
    r.commit('the evidence');
    // the check asks GitHub nothing: the release's own gate holds the tagged commit to every job
    github.down = true;
    const check = await run(r, 'check');
    expect([check.status, check.stderr]).toEqual([0, '']);
    expect(check.stdout).toContain(
      `Its lint, types and unit tests passed on GitHub, in run ${String(RUN)}.`,
    );
  });

  it('is refused while that run goes on, or where it ended red, and is mended once it, or one after it, passed', async () => {
    const r = repoOf({ adb: ADB });
    const head = headOf(r);
    hosts(head, but('viewer-self-test', null));
    const gate = gates(r);
    // a sweep on gates still to pass is not begun
    expect((await run(r, 'gate', head)).status).toBe(1);
    const lacks = (why: string) =>
      `lint, typecheck, unit were left to GitHub's run ${String(RUN)}, which has not passed viewer-self-test: ${why}`;
    const said = await swept(r, gate.file);
    expect(said.map((s) => s.status)).toEqual([1, 1]);
    const going = lacks(`run ${String(RUN)}: viewer-self-test in_progress`);
    expect(must(said[1], 'the second').stderr).toBe(
      `release evidence: ${EMULATOR.device}: ${going}\n`,
    );
    r.commit('the evidence');
    // nor are they named anew: GitHub is waited for, and nothing is run again here
    const early = await run(r, 'regate');
    expect([early.status, early.stderr]).toEqual([
      2,
      `release evidence: ${gate.file} does not answer for this commit's gates: ${going}\n`,
    ]);

    Object.assign(github, { runs: [], jobs: {} });
    hosts(head, but('viewer-self-test', 'failure'));
    const red = await run(r, 'hosted');
    expect(red.status).toBe(1);
    r.commit('the evidence, red');
    const check = await run(r, 'check');
    expect(check.status).toBe(1);
    expect(check.stderr.trim().split('\n')).toEqual(
      [SIMULATOR, EMULATOR].map(
        (f) =>
          `release evidence: ${f.device}: ${lacks(`run ${String(RUN)}: viewer-self-test failure`)}`,
      ),
    );

    hosts(head, undefined, { id: 12, run_number: 191 });
    const green = await run(r, 'hosted');
    expect([green.status, green.stderr]).toEqual([0, '']);
    expect(kept(r).runs.map((x) => x.gate?.hosted?.run)).toEqual([12, 12]);
    r.commit('the evidence, green');
    expect((await run(r, 'check')).stderr).toBe('');
  });

  it('lets GitHub stand for those three steps alone: any other left out is refused, the times of this Mac among them', async () => {
    const r = repoOf({ adb: ADB });
    hosts(headOf(r));
    for (const gone of HERE) {
      const gate = gates(
        r,
        5,
        HERE.filter((s) => s !== gone).map((s) => step(s)),
      );
      const said = await run(r, 'add', ran(r, 1, { facts: EMULATOR }), EMU, headOf(r), gate.file);
      expect([gone, said.stderr]).toEqual([
        gone,
        `release evidence: ${EMULATOR.device}: no step ${gone}: its gates left them out\n`,
      ]);
    }
    // one that ran here and failed is no pass, whatever GitHub's was
    const failed = gates(r, 5, [...HERE.map((s) => step(s)), step('lint', 1)]);
    const said = await run(r, 'add', ran(r, 1, { facts: EMULATOR }), EMU, headOf(r), failed.file);
    expect(said.stderr).toBe(`release evidence: ${EMULATOR.device}: step lint failed (exit 1)\n`);
  });

  it('is held to it where another hand wrote it: no run, another commit, a job not there', async () => {
    const r = repoOf({ adb: ADB });
    const head = headOf(r);
    hosts(head);
    await swept(r, gates(r).file);
    r.commit('the evidence');
    const whole = kept(r);
    const cases: [string, object | undefined][] = [
      [`no step lint, typecheck, unit: its gates left them out`, undefined],
      [
        `lint, typecheck, unit were left to GitHub's run ${String(RUN)}, of another commit: ${'b'.repeat(12)}`,
        { run: RUN, commit: 'b'.repeat(40), passed: HOSTED_JOBS },
      ],
      [
        `lint, typecheck, unit were left to GitHub's run ${String(RUN)}, which has not passed linux-unit`,
        { run: RUN, commit: head, passed: HOSTED_JOBS.filter((j) => j !== 'linux-unit') },
      ],
    ];
    for (const [why, hosted] of cases) {
      const runs = whole.runs.map((x) => ({
        ...x,
        gate: { ...must(x.gate, 'its gates'), hosted },
      }));
      writeFileSync(join(r.dir, FILE), JSON.stringify({ ...whole, runs }));
      r.commit(why);
      const check = await run(r, 'check');
      expect(check.stderr.trim().split('\n')).toEqual(
        [SIMULATOR, EMULATOR].map((f) => `release evidence: ${f.device}: ${why}`),
      );
    }
  });
});

describe("what GitHub's jobs and this Mac's step hold between them", () => {
  const jobs = jobsOf(workflow('ci.yml'));
  const text = (name: string) => must(jobs[name], name);

  it('is each of the three steps, whole: the unit tests on a Mac too, the self test in a job of its own', () => {
    for (const s of HOSTED_STEPS.filter((x) => x !== 'unit'))
      expect(text('linux-unit')).toContain(`      - run: pnpm ${s}\n`);
    const self = 'packages/core/test/viewer-self-test.test.ts';
    const all = `      - run: pnpm test --exclude ${self}\n`;
    expect(text('check')).toContain(all);
    // the viewer and its test build, compiled with no other test beside them
    const compiles = '      - run: pnpm vitest run packages/core/test/viewer-adb.test.ts\n';
    expect(text('check').split(compiles)[1]).toContain(all);
    expect(text('viewer-self-test')).toContain(`      - run: pnpm vitest run ${self}\n`);
    expect(text('linux-unit')).toContain('      - run: pnpm test\n');
  });

  it('is every time judged less strictly on a hosted Mac, judged on this one as before', () => {
    const files = execFileSync('git', ['ls-files', 'packages/*/test/*', 'mac/Viewer'], {
      cwd: root,
      encoding: 'utf8',
    });
    const lenient = files
      .trim()
      .split('\n')
      .filter((f) => /\.(ts|m)$/.test(f) && !f.endsWith('release-evidence-hosted.test.ts'))
      .filter((f) =>
        /process\.env\.(CI|GITHUB_ACTIONS)\b|getenv\("(CI|GITHUB_ACTIONS)"\)/.test(
          readFileSync(join(root, f), 'utf8'),
        ),
      );
    // the viewer's self test is what runs the viewer's own checks
    const tests = lenient.map((f) =>
      f.startsWith('mac/Viewer/SelfTest') ? 'packages/core/test/viewer-self-test.test.ts' : f,
    );
    expect([...new Set(tests)].sort()).toEqual([...MAC_TIMES].sort());
    // and with no CI of the caller's, which would loosen them here too
    const ci = readFileSync(join(root, 'scripts/ci.sh'), 'utf8');
    expect(ci).toContain(
      `step unit-mac env -u CI mise exec -- pnpm exec vitest run ${MAC_TIMES.join(' ')}\n`,
    );
  });
});

describe('ci.sh itself, with GitHub at the rest', () => {
  /** mise as ci.sh calls it, with node as node and vitest's reports and the soak's files left where they are asked for. */
  const MISE = `shift 2
[ "$1" = node ] && { shift; exec ${process.execPath} "$@"; }
echo "$*" >>"$HOME/calls"
[ "$1 $2" = "npx vitest" ] || exit 0
for a in "$@"; do case "$a" in --outputFile.json=*) cp "$HOME/.tools/report.json" "\${a#*=}" ;; esac; done
[ -n "\${APPDYNO_SOAK_OUT:-}" ] || exit 0
mkdir -p "$APPDYNO_SOAK_OUT" && cp "$HOME/.tools/soak.json" "$HOME/.tools/soak-mcp.json" "$APPDYNO_SOAK_OUT"`;
  const UP = `case "$*" in *SurfaceFlinger*) echo 'GLES: Apple M1' ;; *get-state*) echo device ;; esac\n${ADB}`;

  it('sweeps with what GitHub runs left out, and with all of it where GitHub has no run', async () => {
    const r = repoOf({ adb: UP });
    for (const f of ['scripts/ci.sh', 'scripts/ci-lib.sh']) cpSync(join(root, f), join(r.dir, f));
    r.write('.gitignore', '.ci/\n.tools/\n.appdyno-ci/\ncalls\n');
    mkdirSync(join(r.dir, 'android'));
    for (const [f, json] of [
      ['report', report()],
      ['soak', soakFile()],
      ['soak-mcp', mcpFile()],
    ] as const)
      r.write(`.tools/${f}.json`, JSON.stringify(json));
    const tools = toolsOf({
      ...{ mise: MISE, sysctl: 'echo "{ 0.50 0.50 0.50 }"', ps: ':', swift: 'exit 0' },
      ...{ df: 'echo; echo "disk 1 1 99999999 1%"', 'xcode-select': 'echo /none' },
    });
    const sweep = async (device = ['--all-on', EMU]) => {
      r.write('calls', '');
      const args = ['scripts/ci.sh', '--release-evidence', ...device];
      const done = await beside('zsh', args, r.dir, { ...r.env, PATH: `${tools}:${r.env.PATH}` });
      const steps = done.stdout.match(/^ok {3}\S+/gm)?.map((l) => l.slice(5)) ?? [];
      const gates = device.length ? steps.slice(0, steps.indexOf('fixture-install')) : steps;
      return { ...done, gates };
    };
    const head = r.commit('ci.sh');
    hosts(head);
    const hosted = await sweep();
    expect([hosted.status, hosted.stderr]).toEqual([0, '']);
    expect([...hosted.gates].sort()).toEqual([...HERE].sort());
    expect(hosted.stdout).toContain(
      `gate: lint, typecheck and unit are GitHub's, in run ${String(RUN)} of this commit\n`,
    );
    expect(kept(r).runs[0]).toMatchObject({ hosted: { run: RUN, passed: HOSTED_JOBS } });

    r.write('packages/appdyno/src/main.ts', 'export const next = 1;\n');
    r.commit('the next commit, which GitHub has not run');
    const whole = await sweep();
    expect(whole.status).toBe(0);
    expect(whole.stderr).toContain('run here: GitHub has no run of it');
    expect([...whole.gates].sort()).toEqual([...GATES].sort());
    expect(kept(r).runs[0]).not.toHaveProperty('hosted');

    // a unit test alone changed: the devices stand, and the steps before them run with no device
    r.write('packages/core/test/next.test.ts', '\n');
    hosts(r.commit('a unit test'));
    const alone = await sweep([]);
    expect([alone.status, alone.stderr]).toEqual([0, '']);
    expect([...alone.gates].sort()).toEqual([...HERE].sort());
    expect(readFileSync(join(r.dir, 'calls'), 'utf8')).not.toContain('device-tests/');
    expect((await run(r, 'regate')).status).toBe(0);
    expect(kept(r).runs[0]?.gate).toMatchObject({ hosted: { run: RUN, passed: HOSTED_JOBS } });

    // a device test changed, on a commit nothing was built of: run alone, it runs what is built for it first
    r.write('device-tests/android.test.ts', '// APPDYNO_ANDROID_SERIAL, mended\n');
    const mended = r.commit('a device test');
    hosts(mended);
    const rerun = await sweep(['--rerun', 'android', '--all-on', EMU]);
    expect([rerun.status, rerun.stderr]).toEqual([0, '']);
    expect([...rerun.gates].sort()).toEqual([...HERE].sort());
    const [run_] = kept(r).runs;
    expect(run_?.gate).toMatchObject({ commit: mended, hosted: { passed: HOSTED_JOBS } });
    expect(run_?.reruns).toMatchObject([{ of: 'android', commit: mended }]);
    expect(run_?.reruns?.[0]?.steps.map((s) => s.step)).toEqual(['fixture-install']);
    r.commit('the evidence');
    expect((await run(r, 'check')).stderr).toBe('release evidence: no sweep of a simulator\n');
  }, 90_000);

  it('asks at once, for a sweep or a rerun that has no gates of its commit, and for no night or plain run', () => {
    const ci = readFileSync(join(root, 'scripts/ci.sh'), 'utf8');
    const asked = ci.indexOf('release-evidence.mjs hosted $head)');
    const block = ci.slice(ci.lastIndexOf('\n  if ', asked), asked);
    expect(block).toMatch(/^\n {2}if \(\(evidence\)\) && \[\[ -z \$gate_run \]\]; then\n/);
    expect(asked).toBeGreaterThan(ci.indexOf('release-evidence.mjs gate $head)'));
    expect(asked).toBeLessThan(ci.indexOf('\n  preflight '));
  });
});
