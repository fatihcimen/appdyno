// Which commits a run answers for: its own, each later one that changed nothing that ships or that a suite runs, and,
// as its own, one of the same content in another history, for the check of a tag, the next sweep, a run of the gates and
// a rerun alike.
// No git is read here: the caller says what changed, as release-evidence-git.mjs asks it.

/**
 * @typedef {import('./release-evidence-rules.mjs').Evidence} Evidence
 * @typedef {import('./release-evidence-rules.mjs').Run} Run
 */
/**
 * What changed from a commit to the one at hand, by git: none where it is neither that commit, nor one before it, nor
 * of the content of one of them. `tree` is the hash of its content as the run recorded it, where it did.
 * @typedef {(commit: string, tree?: string) => string[] | undefined} Since
 */

/**
 * What may change after the run and before the tag: nothing that ships, or that a suite runs. Of the docs, the suites
 * read the examples' flows and one picture, which are held as code is: release-evidence.test.ts looks for others.
 */
export const AFTER_RUN =
  /^docs\/(?!examples\/|images\/social\.png$)|^site\/|^(CHANGELOG|README)(\.tr)?\.md$/;

/** What judges a device's run, and its own tests: no device runs any of it, and a commit's gates run all of it. */
const JUDGES = /^packages\/appdyno\/(?:scripts|test)\/release-evidence[\w./-]*$/;
/** The soak's suites, a step of a sweep's own that its list of suites does not name. */
const SOAKS = ['soak', 'soak-mcp'];

/**
 * Whether a file is no part of what a device's run ran, beside what may change after any: a device test its sweep did
 * not run, or what judges it. 1.6.2's emulator would have run again for a test of the simulator's alone. A test that
 * device takes only now is no less held: the check asks its sweep for every suite the device takes.
 * @param {Run} r
 */
const besides = (r) => (/** @type {string} */ file) => {
  const test = /^device-tests\/([^/]+)\.test\.ts$/.exec(file)?.[1];
  return test === undefined
    ? JUDGES.test(file)
    : !SOAKS.includes(test) && !r.suites.some((s) => s.file === test);
};

/**
 * Why what ran on commit `at` is no run of the commit at hand, where it is not: `changed` is what changed from it to
 * that commit, none where it is neither that commit nor one before it.
 * @param {string} what what ran: `it`, or `its gates`
 * @param {string} at
 * @param {string[] | undefined} changed
 * @param {(file: string) => boolean} [apart] which files are no part of what ran, beside those of `AFTER_RUN`
 */
export function drift(what, at, changed, apart = () => false) {
  const on = `${what} ran on ${at.slice(0, 12) || 'no commit it names'}`;
  if (!changed) return `${on}, which is not this commit nor one before it`;
  const shipped = changed.filter((f) => !AFTER_RUN.test(f) && !apart(f));
  return shipped.length
    ? `since ${on}, ${shipped.length} files changed that ship or are tested: ${shipped.slice(0, 5).join(', ')}`
    : undefined;
}

/** Where nothing says what changed since another commit, a commit's own runs alone answer for it. */
export const only = (/** @type {string} */ commit) =>
  /** @type {Since} */ ((c) => (c === commit ? [] : undefined));

/**
 * Each commit a run names with the hash of its content, `at` its own: that, and each of its reruns', which is its run's
 * where it names none.
 * @param {Run} r
 * @param {string} at
 * @returns {[string, string | undefined][]}
 */
const commitsOf = (r, at) => [
  [at, r.tree],
  ...(r.reruns ?? []).map(
    /** @returns {[string, string | undefined]} */
    (x) => (x.commit ? [x.commit, x.tree] : [at, r.tree]),
  ),
];

/**
 * Whether a run, of commit `at`, answers for the commit at hand, its reruns with it.
 * @param {Run} r
 * @param {string} at
 * @param {Since} since
 */
export const answers = (r, at, since) =>
  commitsOf(r, at).every(([c, tree]) => !drift('it', c, since(c, tree), besides(r)));

/**
 * What changed that ships or is tested since each commit the evidence names, a line each.
 * @param {Evidence} e
 * @param {Since} since
 */
export function drifted(e, since) {
  /** Each run's commits, and the evidence's own where no run names it. @type {[Run | undefined, string, string | undefined][]} */
  const ran = e.runs.flatMap((r) =>
    commitsOf(r, r.commit ?? e.commit).map(
      ([c, tree]) => /** @type {[Run, string, string | undefined]} */ ([r, c, tree]),
    ),
  );
  if (!ran.some(([, c]) => c === e.commit)) ran.unshift([undefined, e.commit, undefined]);
  /** @type {Map<string, string | undefined>} */
  const trees = new Map();
  for (const [, c, tree] of ran) trees.set(c, trees.get(c) ?? tree);
  const said = ran.map(([r, c]) => drift('it', c, since(c, trees.get(c)), r && besides(r)));
  return [...new Set(said.filter((line) => line !== undefined))];
}
