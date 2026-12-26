import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { BARE, root, toolsOf } from './ci-shell.js';
import { jobsOf, keyOf, needsOf, valueOf, workflow } from './workflow-text.js';

const text = workflow('ci.yml');
const jobs = jobsOf(text);
/** The jobs that take a Mac, by the runner each names. */
const macs = Object.entries(jobs).filter(([, job]) => job.includes('macos-latest'));

const PULL = { event_name: 'pull_request', ref: 'refs/pull/22/merge', run_id: '900' };
const MAIN = { event_name: 'push', ref: 'refs/heads/main', run_id: '901' };
const TAG = { event_name: 'push', ref: 'refs/tags/v1.6.2', run_id: '902' };
const TRIAL = { event_name: 'push', ref: 'refs/heads/ci-trial/a', run_id: '903' };
const HAND = { event_name: 'workflow_dispatch', ref: 'refs/heads/main', run_id: '904' };

describe('a run that a newer push made stale', () => {
  const block = must(/\nconcurrency:\n((?: {2}.+\n)+)/.exec(text)?.[1], 'its group');
  const group = (github: object) => {
    const said = must(keyOf(block, 'group', 2), 'its name');
    return said.replace(/\$\{\{.*\}\}/, (e) => String(valueOf(e, { github })));
  };

  it("ends where it was a pull request's or a trial branch's, and at no other time", () => {
    expect(keyOf(block, 'cancel-in-progress', 2)).toBe('true');
    const again = (github: typeof PULL) => group(github) === group({ ...github, run_id: '999' });
    expect([PULL, TRIAL].map(again)).toEqual([true, true]);
    // main's result is what a release takes for its tag, and a tag's run may be past what cannot be taken back
    expect([MAIN, TAG, HAND].map(again)).toEqual([false, false, false]);
    expect(group(PULL)).not.toBe(group({ ...PULL, ref: 'refs/pull/23/merge' }));
    // a run by hand on a trial branch is a person's, whatever is pushed there next
    expect(again({ ...TRIAL, event_name: 'workflow_dispatch' })).toBe(false);
  });
});

describe("a pull request's Macs", () => {
  const groupOf = (job: string, github: object, node = 26) => {
    const block = must(/^ {4}concurrency:\n((?: {6}.+\n)+)/m.exec(job)?.[1], 'its group');
    return {
      block,
      name: valueOf(must(keyOf(block, 'group', 6), 'its name'), { github, matrix: { node } }),
    };
  };

  it('are the check, the viewer, the native lint and the simulator', () => {
    expect(macs.map(([name]) => name)).toEqual([
      'check',
      'viewer-self-test',
      'native-lint',
      'sim-smoke',
    ]);
  });

  it.each(macs)(
    '%s waits for the one before it, of any pull request, and no wait is dropped',
    (_, job) => {
      const { block, name } = groupOf(job, PULL);
      expect(name).toBe('ci-pull-request-mac');
      // by default a group keeps one waiting job and cancels the rest
      expect(keyOf(block, 'queue', 6)).toBe('max');
      expect(block).not.toContain('cancel-in-progress');
    },
  );

  it('hold back no other run: each of its Mac jobs is in a group of its own', () => {
    for (const github of [MAIN, TAG, TRIAL, HAND]) {
      const names = macs.flatMap(([name, job]) =>
        (name === 'check' ? [26, 22] : [26]).map((node) => groupOf(job, github, node).name),
      );
      expect(new Set(names).size).toBe(5);
      expect(names).toEqual(names.map((): unknown => expect.stringContaining(github.run_id)));
    }
  });

  it.each(macs)(
    '%s takes a Mac only after Linux passed, and fails, not left out, where it did not',
    (_, job) => {
      expect(needsOf(job)).toEqual(['linux-first']);
      const on = (result: string) =>
        valueOf(must(keyOf(job, 'runs-on'), 'its runner'), {
          needs: { 'linux-first': { result } },
        });
      expect(on('success')).toBe('macos-latest');
      for (const result of ['failure', 'cancelled', 'skipped'])
        expect([result, on(result)]).toEqual([result, 'ubuntu-24.04']);
      // a required check that was left out reads as passed: it runs whatever linux-first came to, and fails first of all
      const runs = (github: object, cancelled = false) =>
        valueOf(must(keyOf(job, 'if'), 'its condition'), { github, cancelled: () => cancelled });
      for (const github of [PULL, MAIN, TAG, HAND]) expect(runs(github)).toBe(true);
      expect(runs(PULL, true)).toBe(false);
      const first = must(job.split(/^ {6}(?=- )/m)[1], 'its first step');
      expect(first).toContain("        if: needs.linux-first.result != 'success'\n");
      const r = spawnSync('bash', ['-ec', must(keyOf(first, 'run', 8), 'what it runs')], {
        encoding: 'utf8',
      });
      expect(r.status).toBe(1);
      expect(r.stdout).toMatch(/^::error::linux-unit /);
    },
  );

  it('keep the names the ruleset asks for: a job named otherwise would be waited for in vain', () => {
    expect(Object.values(jobs).filter((job) => keyOf(job, 'name'))).toEqual([]);
  });
});

describe('the wait for Linux', () => {
  const job = must(jobs['linux-first'], 'the job');
  const step = must(job.split(/^ {6}(?=- )/m)[1], 'its step');
  const script = must(/ {8}run: \|\n((?: {10}.*\n|\n)+)/.exec(step)?.[1], 'its script');
  /**
   * The step's script where GitHub says these of linux-unit, one an ask: an empty one is no end yet, and at `down` it
   * refuses, whose body gh prints as it prints an answer.
   */
  const waited = (...said: string[]) => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-linux-first-'));
    writeFileSync(join(dir, 'said'), `${said.join('\n')}\n`);
    const tools = toolsOf({
      gh: `echo "$2" >>asked\nn=$(wc -l <asked | tr -d ' ')\nline=$(sed -n "\${n}p" said)\n[ "$line" = down ] && { echo '{"message":"Server Error"}'; exit 1; }\necho "$line"`,
      sleep: ':',
    });
    const r = spawnSync('bash', ['-eo', 'pipefail', '-c', script], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...BARE,
        PATH: `${tools}:${BARE.PATH}`,
        GITHUB_REPOSITORY: 'a/b',
        GITHUB_RUN_ID: '900',
        GITHUB_RUN_ATTEMPT: '2',
      },
    });
    return {
      status: r.status,
      out: r.stdout,
      asked: readFileSync(join(dir, 'asked'), 'utf8').trim().split('\n'),
    };
  };

  it("is a pull request's alone: main, a tag and a trial go on at once", () => {
    const runs = (github: object) =>
      valueOf(`\${{ ${must(keyOf(step, 'if', 8), 'its condition')} }}`, { github });
    expect([PULL, MAIN, TAG, TRIAL, HAND].map(runs)).toEqual([true, false, false, false, false]);
    expect(needsOf(job)).toEqual([]);
    expect(keyOf(job, 'if')).toBeUndefined();
    expect(job).toMatch(/\n {4}permissions:\n(?: {6}#.*\n)* {6}actions: read\n/);
  });

  it('ends with linux-unit, of this attempt of the run, and fails where that did not pass', () => {
    const ok = waited('', '', 'success');
    expect(ok.status).toBe(0);
    expect(ok.asked).toHaveLength(3);
    expect(ok.asked[0]).toBe('repos/a/b/actions/runs/900/attempts/2/jobs?per_page=100');
    for (const end of ['failure', 'cancelled', 'timed_out', 'skipped']) {
      const r = waited('', end);
      expect([end, r.status, r.out]).toEqual([end, 1, `::error::linux-unit ended in ${end}\n`]);
    }
  });

  it('holds no Mac back for a GitHub that does not answer: it asks again, and goes on past its time', () => {
    expect(waited('down', 'down', 'success').status).toBe(0);
    const never = waited();
    expect(never.status).toBe(0);
    expect(never.out).toContain('::warning::GitHub did not say in 40 minutes how linux-unit ended');
    expect(never.asked).toHaveLength(80);
    // past linux-unit's own limit, and within this job's
    expect(Number(keyOf(must(jobs['linux-unit'], 'it'), 'timeout-minutes'))).toBeLessThan(40);
    expect(Number(keyOf(job, 'timeout-minutes'))).toBeGreaterThan(40);
  });

  it('asks for linux-unit by the name it has here', () => {
    expect(script).toContain('select(.name == "linux-unit") | .conclusion // empty');
    expect(jobs).toHaveProperty('linux-unit');
  });
});

describe('the lint and the types', () => {
  const linux = must(jobs['linux-unit'], 'the job');
  /** Each lint and typecheck of a job, with the Node its last setup-node before it put there. */
  const ran = (job: string) => {
    let node = '';
    return job.split(/^ {6}(?=- )/m).flatMap((step) => {
      node = /^ {10}node-version: (.+)$/m.exec(step)?.[1] ?? node;
      const run = /^(?:- | {8})run: pnpm (lint|typecheck)$/m.exec(step)?.[1];
      return run ? [`${run} on ${node}`] : [];
    });
  };

  it('take no Mac: they say the same on Linux, and held main and a release back by 7 minutes there', () => {
    expect(macs.map(([name, job]) => [name, ran(job)])).toEqual(macs.map(([name]) => [name, []]));
  });

  it("run on Linux on each Node of the check's, as oxlint starts on the one a contributor has", () => {
    const nodes = must(
      /^ {8}node: \[(.+)\]$/m.exec(must(jobs.check, 'the check'))?.[1],
      'its Nodes',
    ).split(', ');
    expect(nodes).toHaveLength(2);
    expect(ran(linux)).toEqual(nodes.flatMap((n) => [`lint on ${n}`, `typecheck on ${n}`]));
  });

  it('run whatever the step before them said, so that one run lists all that fails', () => {
    const steps = linux.split(/^ {6}(?=- )/m).filter((s) => / pnpm (lint|typecheck)$/m.test(s));
    expect(steps).toHaveLength(4);
    for (const step of steps)
      expect(step).toContain("if: ${{ !cancelled() && steps.install.outcome == 'success' }}\n");
  });
});

describe("Dependabot's updates", () => {
  it('come at a quiet hour, and run again only when asked: each push to main ran every open one of them anew', () => {
    const updates = readFileSync(join(root, '.github/dependabot.yml'), 'utf8')
      .split('- package-ecosystem:')
      .slice(1);
    expect(updates).toHaveLength(3);
    for (const update of updates) {
      expect(update).toContain("      interval: weekly\n      day: sunday\n      time: '02:00'\n");
      expect(update).toContain('    rebase-strategy: disabled\n');
    }
  });
});
