import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import {
  ADB,
  EMULATOR,
  FILE,
  GATES,
  kept,
  ran,
  record,
  repoOf,
  SIMULATOR,
  step,
  type Repo,
} from './release-evidence-repo.js';

const UDID = '8F1C2D3E-4A5B-4C6D-8E7F-0A1B2C3D4E5F';
const MAIN = 'packages/appdyno/src/main.ts';

/** Both sweeps of the commit checked out, each with its gates, written into the evidence as ci.sh writes them. */
const swept = (r: Repo) => {
  const head = r.git('rev-parse', 'HEAD');
  for (const [facts, id] of [
    [SIMULATOR, UDID],
    [EMULATOR, 'emulator-5554'],
  ] as const) {
    const add = r.run('add', ran(r, 3, { gates: true, facts }), id, head);
    expect([add.status, add.stderr]).toEqual([0, '']);
  }
  return head;
};
/** What stands in the tree, in one commit on the first: a history written anew, as a merge replayed on main is. */
const replayed = (r: Repo, message = 'replayed') => {
  r.git('reset', '-q', '--soft', r.first);
  return r.commit(message);
};
/** A commit of `aside` with its two sweeps, then main with the same content in another commit: that one. */
const replay = (r: Repo) => {
  r.write(MAIN, 'export const fixed = 1;\n');
  r.commit('a fix, first tried');
  r.write('pnpm-lock.yaml', 'lockfileVersion: 9\n');
  const was = r.commit('and its lockfile');
  swept(r);
  return { was, head: replayed(r) };
};
/** Every commit no branch leads to taken out of git, as on GitHub, where a commit replaced was never pushed. */
const forget = (r: Repo, commit: string) => {
  r.git('reflog', 'expire', '--expire=now', '--all');
  r.git('gc', '-q', '--prune=now');
  expect(() => r.git('cat-file', '-e', commit)).toThrow();
};
const elsewhere = (commit: string) =>
  `release evidence: it ran on ${commit.slice(0, 12)}, which is not this commit nor one before it\n`;

describe('evidence of a commit replayed with the same content', () => {
  it('stands for the new commit, where git has the old one and where it has not', () => {
    const r = repoOf({ adb: ADB });
    const { was, head } = replay(r);
    expect(r.git('merge-base', was, head)).toBe(r.first);
    const here = r.run('check');
    expect([here.status, here.stderr]).toEqual([0, '']);
    forget(r, was);
    const hosted = r.run('check');
    expect([hosted.status, hosted.stderr]).toEqual([0, '']);
    expect(hosted.stdout).toContain(`Commit \`${was}\`.`);
  });

  it('stands with the docs, the site and the changelog changed on top, as evidence of one before it does', () => {
    const r = repoOf({ adb: ADB });
    const { was } = replay(r);
    r.write('CHANGELOG.md', '## 1.4.0\n');
    r.write('docs/guides/flows.md', 'words\n');
    r.commit('the words');
    forget(r, was);
    expect(r.run('check').stderr).toBe('');
  });

  // refused with the old commit in git, and then without it: two tests, as each starts a program for every change
  it.each([
    ['', false],
    [', the old commit gone', true],
  ])(
    'stands for nothing with one byte changed of what ships or is tested, a file more or less, or its mode%s',
    (_, gone) => {
      const changes: [string, (r: Repo) => void][] = [
        ['a source', (r) => r.write(MAIN, 'export const fixed = 2;\n')],
        ['the lockfile', (r) => r.write('pnpm-lock.yaml', 'lockfileVersion: 9\n\n')],
        ['a suite', (r) => r.write('device-tests/ios.test.ts', '// APPDYNO_IOS_UDID \n')],
        ['a unit test', (r) => r.write('packages/core/test/a.test.ts', '\n')],
        ['a script', (r) => r.write('scripts/ci.sh', '\n')],
        ['a workflow', (r) => r.write('.github/workflows/ci.yml', '\n')],
        ['what a suite reads of the docs', (r) => r.write('docs/examples/vitest/a.flow', '\n')],
        ['a file gone', (r) => void r.git('rm', '-q', 'device-tests/android.test.ts')],
        ['a file renamed', (r) => void r.git('mv', MAIN, 'packages/appdyno/src/other.ts')],
        ['a mode', (r) => chmodSync(join(r.dir, MAIN), 0o755)],
      ];
      const r = repoOf({ adb: ADB });
      const { was, head } = replay(r);
      // each its own branch of one commit on the first
      for (const [i, [, change]] of changes.entries()) {
        r.git('checkout', '-q', '-B', `case-${String(i)}`, head);
        change(r);
        replayed(r);
      }
      if (gone) forget(r, was);
      for (const [i, [what]] of changes.entries()) {
        r.git('checkout', '-q', `case-${String(i)}`);
        const check = r.run('check');
        const said = check.stderr.includes(elsewhere(was));
        expect([what, check.status, said]).toEqual([what, 1, true]);
      }
    },
  );

  it('stands with what no device runs changed on top, as evidence of one before it does', () => {
    const r = repoOf({ adb: ADB });
    const { was, head } = replay(r);
    const at = was.slice(0, 12);
    r.write('packages/appdyno/test/release-evidence-more.test.ts', '\n');
    const judged = r.commit('a test of what judges it');
    // the devices' runs stand, and the steps before them, which run that test, are asked for anew
    const refused = r.run('check').stderr;
    expect(refused).not.toContain(`it ran on ${at}`);
    expect(refused).toContain(`since its gates ran on ${at}, 1 files changed`);
    const steps = GATES.map((s) => step(s));
    record(r, 1, steps, { head: judged, clean: true });
    expect(r.run('regate').stderr).toBe('');
    r.commit('the evidence');
    expect(r.run('check').stderr).toBe('');
    forget(r, was);
    expect(r.run('check').stderr).toBe('');
    expect(kept(r).runs.map((run) => run.commit)).toEqual([was, was]);
    // a source changed on the commit of the same content changed since the run
    r.git('checkout', '-q', '-B', 'source', head);
    r.write(MAIN, 'export const fixed = 2;\n');
    r.commit('a source');
    expect(r.run('check').stderr).toContain(`since it ran on ${at}, 1 files changed`);
  });

  it('is held to what git says of the old commit where git has it, and not to what the file says of itself', () => {
    const r = repoOf({ adb: ADB });
    const { was } = replay(r);
    r.write(MAIN, 'export const other = 1;\n');
    replayed(r);
    const now = r.run(
      'add',
      ran(r, 2, { gates: true, facts: EMULATOR }),
      'emulator-5554',
      r.git('rev-parse', 'HEAD'),
    );
    expect(now.status).toBe(0);
    const [run] = kept(r).runs;
    // the hash of this commit's content, written beside the other commit
    const lied = { ...kept(r), commit: was, runs: [{ ...must(run, 'its run'), commit: was }] };
    writeFileSync(join(r.dir, FILE), JSON.stringify(lied));
    r.commit('the evidence, written by hand');
    expect(r.run('check').stderr).toContain(elsewhere(was));
  });

  it('stands for no commit but its own line where it names no content, as evidence of before it did', () => {
    const r = repoOf({ adb: ADB });
    const { was } = replay(r);
    const e = kept(r);
    const runs = e.runs.map(({ tree: _tree, ...run }) => run);
    writeFileSync(join(r.dir, FILE), JSON.stringify({ ...e, runs }));
    r.commit('evidence with no content named');
    forget(r, was);
    expect(r.run('check').stderr).toBe(elsewhere(was));
  });

  it('gives the next sweep its gates, keeps the other device beside it, and takes a rerun', () => {
    const r = repoOf({ adb: ADB });
    r.write(MAIN, 'export const fixed = 1;\n');
    const was = r.commit('a fix');
    const gates = record(
      r,
      5,
      GATES.map((s) => step(s)),
      { head: was, clean: true },
    );
    const sim = r.run('add', ran(r, 4, { facts: SIMULATOR }), UDID, was, gates.file);
    expect([sim.status, sim.stderr]).toEqual([0, '']);
    r.run('add', ran(r, 4, { failed: true, facts: EMULATOR }), 'emulator-5554', was, gates.file);
    const head = replayed(r);
    expect(r.run('gate', head).stdout).toBe(`${gates.file}\n`);
    const rerun = ['rerun', 'android', 'emulator-5554', head];
    expect(r.run(...rerun).status).toBe(0);
    const done = r.run(...rerun, ran(r, 1, { soak: false, facts: EMULATOR }), gates.file);
    expect([done.status, done.stderr]).toEqual([0, '']);
    r.commit('the evidence');
    forget(r, was);
    const check = r.run('check');
    expect([check.status, check.stderr]).toEqual([0, '']);
    expect(kept(r).runs.map((run) => run.commit)).toEqual([was, was]);
  });
});
