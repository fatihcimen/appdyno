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

/**
 * What a device's run does not hold beside that: the unit tests, GitHub's files and what judges the evidence, which no
 * device runs and a commit's gates do; and each device test, whose own change is asked of its suite alone, as
 * release-evidence-suites.mjs has it. A fix of one test of 1.6.2 would have run 75 other suites again, on a product that
 * was the same. The soak's two files, and what the device tests share, are held as the product is. A file wrongly taken
 * for the product costs hours, one wrongly left out a release.
 */
export const BESIDE_DEVICES = new RegExp(
  `${AFTER_RUN.source}|^\\.github/|^packages/[^/]+/test/|^packages/appdyno/scripts/release-evidence[\\w-]*\\.mjs$|^device-tests/(?!soak(-mcp)?\\.test\\.ts$)[^/]+\\.test\\.ts$`,
);

/** Whether a suite's own file is in what changed. @param {string} file @param {string[] | undefined} changed */
export const suiteChanged = (file, changed) =>
  changed?.includes(`device-tests/${file}.test.ts`) === true;

/**
 * Why what ran on commit `at` is no run of the commit at hand, where it is not: `changed` is what changed from it to
 * that commit, none where it is neither that commit nor one before it.
 * @param {string} what what ran: `it`, or `its gates`
 * @param {string} at
 * @param {string[] | undefined} changed
 * @param {RegExp} [left] the files that are no part of what ran: the gates run every file but those of `AFTER_RUN`
 */
export function drift(what, at, changed, left = AFTER_RUN) {
  const on = `${what} ran on ${at.slice(0, 12) || 'no commit it names'}`;
  if (!changed) return `${on}, which is not this commit nor one before it`;
  const shipped = changed.filter((f) => !left.test(f));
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
  commitsOf(r, at).every(([c, tree]) => !drift('it', c, since(c, tree), BESIDE_DEVICES));

/**
 * What changed that ships or is tested since each commit the evidence names, a line each.
 * @param {Evidence} e
 * @param {Since} since
 */
export function drifted(e, since) {
  /** @type {Map<string, string | undefined>} */
  const trees = new Map([[e.commit, undefined]]);
  for (const [c, tree] of e.runs.flatMap((r) => commitsOf(r, r.commit ?? e.commit)))
    trees.set(c, trees.get(c) ?? tree);
  return [...trees].flatMap(([c, tree]) => drift('it', c, since(c, tree), BESIDE_DEVICES) ?? []);
}
