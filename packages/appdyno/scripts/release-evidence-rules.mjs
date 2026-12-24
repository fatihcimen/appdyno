// What a release's evidence is held to, and how a run of ci.sh becomes a device's part of it: no file and no tool is
// read here. release-evidence.mjs reads and writes them.
import { answers, drift, drifted, only } from './release-evidence-commits.mjs';

export const FOLDER = 'docs/reference/evidence';
/** What a release is held to: a sweep of each, and a soak of each, each this young and this long, at this rate. */
export const NEEDED = ['simulator', 'android'];
const DAYS = 7;
const SOAK_MINUTES = 30;
const SOAK_RATE = 99;
/** The minutes of one MCP server's long run that the soak's step makes beside the soak, with no fault put in. */
const MCP_MINUTES = 20;
/** The gates a run of ci.sh makes before its devices, by their steps' names: `--smoke-android` runs none of them. */
const GATES = ['install', 'format', 'lint', 'lint-native', 'typecheck', 'unit', 'agent', 'build'];
/** Those and the runner's core, which a Mac with no Xcode leaves out: the steps one passed run answers for a commit. */
const STATIC = [...GATES, 'runner-core'];
/** The soak's own steps, which a rerun of the soak runs again with it. */
const SOAK_STEPS = ['soak-fixture', 'soak'];
/**
 * The suites that may run nothing on a kind of device, each behind a gate of its own no release device opens: a Flutter
 * build given by its own variable, a foldable, and a person's window on a phone. Any other that ran nothing is no pass.
 * So may the simulator's clipboard suite, which skips itself on a Mac that does not sync a simulator's pasteboard, a
 * setting no suite changes. Each list is what a whole sweep of that kind ended on with exit 3, but crashes on a
 * simulator, which the sweep builds a Release fixture for. An iPhone has no list.
 * @type {Partial<Record<string, string[]>>}
 */
export const MAY_RUN_NOTHING = {
  simulator: ['clipboard.simulator', 'flutter', 'fold'],
  android: ['flutter', 'fold', 'mirror.window.android'],
};
/**
 * A step of `scripts/ci.sh`'s run record, a vitest JSON report as far as this reads it, the soak's soak.json, what a
 * device and this Mac are, and what this keeps of a run. A run and a rerun name the commit each ran on, and the hash of
 * its content (`tree`): in a file of before they did, a run's commit is the evidence's, and a rerun's its run's.
 * @typedef {{ step: string; exit: number | null; seconds?: number; postponed?: boolean }} Step
 * @typedef {{ stamp: string; steps: Step[]; head?: string; clean?: boolean; facts?: Facts | null }} RunRecord
 * @typedef {{ numPassedTests: number; numFailedTests: number; numPendingTests: number; numTodoTests?: number; testResults: { assertionResults: { status: string; fullName: string; meta?: { notJudged?: string } }[] }[] }} Report
 * @typedef {{ minutes: number; seed: number; threshold: number; startedAt: string; endedAt: string; leftBehind?: string[]; summary: { ratePct: number; calls: number; failedCalls: number; passed: boolean; mismatches: unknown[]; budgets?: { what: string; early?: number; late?: number; passed?: boolean }[] } }} SoakFile
 * @typedef {{ kind: string; device: string; os: string; host: { macOS: string; xcode: string; node: string } }} Facts
 * @typedef {{ file: string; exit: number | null; postponed?: boolean; passed: number; failed: number; skipped: number; seconds: number; failures: string[]; unjudged?: string[] }} Suite
 * @typedef {{ minutes: number; asked: number; seed: number; threshold: number; ratePct: number; calls: number; failedCalls: number; mismatches: number; passed: boolean }} Soak
 * @typedef {Soak & { judged: number; over: number; serverMb?: [number, number]; agentMb?: [number, number]; leftBehind: number }} Mcp
 * @typedef {{ at: string; commit: string; tree?: string; clean: boolean; steps: Step[] }} Gate
 * @typedef {{ of: string; at: string; commit?: string; tree?: string; steps: Step[]; suite?: Suite; soak?: Soak; mcp?: Mcp }} Rerun
 * @typedef {Facts & { at: string; commit?: string; tree?: string; steps: Step[]; suites: Suite[]; soak?: Soak; mcp?: Mcp; gate?: Gate; reruns?: Rerun[] }} Run
 * @typedef {{ schema: number; version: string; commit: string; runs: Run[] }} Evidence
 * @typedef {import('./release-evidence-commits.mjs').Since} Since
 */

/** A suite's step is its file's name, as ci.sh's sweep names it: `ios.test` for device-tests/ios.test.ts. */
const SUITE = /^(.+)\.test$/;

/**
 * One device's run as the evidence keeps it, from ci.sh's record of it, the report of each suite, the soak's file, and
 * that of its one MCP server's long run where it left one.
 * @param {RunRecord} record
 * @param {(step: string) => Report | undefined} reportOf
 * @param {SoakFile | undefined} soak
 * @param {Facts} facts
 * @param {SoakFile} [mcp]
 * @returns {Run}
 */
export function runOf(record, reportOf, soak, facts, mcp) {
  /** @type {Step[]} */
  const steps = [];
  /** @type {Suite[]} */
  const suites = [];
  for (const { step, exit, seconds = 0, postponed } of record.steps) {
    const file = SUITE.exec(step)?.[1];
    if (!file) {
      steps.push({ step, exit, seconds, ...(postponed && { postponed }) });
      continue;
    }
    const r = reportOf(step);
    const failed = r?.testResults.flatMap((t) =>
      t.assertionResults.filter((a) => a.status === 'failed'),
    );
    // a case that ran and could not judge what it measured, as on a busy Mac, says so in its meta: vitest counts it
    // skipped, as it does one its gate kept from running
    const unjudged = (r?.testResults ?? []).flatMap((t) =>
      t.assertionResults.flatMap((a) =>
        a.meta?.notJudged ? [`${a.fullName}: ${a.meta.notJudged}`] : [],
      ),
    );
    suites.push({
      file,
      exit,
      ...(postponed && { postponed }),
      passed: r?.numPassedTests ?? 0,
      failed: r?.numFailedTests ?? 0,
      skipped: (r?.numPendingTests ?? 0) + (r?.numTodoTests ?? 0),
      seconds,
      failures: r
        ? (failed ?? []).map((a) => a.fullName)
        : ['no report: its run ended before vitest wrote one'],
      ...(unjudged.length && { unjudged }),
    });
  }
  const at = atOf(record.stamp);
  return {
    ...facts,
    at,
    steps,
    suites,
    ...(soak && { soak: soakOf(soak) }),
    ...(mcp && { mcp: mcpOf(mcp) }),
  };
}

/** ci.sh's stamp of a run as a time. */
const atOf = (/** @type {string} */ stamp) =>
  stamp.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z');

/**
 * The run that answers for a commit's gates, of ci.sh's records: the last that ran any of them, as what is built now
 * is what it built, and only where it ran on that commit or one whose changes since are the docs', the tree as
 * committed, each gate passed, within the week. `since` is what changed from a commit to that one.
 * @param {RunRecord[]} records
 * @param {string} commit
 * @param {number} now
 * @param {Since} [since]
 * @returns {RunRecord | undefined}
 */
export function gateRun(records, commit, now, since = only(commit)) {
  const last = records
    .filter((r) => Array.isArray(r.steps) && r.steps.some((s) => STATIC.includes(s.step)))
    .sort((a, b) => (a.stamp < b.stamp ? -1 : 1))
    .at(-1);
  return last && !gateProblems(gateOf(last), since, now).length ? last : undefined;
}

/**
 * A run's gates as the evidence names them: when, on which commit, whether on the tree as committed, and each step.
 * @param {RunRecord} record
 * @returns {Gate}
 */
export const gateOf = (record) => ({
  at: atOf(record.stamp),
  commit: record.head ?? '',
  clean: record.clean === true,
  steps: record.steps.filter((s) => STATIC.includes(s.step)),
});

/**
 * @param {Gate} g
 * @param {Since} since
 * @param {number} now
 */
function gateProblems(g, since, now) {
  const moved = drift('its gates', g.commit, since(g.commit, g.tree));
  const out = moved ? [moved] : [];
  if (!g.clean) out.push('its gates ran on a tree with a change not committed');
  if (!((now - Date.parse(g.at)) / 86_400_000 <= DAYS))
    out.push(`its gates ran ${g.at.slice(0, 10)}, over ${DAYS} days ago`);
  return [...out, ...stepProblems(g.steps), ...absentGates(g.steps, 'gates')];
}

/** @param {Step[]} steps */
const stepProblems = (steps) =>
  steps
    .filter((s) => s.exit !== 0)
    .map((s) => `step ${s.step} ${s.exit === null ? 'did not run' : `failed (exit ${s.exit})`}`);

/** @param {Step[]} steps @param {string} what */
function absentGates(steps, what) {
  const absent = GATES.filter((g) => !steps.some((s) => s.step === g));
  return absent.length ? [`no step ${absent.join(', ')}: its ${what} left them out`] : [];
}

/** @param {SoakFile} s @returns {Soak} */
const soakOf = (s) => ({
  minutes: Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 6_000) / 10,
  asked: s.minutes,
  seed: s.seed,
  threshold: s.threshold,
  ratePct: s.summary.ratePct,
  calls: s.summary.calls,
  failedCalls: s.summary.failedCalls,
  mismatches: s.summary.mismatches.length,
  passed: s.summary.passed,
});

/**
 * One MCP server's long run as the evidence keeps it: the soak's numbers, how many of its budgets had enough samples
 * to be judged and how many were over, the server's and the device agent's memory in MB in the first third and the
 * last, and how many things it left behind. Its pass is the `soak` step's, which runs both.
 * @param {SoakFile} s @returns {Mcp}
 */
const mcpOf = (s) => {
  const budgets = s.summary.budgets ?? [];
  const thirds = (/** @type {RegExp} */ what) => {
    const b = budgets.find((x) => what.test(x.what));
    return b?.early === undefined || b.late === undefined
      ? undefined
      : /** @type {[number, number]} */ ([b.early, b.late]);
  };
  const serverMb = thirds(/^the MCP server, resident$/);
  const agentMb = thirds(/^the device's agent$/);
  return {
    ...soakOf(s),
    judged: budgets.filter((b) => b.passed !== undefined).length,
    over: budgets.filter((b) => b.passed === false).length,
    ...(serverMb && { serverMb }),
    ...(agentMb && { agentMb }),
    leftBehind: s.leftBehind?.length ?? 0,
  };
};

/**
 * The evidence with this run of `commit` in it: in place of the same device's, beside each other device's that answers
 * for this commit, and alone where none does. `since` is what changed from a commit to this one. Each run names its
 * commit, and the evidence the oldest of them, as each kept run's is one before the next's.
 * @param {Evidence | undefined} was
 * @param {string} version
 * @param {string} commit
 * @param {Run} run
 * @param {Since} [since]
 * @returns {Evidence}
 */
export function merged(was, version, commit, run, since = only(commit)) {
  const same = sameAs(run);
  const kept =
    was?.version === version
      ? was.runs
          .map((r) => ({ ...r, commit: r.commit ?? was.commit }))
          .filter((r) => !same(r) && answers(r, r.commit, since))
      : [];
  const runs = [...kept, { ...run, commit }];
  return { schema: 1, version, commit: kept[0]?.commit ?? commit, runs };
}

/**
 * What a tag lacks, by this evidence: each problem a line. `since` is what changed from a commit to the one tagged;
 * `now` is the time of the check, as a commit's own time never grows old; `expected` each kind's suites, as
 * device-suites lists them.
 * @param {Evidence | undefined} e
 * @param {{ version: string; now: number; since: Since; expected: Partial<Record<string, string[]>> }} o
 */
export function problems(e, { version, now, since, expected }) {
  if (!e)
    return [`no ${FOLDER}/${version}.json: run scripts/ci.sh --release-evidence on this commit`];
  if (e.schema !== 1 || e.version !== version)
    return [`${FOLDER}/${version}.json is of ${e.version}, schema ${String(e.schema)}`];
  const out = drifted(e, since);
  for (const kind of NEEDED)
    if (!e.runs.some((r) => r.kind === kind))
      out.push(`no sweep of ${kind === 'android' ? 'an Android device' : `a ${kind}`}`);
  for (const r of e.runs)
    out.push(...runProblems(r, since, now, expected[r.kind] ?? []).map((p) => `${r.device}: ${p}`));
  return out;
}

/**
 * What a suite's result lacks, where it lacks anything, by its counts, as the smoke's summary reads a suite: vitest
 * exits 0 on a file that skipped all it holds. `idle` names the suites that may run nothing.
 * @param {Suite} s
 * @param {string[]} idle
 */
function suiteProblem(s, idle) {
  if (s.postponed) return `${s.file} was postponed on a busy host, and measured nothing`;
  if (s.failed > 0 || (s.exit !== 0 && s.exit !== 3))
    return `${s.file} failed${s.failures[0] ? `: ${s.failures[0]}` : ` (exit ${String(s.exit)})`}`;
  // 1.6.0's smoothness check failed in its sweep and was run again into a skip of what it could not judge: no pass
  const unjudged = s.unjudged?.[0];
  if (unjudged) return `${s.file} judged nothing of ${unjudged}`;
  if (s.passed === 0 && !idle.includes(s.file))
    return `${s.file} ran nothing, ${s.skipped} skipped: here ${idle.length ? `only ${idle.join(', ')}` : 'no suite'} may`;
  return undefined;
}

/**
 * What a soak lacks, its own steps first: one whose step failed is no pass, whatever its file says.
 * @param {Step[]} steps
 * @param {Soak | undefined} k
 */
function soakProblems(steps, k) {
  const out = stepProblems(steps.filter((s) => SOAK_STEPS.includes(s.step)));
  if (!k) return [...out, 'no soak'];
  if (k.minutes < SOAK_MINUTES) out.push(`soak of ${k.minutes} min, under ${SOAK_MINUTES}`);
  if (k.threshold < SOAK_RATE) out.push(`soak held to ${k.threshold} %, under ${SOAK_RATE}`);
  if (!k.passed || k.ratePct < k.threshold || k.mismatches > 0 || k.calls === 0)
    out.push(
      `soak failed: ${k.ratePct} % of ${k.calls} calls, ${k.mismatches} faults not reported as they should be`,
    );
  return out;
}

/**
 * What one MCP server's long run lacks: the soak's step passes where its file skipped, as it does with
 * APPDYNO_SOAK_MCP_MINUTES at 0, or ran short, which judges no memory.
 * @param {Mcp | undefined} m
 */
function mcpProblems(m) {
  if (!m) return [`no MCP soak: the soak's step ran no ${MCP_MINUTES} minutes of one server`];
  const out = [];
  if (m.minutes < MCP_MINUTES) out.push(`MCP soak of ${m.minutes} min, under ${MCP_MINUTES}`);
  if (m.threshold < SOAK_RATE) out.push(`MCP soak held to ${m.threshold} %, under ${SOAK_RATE}`);
  if (!m.passed || m.calls === 0 || m.judged === 0 || m.over > 0 || m.leftBehind > 0)
    out.push(
      `MCP soak failed: ${m.calls} calls, ${m.judged} budgets judged, ${m.over} over, ${m.leftBehind} left behind`,
    );
  return out;
}

/**
 * What a device's long runs lack, the soak's and its MCP server's.
 * @param {Step[]} steps @param {Soak | undefined} k @param {Mcp | undefined} m
 */
const longProblems = (steps, k, m) => [...soakProblems(steps, k), ...mcpProblems(m)];

/**
 * What a rerun lacks: a step of its own that failed, then what its suite or its soak does. A suite run again alone
 * has no gate left to keep it from running: one that ran nothing passed nothing.
 * @param {Rerun} x
 */
const rerunProblem = (x) =>
  stepProblems(x.steps)[0] ??
  (x.of === 'soak'
    ? longProblems([], x.soak, x.mcp)[0]
    : x.suite
      ? suiteProblem(x.suite, [])
      : `${x.of} left no result`);

/**
 * What is left of a sweep's problems once its reruns are read: a problem stays, with what its rerun lacks, unless that
 * suite's one rerun passed after the sweep, which makes it as young as the sweep is held to be.
 * @param {string[]} said the problems of one suite, or of the soak
 * @param {Rerun | undefined} x
 * @param {Run} r
 * @param {Suite} [s] the suite as the sweep ran it: run again, it passes at least what it tried there
 */
function afterRerun(said, x, r, s) {
  if (!said.length || !x) return said;
  const tried = s ? s.passed + s.failed : 0;
  const again =
    rerunProblem(x) ??
    (x.suite && x.suite.passed < tried
      ? `${x.of} passed ${x.suite.passed} of the ${tried} its sweep ran`
      : undefined);
  if (again) return [...said, `run again alone, ${again}`];
  if (!(Date.parse(x.at) > Date.parse(r.at)))
    return [...said, `the rerun of ${x.of} is not later than its sweep`];
  return [];
}

/**
 * What one device's run lacks, each problem a line, as the check of a tag says it after the device's name.
 * @param {Run} r
 * @param {Since} since what changed from a commit to the one at hand
 * @param {number} now
 * @param {string[]} expected
 */
export function runProblems(r, since, now, expected) {
  const out = [];
  const age = (now - Date.parse(r.at)) / 86_400_000;
  if (!(age <= DAYS)) out.push(`run ${r.at.slice(0, 10)}, over ${DAYS} days ago`);
  // a run with gates named is held to those: its own, where it ran any, were run again by that run
  const { gate } = r;
  const held = r.steps.filter(
    (s) => !SOAK_STEPS.includes(s.step) && !(gate && STATIC.includes(s.step)),
  );
  out.push(...stepProblems(held));
  out.push(...(gate ? gateProblems(gate, since, now) : absentGates(r.steps, 'run')));
  const ran = new Set(r.suites.map((s) => s.file));
  const missing = expected.filter((f) => !ran.has(f));
  if (missing.length)
    out.push(`${missing.length} suites not run: ${missing.slice(0, 5).join(', ')}`);
  const reruns = r.reruns ?? [];
  const again = (/** @type {string} */ what) => reruns.find((x) => x.of === what);
  for (const what of new Set(reruns.map((x) => x.of))) {
    const times = reruns.filter((x) => x.of === what).length;
    if (times > 1) out.push(`${what} was run again ${times} times: a suite has one rerun`);
  }
  const idle = MAY_RUN_NOTHING[r.kind] ?? [];
  for (const s of r.suites) {
    const said = suiteProblem(s, idle);
    out.push(...afterRerun(said ? [said] : [], again(s.file), r, s));
  }
  if (r.kind === 'iphone') return out;
  out.push(...afterRerun(longProblems(r.steps, r.soak, r.mcp), again('soak'), r));
  return out;
}

/**
 * Why a suite, or `soak`, may not be run again alone into this evidence, where it may not: there is one rerun a suite,
 * of one its device's sweep did not pass, where that sweep answers for this commit. `since` is what changed from a
 * commit to this one.
 * @param {Evidence | undefined} e
 * @param {string} version
 * @param {string} commit
 * @param {Facts} facts
 * @param {string} of
 * @param {Since} [since]
 */
export function rerunRefusal(e, version, commit, facts, of, since = only(commit)) {
  const same = sameAs(facts);
  const on = e?.version === version ? e.runs : [];
  const r = on.find((x) => same(x) && answers(x, x.commit ?? e?.commit ?? '', since));
  if (!r) return `no sweep of ${facts.device} on this commit to run ${of} again in: a sweep first`;
  if (r.reruns?.some((x) => x.of === of))
    return `${of} was run again once already: a suite has one rerun, and then a sweep`;
  const suite = r.suites.find((s) => s.file === of);
  if (of !== 'soak' && !suite) return `${of} is no suite of that sweep, nor its soak`;
  const said = suite
    ? suiteProblem(suite, MAY_RUN_NOTHING[r.kind] ?? [])
    : longProblems(r.steps, r.soak, r.mcp)[0];
  return said ? undefined : `${of} passed in that sweep: only what failed is run again`;
}

/**
 * The evidence with a rerun beside its device's sweep, both kept, and that run's gates where it names any.
 * @param {Evidence} e
 * @param {Facts} facts
 * @param {Rerun} rerun
 * @param {Gate} [gate]
 * @returns {Evidence}
 */
export function withRerun(e, facts, rerun, gate) {
  const same = sameAs(facts);
  const runs = e.runs.map((r) =>
    same(r) ? { ...r, ...(gate && { gate }), reruns: [...(r.reruns ?? []), rerun] } : r,
  );
  return { ...e, runs };
}

/**
 * A run of the same device: its kind, its model and its OS, each read as its run began, while the device answered. A
 * sweep whose device was read as `unknown` is no sweep of the device a rerun reads, and stays so: a looser match would
 * let a rerun stand for another device's sweep.
 */
const sameAs = (/** @type {Facts} */ f) => (/** @type {Run} */ r) =>
  r.kind === f.kind && r.device === f.device && r.os === f.os;
