import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import {
  gateOf,
  gateRun,
  merged,
  page,
  problems,
  rerunRefusal,
  runOf,
  withRerun,
} from '../scripts/release-evidence.mjs';
import {
  ADB,
  DAY,
  EMULATOR,
  FILE,
  GATES,
  HOUR,
  kept,
  mcpFile,
  ran,
  record,
  repoOf,
  report,
  SIMULATOR,
  SOAK,
  soakFile,
  stampOf,
  START,
  step,
} from './release-evidence-repo.js';

const COMMIT = 'a'.repeat(40);
const NOW = START + DAY;
type Report = NonNullable<ReturnType<Parameters<typeof runOf>[1]>>;
/** A suite whose smoothness check ran and could not judge on a busy Mac, and whose other case its gate kept back. */
const BUSY: Report = {
  numPassedTests: 3,
  numFailedTests: 0,
  numPendingTests: 2,
  testResults: [
    {
      assertionResults: [
        {
          status: 'skipped',
          fullName: 'scrolls smoothly',
          meta: { notJudged: 'the host was busy' },
        },
        { status: 'skipped', fullName: 'with a second simulator' },
      ],
    },
  ],
};
const FAILED_SOAK = { ratePct: 98.5, passed: false };

/**
 * A simulator's sweep as ci.sh records it, two suites and the soak: with its own gates or with none, and one of the
 * three failed where it is named.
 */
const swept = (o: { gates?: string[]; failing?: string; stamp?: string; busy?: string } = {}) => {
  const failed = (name: string) => name === o.failing || name === `${String(o.failing)}.test`;
  const steps = [...(o.gates ?? GATES), 'ios-build', 'ios.test', 'ios-perf.test', ...SOAK];
  return runOf(
    { stamp: o.stamp ?? stampOf(START), steps: steps.map((s) => step(s, failed(s) ? 1 : 0)) },
    (s) => (s === `${String(o.busy)}.test` ? BUSY : report(failed(s))),
    soakFile(o.failing === 'soak' ? FAILED_SOAK : {}),
    SIMULATOR,
    mcpFile(),
  );
};
const ANDROID = runOf(
  {
    stamp: stampOf(START),
    steps: [...GATES, 'fixture-install', 'android.test', ...SOAK].map((s) => step(s)),
  },
  () => report(),
  soakFile(),
  EMULATOR,
  mcpFile(),
);
/** A suite of that sweep, or its soak, run again alone hours after it, as the evidence keeps it. */
const again = (
  of: string,
  o: { failed?: boolean; after?: number; build?: number; report?: Report } = {},
) => {
  const steps =
    of === 'soak'
      ? [step('ios-build', o.build), step('soak-fixture'), step('soak', o.failed ? 1 : 0)]
      : [step('ios-build', o.build), step(`${of}.test`, o.failed ? 1 : 0)];
  const run = runOf(
    { stamp: stampOf(START + (o.after ?? 3) * HOUR), steps },
    () => o.report ?? report(o.failed),
    of === 'soak' ? soakFile(o.failed ? FAILED_SOAK : {}) : undefined,
    SIMULATOR,
    of === 'soak' ? mcpFile() : undefined,
  );
  const suite = run.suites.find((s) => s.file === of);
  return {
    of,
    at: run.at,
    steps: run.steps,
    ...(suite && { suite }),
    ...(run.soak && { soak: run.soak }),
    ...(run.mcp && { mcp: run.mcp }),
  };
};
type Run = ReturnType<typeof swept>;
const evidence = (simulator: Run) =>
  merged(merged(undefined, '1.4.0', COMMIT, simulator), '1.4.0', COMMIT, ANDROID);
const held = (e: Parameters<typeof problems>[0], now = NOW) =>
  problems(e, {
    version: '1.4.0',
    now,
    since: (c) => (c === COMMIT ? [] : undefined),
    expected: { simulator: ['ios', 'ios-perf'], android: ['android'] },
  });
const on = (...said: string[]) => said.map((p) => `iPhone 18 Pro simulator: ${p}`);

/** A run of the gates alone as ci.sh records it, an hour before the sweep. */
const gates = (o: { head?: string; clean?: boolean; failing?: string; at?: number } = {}) => ({
  stamp: stampOf(o.at ?? START - HOUR),
  head: o.head ?? COMMIT,
  clean: o.clean ?? true,
  steps: [...GATES, 'runner-core'].map((s) => step(s, s === o.failing ? 1 : 0)),
});

describe("a commit's gates, run once", () => {
  it('are those of the run that passed them on that commit, the tree as committed, within the week', () => {
    const run = gates();
    expect(gateRun([run], COMMIT, NOW)).toBe(run);
    expect(gateRun([gates({ head: 'b'.repeat(40) })], COMMIT, NOW)).toBeUndefined();
    expect(gateRun([gates({ clean: false })], COMMIT, NOW)).toBeUndefined();
    expect(gateRun([gates({ failing: 'unit' })], COMMIT, NOW)).toBeUndefined();
    expect(gateRun([run], COMMIT, START + 8 * DAY)).toBeUndefined();
    // a record of before a run said its whole commit and its tree
    const { head: _head, clean: _clean, ...old } = run;
    expect(gateRun([old], COMMIT, NOW)).toBeUndefined();
    expect(gateRun([], COMMIT, NOW)).toBeUndefined();
  });

  it('are the last run of them alone: what is built now is what that run built', () => {
    const run = gates();
    const sweep = { ...gates({ at: START }), steps: [step('ios-build'), step('ios.test', 1)] };
    // a sweep that took them ran none, and a record of the latency suite has no step
    const latency = { stamp: stampOf(START + HOUR) } as Parameters<typeof gateRun>[0][number];
    expect(gateRun([sweep, run, latency], COMMIT, NOW)).toBe(run);
    const other = gates({ head: 'b'.repeat(40), at: START });
    expect(gateRun([run, other], COMMIT, NOW)).toBeUndefined();
    // a sweep that ran them itself answers for the next, whatever its suites did
    const whole = { ...gates({ at: START }), steps: [...gates().steps, step('ios.test', 1)] };
    expect(gateRun([run, whole], COMMIT, NOW)).toBe(whole);
    expect(gateOf(whole).steps.map((s) => s.step)).toEqual([...GATES, 'runner-core']);
  });

  it('answer for a sweep that ran none of them, by the run the evidence names', () => {
    const none = swept({ gates: [] });
    expect(held(evidence(none))).toEqual(
      on(
        'no step install, format, lint, lint-native, typecheck, unit, agent, build: its run left them out',
      ),
    );
    const gate = gateOf(gates());
    expect(gate).toMatchObject({ at: '2026-11-17T14:00:00Z', commit: COMMIT, clean: true });
    expect(held(evidence({ ...none, gate }))).toEqual([]);
  });

  it('are refused of another commit, of a tree with a change, failed, cut short or over a week old', () => {
    const none = swept({ gates: [] });
    const said = (o: Parameters<typeof gates>[0], now = NOW) =>
      held(evidence({ ...none, gate: gateOf(gates(o)) }), now);
    expect(said({ head: 'b'.repeat(40) })).toEqual(
      on('its gates ran on bbbbbbbbbbbb, which is not this commit nor one before it'),
    );
    expect(said({ clean: false })).toEqual(
      on('its gates ran on a tree with a change not committed'),
    );
    expect(said({ failing: 'unit' })).toEqual(on('step unit failed (exit 1)'));
    const cut = gateOf(gates());
    const short = { ...cut, steps: cut.steps.filter((s) => s.step !== 'build') };
    expect(held(evidence({ ...none, gate: short }))).toEqual(
      on('no step build: its gates left them out'),
    );
    // the sweep is of the day, and the gates of eight days before it
    expect(said({ at: START - 8 * DAY + 2 * HOUR }, START + 2 * HOUR)).toEqual(
      on('its gates ran 2026-11-09, over 7 days ago'),
    );
  });

  it('take the place of a gate the sweep failed itself, by a run of them alone on the same commit', () => {
    const flaky = swept({ failing: 'unit' });
    expect(held(evidence(flaky))).toEqual(on('step unit failed (exit 1)'));
    expect(held(evidence({ ...flaky, gate: gateOf(gates()) }))).toEqual([]);
    // a step of the sweep's own that is no gate stays held
    const build = swept({ failing: 'ios-build' });
    expect(held(evidence({ ...build, gate: gateOf(gates()) }))).toEqual(
      on('step ios-build failed (exit 1)'),
    );
  });
});

describe('a failed suite, run again alone', () => {
  const failed = swept({ failing: 'ios-perf' });
  const SAID = 'ios-perf failed: reads low';
  const withRuns = (run: Run, ...reruns: ReturnType<typeof again>[]) =>
    reruns.reduce((e, x) => withRerun(e, SIMULATOR, x), evidence(run));

  it('passes its sweep where it passed later, and both results are kept', () => {
    expect(held(evidence(failed))).toEqual(on(SAID));
    const e = withRuns(failed, again('ios-perf'));
    expect(held(e)).toEqual([]);
    const [simulator, android] = e.runs;
    expect(simulator?.suites.find((s) => s.file === 'ios-perf')).toMatchObject({ failed: 1 });
    expect(simulator?.reruns).toEqual([
      expect.objectContaining({ of: 'ios-perf', at: '2026-11-17T18:00:00Z' }),
    ]);
    expect(simulator?.reruns?.[0]?.suite).toMatchObject({ file: 'ios-perf', passed: 3, failed: 0 });
    expect(android).toEqual({ ...ANDROID, commit: COMMIT });
  });

  it('passes nothing where it failed again, ran nothing, lost a step of its own or is not later', () => {
    expect(held(withRuns(failed, again('ios-perf', { failed: true })))).toEqual(
      on(SAID, `run again alone, ${SAID}`),
    );
    const idle = again('ios-perf');
    const nothing = { ...idle, suite: { ...must(idle.suite, 'its suite'), exit: 3, passed: 0 } };
    expect(held(withRuns(failed, nothing))).toEqual(
      on(SAID, 'run again alone, ios-perf ran nothing, 0 skipped: here no suite may'),
    );
    expect(held(withRuns(failed, again('ios-perf', { build: 65 })))).toEqual(
      on(SAID, 'run again alone, step ios-build failed (exit 65)'),
    );
    expect(held(withRuns(failed, again('ios-perf', { after: -1 })))).toEqual(
      on(SAID, 'the rerun of ios-perf is not later than its sweep'),
    );
    const { suite: _suite, ...lost } = again('ios-perf');
    expect(held(withRuns(failed, lost))).toEqual(
      on(SAID, 'run again alone, ios-perf left no result'),
    );
  });

  it('passes only where it passed what its sweep tried: a case it skipped there is no pass', () => {
    // 1.6.0's smoothness check, failed in the sweep, then skipped in its rerun for a pass
    const skipped = { ...report(), numPassedTests: 2, numPendingTests: 1 };
    expect(held(withRuns(failed, again('ios-perf', { report: skipped })))).toEqual(
      on(SAID, 'run again alone, ios-perf passed 2 of the 3 its sweep ran'),
    );
    // a case its gate kept from running, as in the sweep, takes nothing from a pass
    const gated = { ...report(), numPendingTests: 1 };
    expect(held(withRuns(failed, again('ios-perf', { report: gated })))).toEqual([]);
  });

  it('takes a case that ran and could not judge what it measured for no pass, swept or run again', () => {
    const busy = swept({ busy: 'ios-perf' });
    const BUSY_SAID = 'ios-perf judged nothing of scrolls smoothly: the host was busy';
    expect(held(evidence(busy))).toEqual(on(BUSY_SAID));
    expect(rerunRefusal(evidence(busy), '1.4.0', COMMIT, SIMULATOR, 'ios-perf')).toBeUndefined();
    expect(held(withRuns(busy, again('ios-perf', { report: BUSY })))).toEqual(
      on(BUSY_SAID, `run again alone, ${BUSY_SAID}`),
    );
    expect(held(withRuns(busy, again('ios-perf')))).toEqual([]);
    // a case its gate kept from running is no case that ran
    expect(swept({ busy: 'ios-perf' }).suites.find((s) => s.file === 'ios-perf')).toMatchObject({
      skipped: 2,
      unjudged: ['scrolls smoothly: the host was busy'],
    });
  });

  it('is run again once: a second rerun is refused before it runs, and by the check', () => {
    const may = rerunRefusal(evidence(failed), '1.4.0', COMMIT, SIMULATOR, 'ios-perf');
    expect(may).toBeUndefined();
    const once = withRuns(failed, again('ios-perf', { failed: true }));
    expect(rerunRefusal(once, '1.4.0', COMMIT, SIMULATOR, 'ios-perf')).toBe(
      'ios-perf was run again once already: a suite has one rerun, and then a sweep',
    );
    // written by hand past that refusal, a pass after a failure is still no pass
    const twice = withRuns(failed, again('ios-perf'), again('ios-perf', { after: 4 }));
    expect(held(twice)).toEqual(on('ios-perf was run again 2 times: a suite has one rerun'));
  });

  it('is only what its sweep did not pass, on the device and the commit of that sweep', () => {
    const e = evidence(failed);
    const refused = (of: string, o: { commit?: string; facts?: typeof SIMULATOR } = {}) =>
      rerunRefusal(e, '1.4.0', o.commit ?? COMMIT, o.facts ?? SIMULATOR, of);
    expect(refused('ios')).toBe(
      'ios passed in that sweep: only what failed, or changed since, is run again',
    );
    expect(refused('soak')).toBe('soak passed in that sweep: only what failed is run again');
    expect(refused('android')).toBe('android is no suite of that sweep, nor its soak');
    const none =
      'no sweep of iPhone 18 Pro simulator on this commit to run ios-perf again in: a sweep first';
    expect(refused('ios-perf', { commit: 'b'.repeat(40) })).toBe(none);
    expect(rerunRefusal(undefined, '1.4.0', COMMIT, SIMULATOR, 'ios-perf')).toBe(none);
    expect(refused('ios-perf', { facts: { ...SIMULATOR, os: 'iOS 27.3 (24D5)' } })).toBe(none);
  });

  it('is a suite the busy host postponed too, which measured nothing', () => {
    const suites = failed.suites.map((s) =>
      s.file === 'ios-perf' ? { ...s, exit: 3, failed: 0, failures: [], postponed: true } : s,
    );
    const postponed = { ...failed, suites };
    expect(held(evidence(postponed))).toEqual(
      on('ios-perf was postponed on a busy host, and measured nothing'),
    );
    expect(
      rerunRefusal(evidence(postponed), '1.4.0', COMMIT, SIMULATOR, 'ios-perf'),
    ).toBeUndefined();
    expect(held(withRuns(postponed, again('ios-perf')))).toEqual([]);
  });

  it('is run again after a rerun the busy host postponed, which said nothing of it', () => {
    const { suite, ...late } = again('ios-perf');
    const idle = { ...must(suite, 'its suite'), exit: 3, passed: 0, postponed: true };
    const once = withRuns(failed, { ...late, suite: idle });
    expect(held(once)).toEqual(on(SAID));
    expect(rerunRefusal(once, '1.4.0', COMMIT, SIMULATOR, 'ios-perf')).toBeUndefined();
    const passed = withRuns(failed, { ...late, suite: idle }, again('ios-perf', { after: 4 }));
    expect(held(passed)).toEqual([]);
    const red = again('ios-perf', { after: 4, failed: true });
    const twice = withRuns(failed, { ...late, suite: idle }, red);
    expect(held(twice)).toEqual(on(SAID, `run again alone, ${SAID}`));
    expect(rerunRefusal(twice, '1.4.0', COMMIT, SIMULATOR, 'ios-perf')).toContain('once already');
  });

  it('is the soak as a whole, with the fixture put back before it', () => {
    const soaked = swept({ failing: 'soak' });
    const said = [
      'step soak failed (exit 1)',
      'soak failed: 98.5 % of 1312 calls, 0 faults not reported as they should be',
    ];
    expect(held(evidence(soaked))).toEqual(on(...said));
    expect(rerunRefusal(evidence(soaked), '1.4.0', COMMIT, SIMULATOR, 'soak')).toBeUndefined();
    const e = withRuns(soaked, again('soak'));
    expect(held(e)).toEqual([]);
    expect(e.runs[0]?.soak).toMatchObject({ passed: false });
    expect(e.runs[0]?.reruns?.[0]?.soak).toMatchObject({ passed: true, minutes: 30.4 });
    expect(held(withRuns(soaked, again('soak', { failed: true })))).toEqual(
      on(...said, 'run again alone, step soak failed (exit 1)'),
    );
    // a rerun of a suite answers for no soak
    expect(held(withRuns(soaked, again('ios-perf')))).toEqual(on(...said));
    // nor one with no MCP server's long run beside it
    const { mcp: _mcp, ...alone } = again('soak');
    expect(held(withRuns(soaked, alone))).toEqual(
      on(...said, "run again alone, no MCP soak: the soak's step ran no 20 minutes of one server"),
    );
  });

  it('is listed on the page beside its sweep, with the run its gates are of', () => {
    const gate = gateOf(gates());
    const e = withRerun(evidence(failed), SIMULATOR, again('ios-perf'), gate);
    expect(e.runs[0]?.gate).toBe(gate);
    const text = page(withRerun(e, SIMULATOR, again('soak', { failed: true, after: 4 })));
    expect(text).toContain(
      'The steps before the devices passed on this commit in the run of 2026-11-17T14:00:00Z.',
    );
    expect(text).toContain('| ios-perf | 2 | 1 | 0 | 1 |');
    expect(text).toContain(
      [
        '| run alone | commit | at | result | seconds |',
        '| --- | --- | --- | --- | --- |',
        '| ios-perf | aaaaaaaaaaaa | 2026-11-17T18:00:00Z | 3 passed, 0 failed, 0 skipped | 1 |',
        '| soak | aaaaaaaaaaaa | 2026-11-17T19:00:00Z | 98.5 % of 1312 calls, 30.4 min, failed | 1 |',
      ].join('\n'),
    );
    // a sweep with nothing run again says nothing of it
    expect(page(evidence(swept()))).not.toMatch(/run alone|steps before the devices/);
  });
});

describe('a commit whose changes since are in the docs alone', () => {
  // DOCS and CODE each follow COMMIT: one changed the docs and the changelog, the other a source too
  const DOCS = 'd'.repeat(40);
  const CODE = 'c'.repeat(40);
  const CHANGED: Partial<Record<string, string[]>> = {
    [`${COMMIT}..${DOCS}`]: ['CHANGELOG.md', 'docs/reference/evidence/1.4.0.json'],
    [`${COMMIT}..${CODE}`]: ['CHANGELOG.md', 'packages/core/src/device.ts'],
  };
  /** What changed from a commit to `to`, as git would say it: none where it is not `to` nor one before it. */
  const since = (to: string) => (from: string) => (from === to ? [] : CHANGED[`${from}..${to}`]);
  const SAID = 'since it ran on aaaaaaaaaaaa, 1 files changed that ship or are tested:';
  const checked = (e: Parameters<typeof problems>[0], head: string) =>
    problems(e, {
      version: '1.4.0',
      now: NOW,
      since: since(head),
      expected: { simulator: ['ios', 'ios-perf'], android: ['android'] },
    });

  it("keeps another device's sweep, each run with the commit it ran on, and drops it where code changed", () => {
    const first = merged(undefined, '1.4.0', COMMIT, swept());
    const docs = merged(first, '1.4.0', DOCS, ANDROID, since(DOCS));
    expect(docs.commit).toBe(COMMIT);
    expect(docs.runs.map((r) => [r.kind, r.commit])).toEqual([
      ['simulator', COMMIT],
      ['android', DOCS],
    ]);
    expect(checked(docs, DOCS)).toEqual([]);
    expect(page(docs)).toContain(
      `## sdk_gphone64_arm64 emulator, Android 16 (API 36)\n\nRun on commit \`${DOCS}\`.\n`,
    );
    expect(page(docs)).not.toContain(`Run on commit \`${COMMIT}\``);
    // the tag of a commit after both, by code, holds each to what changed since it
    expect(checked(docs, CODE)).toEqual([
      `${SAID} packages/core/src/device.ts`,
      'it ran on dddddddddddd, which is not this commit nor one before it',
    ]);
    const code = merged(first, '1.4.0', CODE, ANDROID, since(CODE));
    expect([code.commit, code.runs.map((r) => r.kind)]).toEqual([CODE, ['android']]);
    // with nothing said of what changed, another commit is other code
    expect(merged(first, '1.4.0', DOCS, ANDROID).runs.map((r) => r.kind)).toEqual(['android']);
  });

  /** The emulator's sweep of COMMIT, then a simulator's of a commit that changed `file` too. */
  const besideChange = (file: string) => {
    const changed = (c: string) => (c === DOCS ? [] : ['CHANGELOG.md', file]);
    const e = merged(merged(undefined, '1.4.0', COMMIT, ANDROID), '1.4.0', DOCS, swept(), changed);
    const lacks = problems(e, {
      version: '1.4.0',
      now: NOW,
      since: changed,
      expected: { simulator: ['ios', 'ios-perf'], android: ['android'] },
    });
    return { kinds: e.runs.map((r) => r.kind), lacks, changed };
  };

  it('keeps it where a device test, a unit test, a workflow or what judges it changed, its gates run anew', () => {
    for (const file of [
      'device-tests/ios.test.ts',
      'device-tests/network-byaction.simulator.test.ts',
      'packages/appdyno/scripts/release-evidence.mjs',
      'packages/appdyno/scripts/release-evidence-commits.mjs',
      'packages/appdyno/test/release-evidence.test.ts',
      'packages/appdyno/test/release-evidence/android-sweep.json',
      'packages/core/test/device.test.ts',
      '.github/workflows/ci.yml',
    ]) {
      const { kinds, lacks, changed } = besideChange(file);
      expect(kinds, file).toEqual(['android', 'simulator']);
      // lint, types and the unit tests read each of them: the gates are no device's
      expect(lacks, file).toEqual([
        `sdk_gphone64_arm64 emulator: since its gates ran on aaaaaaaaaaaa, 1 files changed that ship or are tested: ${file}`,
      ]);
      expect(gateRun([gates()], DOCS, NOW, changed), file).toBeUndefined();
    }
  });

  it('drops it for the soak, what the device tests share, and any other script', () => {
    for (const file of [
      'device-tests/soak.test.ts',
      'device-tests/soak-mcp.test.ts',
      'device-tests/net-byaction.ts',
      'scripts/device-suites.mjs',
      'packages/appdyno/scripts/hosted-run.mjs',
      'packages/core/scripts/release-evidence.mjs',
    ])
      expect(besideChange(file).kinds, file).toEqual(['simulator']);
  });

  it('drops it for a change of anything else: code, a script, a config, a fixture, the lockfile', () => {
    const first = merged(undefined, '1.4.0', COMMIT, swept());
    for (const file of [
      'packages/core/src/device.ts',
      'device-tests/helpers.ts',
      'scripts/ci.sh',
      'vitest.device.config.ts',
      'pnpm-lock.yaml',
      'android/fixture/src/main/AndroidManifest.xml',
      'mac/Viewer/SelfTest.m',
      'docs/examples/vitest/flows/form.flow',
    ]) {
      const e = merged(first, '1.4.0', DOCS, ANDROID, () => ['CHANGELOG.md', file]);
      expect([e.commit, e.runs.map((r) => r.kind)], file).toEqual([DOCS, ['android']]);
    }
  });

  it("takes a commit's gates from a run of them before a change of the docs alone", () => {
    expect(gateRun([gates()], DOCS, NOW, since(DOCS))).toEqual(gates());
    expect(gateRun([gates()], CODE, NOW, since(CODE))).toBeUndefined();
    const none = swept({ gates: [] });
    const gate = gateOf(gates());
    const at = (commit: string) =>
      merged(merged(undefined, '1.4.0', commit, { ...none, gate }), '1.4.0', commit, ANDROID);
    expect(checked(at(DOCS), DOCS)).toEqual([]);
    expect(page(at(DOCS))).toContain(
      `The steps before the devices passed on commit \`${COMMIT}\` in the run of 2026-11-17T14:00:00Z.`,
    );
    expect(checked(at(CODE), CODE)).toEqual(
      on(
        'since its gates ran on aaaaaaaaaaaa, 1 files changed that ship or are tested: packages/core/src/device.ts',
      ),
    );
  });

  it('runs a failed suite again on such a commit, and holds the rerun to the commit it ran on', () => {
    const failed = evidence(swept({ failing: 'ios-perf' }));
    const asked = (head: string) =>
      rerunRefusal(failed, '1.4.0', head, SIMULATOR, 'ios-perf', since(head));
    expect(asked(DOCS)).toBeUndefined();
    expect(asked(CODE)).toBe(
      'no sweep of iPhone 18 Pro simulator on this commit to run ios-perf again in: a sweep first',
    );
    const rerun = (commit: string) =>
      withRerun(failed, SIMULATOR, { ...again('ios-perf'), commit });
    expect(checked(rerun(DOCS), DOCS)).toEqual([]);
    // a rerun of other code passes nothing, though its sweep's commit is this one
    expect(checked(rerun(CODE), COMMIT)).toEqual([
      'it ran on cccccccccccc, which is not this commit nor one before it',
    ]);
  });
});

const SIMULATOR_ONLY = 'release evidence: no sweep of a simulator\n';

describe('the command, of gates run once and a suite run again', () => {
  it("finds the run that passed a commit's gates, and none for another commit or a tree with a change", () => {
    const r = repoOf();
    const none = r.run('gate', r.first);
    expect([none.status, none.stdout, none.stderr]).toEqual([1, '', '']);
    record(
      r,
      5,
      GATES.map((s) => step(s)),
      { head: r.first, clean: false },
    );
    expect(r.run('gate', r.first).status).toBe(1);
    const { file } = record(
      r,
      4,
      GATES.map((s) => step(s)),
      { head: r.first, clean: true },
    );
    const found = r.run('gate', r.first);
    expect([found.status, found.stdout, found.stderr]).toEqual([0, `${file}\n`, '']);
    expect(r.run('gate', COMMIT).status).toBe(1);
  });

  it('adds a sweep that ran no gate with the run it took them from, and the check holds it to that run', () => {
    const r = repoOf({ adb: ADB });
    const gate = record(
      r,
      4,
      GATES.map((s) => step(s)),
      { head: r.first, clean: true },
    );
    const add = r.run('add', ran(r, 3, {}), 'emulator-5554', r.first, gate.file);
    expect([add.status, add.stderr]).toEqual([0, '']);
    expect(kept(r).runs[0]?.gate).toMatchObject({ commit: r.first, clean: true });
    expect(kept(r).runs[0]?.gate?.steps.map((s) => s.step)).toEqual(GATES);
    expect(kept(r).runs[0]?.steps.map((s) => s.step)).toEqual([
      'fixture-install',
      'soak-fixture',
      'soak',
    ]);
    const check = r.run('check');
    expect([check.status, check.stderr]).toEqual([1, SIMULATOR_ONLY]);
    // with no run named, a sweep that ran none of them is no evidence
    r.run('add', ran(r, 2, {}), 'emulator-5554', r.first);
    expect(r.run('check').stderr).toContain(
      'sdk_gphone64_arm64 emulator: no step install, format, lint, lint-native, typecheck, unit, agent, build',
    );
  });

  it('runs a failed suite again once into its sweep, and the check passes the sweep by it', () => {
    const r = repoOf({ adb: ADB });
    const ask = (...more: string[]) => r.run('rerun', 'android', 'emulator-5554', r.first, ...more);
    const early = ask();
    expect([early.status, early.stderr]).toEqual([
      2,
      'release evidence: no sweep of sdk_gphone64_arm64 emulator on this commit to run android again in: a sweep first\n',
    ]);
    r.run('add', ran(r, 3, { gates: true, failed: true }), 'emulator-5554', r.first);
    expect(r.run('check').stderr).toContain(
      'sdk_gphone64_arm64 emulator: android failed: reads low',
    );
    const may = ask();
    expect([may.status, may.stdout, may.stderr]).toEqual([0, '', '']);
    const done = ask(ran(r, 1, { soak: false }));
    expect([done.status, done.stderr]).toEqual([0, '']);
    expect(done.stdout).toBe(`${FILE}: sdk_gphone64_arm64 emulator, android run again\n`);
    const [run] = kept(r).runs;
    expect(run?.suites).toMatchObject([{ file: 'android', failed: 1 }]);
    expect(run?.reruns).toMatchObject([
      { of: 'android', steps: [{ step: 'fixture-install' }], suite: { passed: 3, failed: 0 } },
    ]);
    const check = r.run('check');
    expect([check.status, check.stderr]).toEqual([1, SIMULATOR_ONLY]);
    expect(check.stdout).toContain('| android | ');
    expect(check.stdout).toContain('| run alone | commit | at | result | seconds |');
    const twice = ask();
    expect([twice.status, twice.stderr]).toEqual([
      2,
      'release evidence: android was run again once already: a suite has one rerun, and then a sweep\n',
    ]);
    expect(r.run('rerun', 'soak', 'emulator-5554', r.first).stderr).toBe(
      'release evidence: soak passed in that sweep: only what failed is run again\n',
    );
  });

  it('names the device as its record read it as the run began, and asks it only where a record has none', () => {
    const r = repoOf({ adb: ADB });
    const began = { ...EMULATOR, os: 'Android 17 (API 37)' };
    const add = r.run('add', ran(r, 3, { gates: true, facts: began }), 'emulator-5554', r.first);
    expect([add.status, add.stderr]).toEqual([0, '']);
    expect(kept(r).runs).toMatchObject([{ kind: 'android', os: 'Android 17 (API 37)' }]);
    // a record ci.sh wrote before it kept the device's facts has none: the device is as adb reads it now
    r.run('add', ran(r, 2, { gates: true }), 'emulator-5554', r.first);
    expect(kept(r).runs.map((x) => x.os)).toEqual(['Android 17 (API 37)', 'Android 16 (API 36)']);
  });

  it('runs again the soak of a sweep whose device was gone by its end, by the device its record named', () => {
    // adb reaches nothing: the emulator's renderer died as its last suite ended, before the soak
    const r = repoOf();
    const add = r.run(
      'add',
      ran(r, 3, { gates: true, soak: false, facts: EMULATOR }),
      'emulator-5554',
      r.first,
    );
    // kept, and said at once to lack its soak, as the check would say it
    const lacks = (p: string) => `release evidence: ${EMULATOR.device}: ${p}\n`;
    expect([add.status, add.stderr]).toEqual([
      1,
      lacks('no soak') + lacks("no MCP soak: the soak's step ran no 20 minutes of one server"),
    ]);
    expect(kept(r).runs).toMatchObject([{ device: EMULATOR.device, os: EMULATOR.os }]);
    // booted again, it answers
    const live = `#!/bin/sh\n${ADB}\n`;
    r.write('.tools/sdk/platform-tools/adb', live);
    const may = r.run('rerun', 'soak', 'emulator-5554', r.first);
    expect([may.status, may.stderr]).toEqual([0, '']);
    const done = r.run('rerun', 'soak', 'emulator-5554', r.first, ran(r, 1, { facts: EMULATOR }));
    expect([done.status, done.stderr]).toEqual([0, '']);
    expect(kept(r).runs[0]?.reruns).toMatchObject([{ of: 'soak', soak: { passed: true } }]);
    // a record with none, of a device gone by its end, names it by what it is and no OS: no rerun stands for it, as
    // a match looser than the model and the OS would let one stand for another device's sweep
    const before = repoOf();
    before.run('add', ran(before, 3, { gates: true, soak: false }), 'emulator-5554', before.first);
    expect(kept(before).runs).toMatchObject([{ device: 'Android emulator', os: 'unknown' }]);
    before.write('.tools/sdk/platform-tools/adb', live);
    expect(before.run('rerun', 'soak', 'emulator-5554', before.first).stderr).toBe(
      `release evidence: no sweep of ${EMULATOR.device} on this commit to run soak again in: a sweep first\n`,
    );
  });

  it("names a commit's gates passed in a run of their own in place of a sweep's failed ones", () => {
    const r = repoOf({ adb: ADB });
    const none = r.run('regate');
    expect([none.status, none.stderr]).toEqual([
      2,
      'release evidence: no evidence of this commit to name its gates in\n',
    ]);
    const steps = [...GATES, 'fixture-install', 'android.test', ...SOAK];
    const sweep = record(
      r,
      3,
      steps.map((s) => step(s, s === 'unit' ? 1 : 0)),
    );
    r.write(`.ci/logs/${sweep.stamp}-android.test.json`, JSON.stringify(report()));
    r.write(`.ci/logs/${sweep.stamp}-soak/soak.json`, JSON.stringify(soakFile()));
    r.write(`.ci/logs/${sweep.stamp}-soak/soak-mcp.json`, JSON.stringify(mcpFile()));
    r.run('add', sweep.file, 'emulator-5554', r.first);
    expect(r.run('check').stderr).toContain(
      'sdk_gphone64_arm64 emulator: step unit failed (exit 1)',
    );
    const early = r.run('regate');
    expect(early.status).toBe(2);
    expect(early.stderr).toContain("passed this commit's gates, the tree as committed");
    record(
      r,
      1,
      GATES.map((s) => step(s)),
      { head: r.first, clean: true },
    );
    const done = r.run('regate');
    expect([done.status, done.stderr]).toEqual([0, '']);
    expect(kept(r).runs[0]?.gate).toMatchObject({ commit: r.first, clean: true });
    const check = r.run('check');
    expect([check.status, check.stderr]).toEqual([1, SIMULATOR_ONLY]);
  });
});

describe('a run whose record is not of the commit at hand, or of its tree as committed', () => {
  it('is written nowhere, a sweep as little as a rerun', () => {
    const r = repoOf({ adb: ADB });
    r.write('packages/appdyno/src/main.ts', 'export const other = 1;\n');
    const other = r.commit('another product');
    const elsewhere = ran(r, 4, { gates: true });
    r.git('checkout', '-q', '-B', 'main', r.first);
    const add = (file: string) => r.run('add', file, 'emulator-5554', r.first);
    const moved = add(elsewhere);
    expect([moved.status, moved.stderr]).toEqual([
      2,
      `release evidence: ${elsewhere} is of ${other.slice(0, 12)}, not of this commit: nothing written\n`,
    ]);
    // a file changed while it ran, and put back before its end
    const touched = (file: string) => {
      const was = JSON.parse(readFileSync(join(r.dir, file), 'utf8')) as object;
      r.write(file, JSON.stringify({ ...was, clean: false }));
      return file;
    };
    const dirty = touched(ran(r, 3.5, { gates: true }));
    const said = (file: string) =>
      `release evidence: ${file} ran on a tree with a change not committed: nothing written\n`;
    expect([add(dirty).status, add(dirty).stderr]).toEqual([2, said(dirty)]);
    expect(existsSync(join(r.dir, FILE))).toBe(false);

    add(ran(r, 3, { gates: true, failed: true }));
    const again = touched(ran(r, 1, { soak: false }));
    const rerun = r.run('rerun', 'android', 'emulator-5554', r.first, again);
    expect([rerun.status, rerun.stderr]).toEqual([2, said(again)]);
    expect(kept(r).runs[0]).not.toHaveProperty('reruns');
  });
});

describe('the command, on a commit whose changes since are in the docs alone', () => {
  it("keeps the simulator's sweep where only the docs changed before the emulator's, and starts again where code did", () => {
    const UDID = '8F1C2D3E-4A5B-4C6D-8E7F-0A1B2C3D4E5F';
    const between = (file: string) => {
      const r = repoOf({ adb: ADB });
      const sim = r.run('add', ran(r, 3, { gates: true, facts: SIMULATOR }), UDID, r.first);
      expect([sim.status, sim.stderr]).toEqual([0, '']);
      r.write(file, 'export const changed = 1;\n');
      const head = r.commit('the evidence of the simulator, and a change');
      return { r, head, add: r.run('add', ran(r, 2, { gates: true }), 'emulator-5554', head) };
    };
    const docs = between('docs/guides/flows.md');
    expect([docs.add.status, docs.add.stdout, docs.add.stderr]).toEqual([
      0,
      `${FILE}: sdk_gphone64_arm64 emulator, 1 suites\n`,
      '',
    ]);
    expect(kept(docs.r)).toMatchObject({
      commit: docs.r.first,
      runs: [
        { kind: 'simulator', commit: docs.r.first },
        { kind: 'android', commit: docs.head },
      ],
    });
    docs.r.commit('the evidence');
    const passed = docs.r.run('check');
    expect([passed.status, passed.stderr]).toEqual([0, '']);
    const code = between('packages/appdyno/src/main.ts');
    expect(code.add.stdout).toBe(
      `${FILE} held ${code.r.first}: it starts again with this commit's run\n${FILE}: sdk_gphone64_arm64 emulator, 1 suites\n`,
    );
    expect(kept(code.r)).toMatchObject({ commit: code.head, runs: [{ kind: 'android' }] });
    code.r.commit('the evidence');
    expect(code.r.run('check').stderr).toBe(SIMULATOR_ONLY);
  });

  it('takes the gates, a rerun and a regate on a commit whose changes since are in the docs alone', () => {
    const r = repoOf({ adb: ADB });
    const ok = GATES.map((s) => step(s));
    const gate = record(r, 5, ok, { head: r.first, clean: true });
    r.run('add', ran(r, 4, { failed: true }), 'emulator-5554', r.first, gate.file);
    r.write('docs/guides/flows.md', 'words\n');
    const docs = r.commit('the evidence, and the docs');
    expect(r.run('gate', docs).stdout).toBe(`${gate.file}\n`);
    expect(r.run('rerun', 'android', 'emulator-5554', docs).status).toBe(0);
    const rerun = ['rerun', 'android', 'emulator-5554', docs, ran(r, 1, { soak: false })];
    const done = r.run(...rerun, gate.file);
    expect([done.status, done.stderr]).toEqual([0, '']);
    expect(kept(r).runs[0]?.reruns).toMatchObject([{ of: 'android', commit: docs }]);
    expect(r.run('check').stderr).toBe(SIMULATOR_ONLY);
    record(r, 0.5, ok, { head: docs, clean: true });
    const regate = r.run('regate');
    expect([regate.status, regate.stderr]).toEqual([0, '']);
    expect(kept(r).runs[0]?.gate).toMatchObject({ commit: docs });
    // a change of the code after them: its gates, a rerun and a regate are those of other code
    r.write('packages/appdyno/src/main.ts', 'export const changed = 1;\n');
    const code = r.commit('the evidence, and the code');
    expect(r.run('gate', code).status).toBe(1);
    expect(r.run('regate').stderr).toBe(
      'release evidence: no evidence of this commit to name its gates in\n',
    );
    expect(r.run('rerun', 'soak', 'emulator-5554', code).stderr).toBe(
      'release evidence: no sweep of sdk_gphone64_arm64 emulator on this commit to run soak again in: a sweep first\n',
    );
  });
});
