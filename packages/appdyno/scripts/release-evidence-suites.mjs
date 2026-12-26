// What each suite of a device's sweep is held to: its result there, or that of its one run alone after it, where it
// failed there, where its own file changed since, or where it was written later. No file and no tool is read here.
import { suiteChanged } from './release-evidence-commits.mjs';
import { longProblems, stepProblems } from './release-evidence-soak.mjs';

/**
 * @typedef {import('./release-evidence-commits.mjs').Since} Since
 * @typedef {import('./release-evidence-rules.mjs').Rerun} Rerun
 * @typedef {import('./release-evidence-rules.mjs').Run} Run
 * @typedef {import('./release-evidence-rules.mjs').Suite} Suite
 */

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
 * What a suite's result lacks, where it lacks anything, by its counts, as the smoke's summary reads a suite: vitest
 * exits 0 on a file that skipped all it holds. `idle` names the suites that may run nothing.
 * @param {Suite} s
 * @param {string[]} idle
 */
export function suiteProblem(s, idle) {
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
 * What a rerun lacks: a step of its own that failed, then what its suite or its soak does. A suite that failed and is
 * run again alone has no gate left to keep it from running: one that ran nothing passed nothing.
 * @param {Rerun} x
 * @param {string[]} [idle]
 */
const rerunProblem = (x, idle = []) =>
  stepProblems(x.steps)[0] ??
  (x.of === 'soak'
    ? longProblems([], x.soak, x.mcp)[0]
    : x.suite
      ? suiteProblem(x.suite, idle)
      : `${x.of} left no result`);

/** Where a rerun began no later than its sweep, it says nothing after it. @param {Rerun} x @param {Run} r */
const early = (x, r) =>
  Date.parse(x.at) > Date.parse(r.at)
    ? undefined
    : `the rerun of ${x.of} is not later than its sweep`;

/**
 * What is left of a sweep's problems once its reruns are read: a problem stays, with what its rerun lacks, unless that
 * suite's one rerun passed after the sweep, which makes it as young as the sweep is held to be.
 * @param {string[]} said the problems of one suite, or of the soak
 * @param {Rerun | undefined} x
 * @param {Run} r
 * @param {Suite} [s] the suite as the sweep ran it: run again, it passes at least what it tried there
 */
export function afterRerun(said, x, r, s) {
  if (!said.length || !x) return said;
  const tried = s ? s.passed + s.failed : 0;
  const again =
    rerunProblem(x) ??
    (x.suite && x.suite.passed < tried
      ? `${x.of} passed ${x.suite.passed} of the ${tried} its sweep ran`
      : undefined);
  if (again) return [...said, `run again alone, ${again}`];
  const late = early(x, r);
  return late ? [...said, late] : [];
}

/**
 * The runs alone of a suite, or of the soak, that say something of it as it is now: those since which its file did not
 * change, but one the busy host postponed, which measured nothing. One is allowed: another is asked for by a change of
 * the file, and by no failure.
 * @param {Run} r
 * @param {string} of
 * @param {Since} since
 */
export const aloneOf = (r, of, since) =>
  (r.reruns ?? []).filter(
    (x) =>
      x.of === of &&
      !x.suite?.postponed &&
      !(x.commit
        ? suiteChanged(of, since(x.commit, x.tree))
        : suiteChanged(of, since(r.commit ?? '', r.tree))),
  );

/**
 * What a suite's run alone skipped of a file that failed before it was changed: it skips no more than that run did, or
 * a change of one word would clear the case that failed, which nothing ran again. A case that could not judge what it
 * measured counts among the skipped, and is not one that may be skipped.
 * @param {Suite[]} before its runs before this one, the sweep's among them
 * @param {Suite | undefined} s
 * @param {string[]} idle
 */
function dropped(before, s, idle) {
  const red = before.filter((b) => !b.postponed && suiteProblem(b, idle));
  const may = Math.min(...red.map((b) => b.skipped - (b.unjudged?.length ?? 0)));
  return s && s.skipped > may
    ? `${s.file} skipped ${s.skipped} where the run that failed skipped ${may}`
    : undefined;
}

/**
 * What a suite whose file changed since its sweep lacks: what the sweep made of it was of another file, so its run
 * alone answers for it by itself, and as many cases as before are not asked of it.
 * @param {Run} r
 * @param {Suite} swept the suite as the sweep ran it
 * @param {Rerun | undefined} x
 * @param {string[]} idle
 */
function changedProblems(r, swept, x, idle) {
  const { file } = swept;
  const others = (r.reruns ?? []).filter((y) => y.of === file && y !== x && !y.suite?.postponed);
  const runs = [r.commit, ...others.map((y) => y.commit)];
  const on = (/** @type {string | undefined} */ c) =>
    `${file} changed since it ran on ${String(c).slice(0, 12)}`;
  if (!x) return [`${on(runs.at(-1) ?? r.commit)}: run it again alone`];
  const before = [swept, ...others.flatMap((y) => y.suite ?? [])];
  const said = rerunProblem(x, idle) ?? early(x, r) ?? dropped(before, x.suite, idle);
  return said ? [`${on(r.commit)}, and run again alone, ${said}`] : [];
}

/**
 * What the suites of one device's run lack, each problem a line.
 * @param {Run} r
 * @param {Since} since what changed from a commit to the one at hand
 * @param {string[]} expected the suites that device takes now, none where nothing says them
 */
export function suitesProblems(r, since, expected) {
  const idle = MAY_RUN_NOTHING[r.kind] ?? [];
  const swept = new Set(r.suites.map((s) => s.file));
  const out = [];
  const missing = expected.filter((f) => !swept.has(f) && !aloneOf(r, f, since).length);
  if (missing.length)
    out.push(`${missing.length} suites not run: ${missing.slice(0, 5).join(', ')}`);
  for (const of of new Set((r.reruns ?? []).map((x) => x.of))) {
    const [x, ...more] = aloneOf(r, of, since);
    if (more.length)
      out.push(`${of} was run again ${more.length + 1} times: a suite has one rerun`);
    // written after the sweep, it has that run alone
    const said = x && of !== 'soak' && !swept.has(of) && (rerunProblem(x, idle) ?? early(x, r));
    if (said) out.push(`${of} run alone, ${said}`);
  }
  const changed = since(r.commit ?? '', r.tree);
  for (const s of r.suites) {
    const [x] = aloneOf(r, s.file, since);
    if (!suiteChanged(s.file, changed)) {
      const said = suiteProblem(s, idle);
      out.push(...afterRerun(said ? [said] : [], x, r, s));
    } else if (!expected.length || expected.includes(s.file))
      // one that device takes no more has nothing left to run
      out.push(...changedProblems(r, s, x, idle));
  }
  return out;
}
