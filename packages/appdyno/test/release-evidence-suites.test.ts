import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { BESIDE_DEVICES } from '../scripts/release-evidence-commits.mjs';
import { merged, page, problems, rerunRefusal, runOf } from '../scripts/release-evidence.mjs';
import {
  ADB,
  DAY,
  EMULATOR,
  GATES,
  kept,
  mcpFile,
  ran,
  record,
  repoOf,
  report,
  SOAK,
  soakFile,
  stampOf,
  START,
  step,
  type Repo,
} from './release-evidence-repo.js';

const root = join(import.meta.dirname, '../../..');
const EMU = 'emulator-5554';
const EMU_NAME = EMULATOR.device;
const NO_SIMULATOR = 'release evidence: no sweep of a simulator\n';
const [SWEPT, FIXED, LATER] = ['a', 'b', 'c'].map((c) => c.repeat(40)) as [string, string, string];

/** What ran on the emulator: each step passed, but those named in `failing`. */
const ranThere = (steps: string[], at: number, failing: string[] = []) =>
  runOf(
    { stamp: stampOf(at), steps: steps.map((s) => step(s, failing.includes(s) ? 1 : 0)) },
    (s) => report(failing.includes(s)),
    steps.includes('soak') ? soakFile() : undefined,
    EMULATOR,
    steps.includes('soak') ? mcpFile() : undefined,
  );
const sweep = (failing: string[] = []) =>
  ranThere([...GATES, 'android.test', 'keys.test', ...SOAK], START, failing);
/** A suite run alone on a later commit, `hours` after the sweep began. */
const alone = (of: string, commit: string, hours = 3, failed = false) => {
  const run = ranThere([`${of}.test`], START + hours * 3_600_000, failed ? [`${of}.test`] : []);
  return { of, at: run.at, commit, steps: run.steps, suite: must(run.suites[0], 'its suite') };
};
type Alone = ReturnType<typeof alone>;
/** The gates passed on the commit at hand, as `regate` names them. */
const gate = (commit: string) => ({
  at: '2026-11-17T20:00:00Z',
  commit,
  clean: true,
  steps: GATES.map((s) => step(s)),
});
/** What changed from the sweep's commit to FIXED, and from each of them to LATER. */
const history =
  (changed: { fixed?: string[]; later?: string[] }, head: string) => (from: string) => {
    const { fixed = [], later = [] } = changed;
    if (from === head) return [];
    if (from === SWEPT) return head === FIXED ? fixed : [...fixed, ...later];
    return from === FIXED && head === LATER ? later : undefined;
  };
const evidence = (run: ReturnType<typeof sweep>, reruns: Alone[], head: string) =>
  merged(undefined, '1.4.0', SWEPT, { ...run, gate: gate(head), reruns });
const lacks = (
  e: ReturnType<typeof evidence>,
  since: ReturnType<typeof history>,
  expected = ['android', 'keys'],
) =>
  problems(e, { version: '1.4.0', now: START + DAY, since, expected: { android: expected } })
    .filter((p) => p !== 'no sweep of a simulator')
    .map((p) => p.replace(`${EMU_NAME}: `, ''));
const refusal = (
  e: ReturnType<typeof evidence>,
  of: string,
  head: string,
  since: ReturnType<typeof history>,
  expected = ['android', 'keys'],
) => rerunRefusal(e, '1.4.0', head, EMULATOR, of, since, undefined, expected);

describe('a device test changed after its sweep', () => {
  const fixed = history({ fixed: ['device-tests/keys.test.ts'] }, FIXED);

  it('is run again alone, and every other suite of the sweep stands', () => {
    const before = evidence(sweep(), [], FIXED);
    expect(lacks(before, fixed)).toEqual([
      'keys changed since it ran on aaaaaaaaaaaa: run it again alone',
    ]);
    // though it passed there: that was another file
    expect(refusal(before, 'keys', FIXED, fixed)).toBeUndefined();
    expect(refusal(before, 'android', FIXED, fixed)).toBe(
      'android passed in that sweep: only what failed, or changed since, is run again',
    );
    expect(lacks(evidence(sweep(), [alone('keys', FIXED)], FIXED), fixed)).toEqual([]);
  });

  it('passes by its own result alone, whatever its sweep made of the file before', () => {
    const red = sweep(['keys.test']);
    expect(lacks(evidence(red, [alone('keys', FIXED)], FIXED), fixed)).toEqual([]);
    expect(lacks(evidence(red, [alone('keys', FIXED, 3, true)], FIXED), fixed)).toEqual([
      'keys changed since it ran on aaaaaaaaaaaa, and run again alone, keys failed: reads low',
    ]);
    // fewer cases than its sweep tried: the file holds others now
    const few = alone('keys', FIXED);
    const fewer = { ...few, suite: { ...few.suite, passed: 1 } };
    expect(lacks(evidence(sweep(), [fewer], FIXED), fixed)).toEqual([]);
    expect(
      lacks(evidence(sweep(), [{ ...few, suite: { ...few.suite, passed: 0 } }], FIXED), fixed),
    ).toEqual([
      'keys changed since it ran on aaaaaaaaaaaa, and run again alone, keys ran nothing, 0 skipped: here only flutter, fold, mirror.window.android may',
    ]);
  });

  it('skips no more after a red run than it did there: a change of a word clears no failed case', () => {
    const red = sweep(['keys.test']);
    const { suite, ...run } = alone('keys', FIXED);
    const with_ = (counts: object) => ({ ...run, suite: { ...suite, ...counts } });
    expect(lacks(evidence(red, [with_({ passed: 1, skipped: 2 })], FIXED), fixed)).toEqual([
      'keys changed since it ran on aaaaaaaaaaaa, and run again alone, keys skipped 2 where the run that failed skipped 0',
    ]);
    // a case taken out of the file is no case skipped
    expect(lacks(evidence(red, [with_({ passed: 2 })], FIXED), fixed)).toEqual([]);
    // nor is one that a device's gate keeps from running, in a file whose runs all passed
    expect(lacks(evidence(sweep(), [with_({ passed: 1, skipped: 2 })], FIXED), fixed)).toEqual([]);
    // what failed may be an earlier run alone, of the file as it was then
    const twice = history(
      { fixed: ['device-tests/keys.test.ts'], later: ['device-tests/keys.test.ts'] },
      LATER,
    );
    const second = { ...with_({ passed: 1, skipped: 2 }), at: alone('keys', LATER, 4).at };
    const reruns = [alone('keys', FIXED, 3, true), { ...second, commit: LATER }];
    expect(lacks(evidence(sweep(), reruns, LATER), twice)).toEqual([
      'keys changed since it ran on aaaaaaaaaaaa, and run again alone, keys skipped 2 where the run that failed skipped 0',
    ]);
  });

  it('has one rerun for each time its file changed, and an older one says nothing of the file as it is', () => {
    const twice = history({ fixed: ['device-tests/keys.test.ts'] }, LATER);
    const once = evidence(sweep(), [alone('keys', FIXED, 3, true)], LATER);
    expect(refusal(once, 'keys', LATER, twice)).toBe(
      'keys was run again once already: a suite has one rerun, and then a sweep',
    );
    expect(
      lacks(
        evidence(sweep(), [alone('keys', FIXED, 3, true), alone('keys', LATER, 4)], LATER),
        twice,
      ),
    ).toContain('keys was run again 2 times: a suite has one rerun');

    const again = history(
      { fixed: ['device-tests/keys.test.ts'], later: ['device-tests/keys.test.ts'] },
      LATER,
    );
    expect(refusal(once, 'keys', LATER, again)).toBeUndefined();
    expect(lacks(once, again)).toEqual([
      'keys changed since it ran on bbbbbbbbbbbb: run it again alone',
    ]);
    expect(
      lacks(
        evidence(sweep(), [alone('keys', FIXED, 3, true), alone('keys', LATER, 4)], LATER),
        again,
      ),
    ).toEqual([]);
  });

  it('leaves the rerun of another suite standing, and a failed one of the sweep to its own rerun', () => {
    const since = history({ later: ['device-tests/keys.test.ts'] }, LATER);
    const red = sweep(['android.test']);
    expect(lacks(evidence(red, [alone('android', FIXED)], LATER), since)).toEqual([
      'keys changed since it ran on aaaaaaaaaaaa: run it again alone',
    ]);
    expect(
      lacks(evidence(red, [alone('android', FIXED), alone('keys', LATER, 4)], LATER), since),
    ).toEqual([]);
    expect(lacks(evidence(red, [alone('keys', LATER, 4)], LATER), since)).toEqual([
      'android failed: reads low',
    ]);
  });
});

describe('a device test written after a sweep', () => {
  const since = history({ fixed: ['device-tests/turns.test.ts'] }, FIXED);
  const now = ['android', 'keys', 'turns'];

  it('is run alone into it, and asked for until it was', () => {
    const e = evidence(sweep(), [], FIXED);
    expect(lacks(e, since, now)).toEqual(['1 suites not run: turns']);
    expect(refusal(e, 'turns', FIXED, since, now)).toBeUndefined();
    expect(refusal(e, 'nothing', FIXED, since, now)).toBe(
      'nothing is no suite of that sweep, nor its soak',
    );
    expect(lacks(evidence(sweep(), [alone('turns', FIXED)], FIXED), since, now)).toEqual([]);
    expect(lacks(evidence(sweep(), [alone('turns', FIXED, 3, true)], FIXED), since, now)).toEqual([
      'turns run alone, turns failed: reads low',
    ]);
  });

  it('is asked for no more where it was taken away', () => {
    const gone = history({ fixed: ['device-tests/keys.test.ts'] }, FIXED);
    expect(lacks(evidence(sweep(['keys.test']), [], FIXED), gone, ['android'])).toEqual([]);
  });
});

describe('what a device never runs', () => {
  it('is the docs, the unit tests, the workflows and what judges the evidence, and nothing a suite names', () => {
    for (const f of [
      'docs/guides/flows.md',
      'CHANGELOG.tr.md',
      '.github/workflows/ci.yml',
      'packages/core/test/device.test.ts',
      'packages/appdyno/test/release-evidence/android-sweep.json',
      'packages/appdyno/scripts/release-evidence-rules.mjs',
      'device-tests/keys.test.ts',
    ])
      expect(BESIDE_DEVICES.test(f), f).toBe(true);
    for (const f of [
      'packages/core/src/device.ts',
      'packages/appdyno/package.json',
      'packages/appdyno/scripts/build-helpers.mjs',
      'packages/core/scripts/release-evidence.mjs',
      'device-tests/helpers.ts',
      'device-tests/soak.test.ts',
      'device-tests/soak-mcp.test.ts',
      'device-tests/fixtures/a.test.ts',
      'scripts/ci.sh',
      'scripts/device-suites.mjs',
      'vitest.device.config.ts',
      'pnpm-lock.yaml',
      'mac/Viewer/SelfTest.m',
      'docs/examples/vitest/flows/form.flow',
    ])
      expect(BESIDE_DEVICES.test(f), f).toBe(false);
    // each path a device suite names in its text, or in what the suites share, is held as code is
    const suites = join(root, 'device-tests');
    const named = readdirSync(suites)
      .filter((f) => f.endsWith('.ts'))
      .flatMap((f) => [
        ...readFileSync(join(suites, f), 'utf8').matchAll(
          /['"`](?:\.{1,2}\/)*((?:docs|site|packages|\.github)\/[^'"`]+)['"`]/g,
        ),
      ])
      .map((m) => String(m[1]));
    expect(named.length).toBeGreaterThan(2);
    expect(named.filter((f) => BESIDE_DEVICES.test(f))).toEqual([]);
  });

  it('is no device test that another one takes something from: its change would be theirs too', () => {
    const suites = join(root, 'device-tests');
    const taken = readdirSync(suites)
      .filter((f) => f.endsWith('.ts'))
      .filter((f) =>
        /(?:from|import)\s*\(?\s*['"][^'"]+\.test(?:\.[jt]s)?['"]/.test(
          readFileSync(join(suites, f), 'utf8'),
        ),
      );
    expect(taken).toEqual([]);
  });

  it('leaves the devices of an earlier commit standing, and has the gates run again', () => {
    const since = history(
      { fixed: ['packages/core/test/device.test.ts', '.github/workflows/ci.yml'] },
      FIXED,
    );
    expect(lacks(evidence(sweep(), [], FIXED), since)).toEqual([]);
    const own = merged(undefined, '1.4.0', SWEPT, sweep());
    expect(lacks(own, since)).toEqual([
      'since its gates ran on aaaaaaaaaaaa, 2 files changed that ship or are tested: packages/core/test/device.test.ts, .github/workflows/ci.yml',
    ]);
  });
});

describe('the command, of a device test changed after a sweep', () => {
  /** The gates passed on HEAD in a run of their own, named in the evidence. */
  const regated = (r: Repo) => {
    record(
      r,
      0.2,
      GATES.map((s) => step(s)),
      { head: r.git('rev-parse', 'HEAD'), clean: true },
    );
    return r.run('regate');
  };

  it('runs it alone on the new commit, and the check passes the sweep of the old one by it', () => {
    const r = repoOf({ adb: ADB });
    const add = r.run('add', ran(r, 3, { gates: true }), EMU, r.first);
    expect([add.status, add.stderr]).toEqual([0, '']);
    r.write('device-tests/android.test.ts', '// APPDYNO_ANDROID_SERIAL, mended\n');
    const head = r.commit('the test, mended');
    expect(r.run('check').stderr).toContain(
      `${EMU_NAME}: android changed since it ran on ${r.first.slice(0, 12)}: run it again alone\n`,
    );
    const may = r.run('rerun', 'android', EMU, head);
    expect([may.status, may.stderr]).toEqual([0, '']);
    const done = r.run('rerun', 'android', EMU, head, ran(r, 1, { soak: false }));
    expect([done.status, done.stderr]).toEqual([0, '']);
    expect(regated(r).status).toBe(0);
    const check = r.run('check');
    expect([check.status, check.stderr]).toEqual([1, NO_SIMULATOR]);
    expect(kept(r).runs).toMatchObject([{ commit: r.first, reruns: [{ commit: head }] }]);
    expect(check.stdout).toContain(`| android | ${head.slice(0, 12)} | `);
    // the evidence itself is no change of the product
    r.commit('the evidence');
    expect(r.run('check').stderr).toBe(NO_SIMULATOR);
  });

  it('leaves it standing with a file of the docs whose name git writes in quotes', () => {
    const r = repoOf({ adb: ADB });
    r.run('add', ran(r, 3, { gates: true }), EMU, r.first);
    r.write('docs/guides/ağ kayıtları.md', 'words\n');
    r.commit('the docs, and the evidence');
    expect(r.run('check').stderr).toBe(NO_SIMULATOR);
  });

  it('runs a new one alone too, by what device-suites.mjs lists now, and none of another device', () => {
    const r = repoOf({ adb: ADB });
    r.run('add', ran(r, 3, { gates: true }), EMU, r.first);
    r.write('device-tests/turns.test.ts', '// APPDYNO_ANDROID_SERIAL\n');
    const head = r.commit('a new test');
    expect(r.run('check').stderr).toContain(`${EMU_NAME}: 1 suites not run: turns\n`);
    expect(r.run('rerun', 'turns', EMU, head).status).toBe(0);
    expect(r.run('rerun', 'ios', EMU, head).stderr).toBe(
      'release evidence: ios is no suite of that sweep, nor its soak\n',
    );
    r.write('packages/appdyno/src/main.ts', 'export const changed = 1;\n');
    const other = r.commit('the product');
    expect(r.run('rerun', 'turns', EMU, other).stderr).toBe(
      `release evidence: no sweep of ${EMU_NAME} on this commit to run turns again in: a sweep first\n`,
    );
  });
});

it('names on the page the commit of each suite run alone', () => {
  const text = page(evidence(sweep(), [alone('keys', FIXED)], FIXED));
  expect(text).toContain(
    'Run alone after the sweep: a suite that failed in it, or whose file changed since. The sweep keeps its own result above.',
  );
  expect(text).toContain(
    '| keys | bbbbbbbbbbbb | 2026-11-17T18:00:00Z | 3 passed, 0 failed, 0 skipped | 1 |',
  );
});
