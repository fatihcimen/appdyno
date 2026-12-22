// Which commits a run answers for: its own, and each later one that changed nothing that ships or that a suite runs,
// for the check of a tag, the next sweep, a run of the gates and a rerun alike. No git is read here: the caller says
// what changed.

/**
 * @typedef {import('./release-evidence-rules.mjs').Evidence} Evidence
 * @typedef {import('./release-evidence-rules.mjs').Run} Run
 */
/**
 * What changed from a commit to the one at hand, by git: none where it is neither that commit nor one before it.
 * @typedef {(commit: string) => string[] | undefined} Since
 */

/**
 * What may change after the run and before the tag: nothing that ships, or that a suite runs. Of the docs, the suites
 * read the examples' flows and one picture, which are held as code is: release-evidence.test.ts looks for others.
 */
export const AFTER_RUN =
  /^docs\/(?!examples\/|images\/social\.png$)|^site\/|^(CHANGELOG|README)(\.tr)?\.md$/;

/**
 * Why what ran on commit `at` is no run of the commit at hand, where it is not: `changed` is what changed from it to
 * that commit, none where it is neither that commit nor one before it.
 * @param {string} what what ran: `it`, or `its gates`
 * @param {string} at
 * @param {string[] | undefined} changed
 */
export function drift(what, at, changed) {
  const on = `${what} ran on ${at.slice(0, 12) || 'no commit it names'}`;
  if (!changed) return `${on}, which is not this commit nor one before it`;
  const shipped = changed.filter((f) => !AFTER_RUN.test(f));
  return shipped.length
    ? `since ${on}, ${shipped.length} files changed that ship or are tested: ${shipped.slice(0, 5).join(', ')}`
    : undefined;
}

/** Where nothing says what changed since another commit, a commit's own runs alone answer for it. */
export const only = (/** @type {string} */ commit) =>
  /** @type {Since} */ ((c) => (c === commit ? [] : undefined));

/**
 * Each commit a run names, `at` its own: that, and each of its reruns', which is its run's where it names none.
 * @param {Run} r
 * @param {string} at
 */
const commitsOf = (r, at) => [at, ...(r.reruns ?? []).map((x) => x.commit ?? at)];

/**
 * Whether a run, of commit `at`, answers for the commit at hand, its reruns with it.
 * @param {Run} r
 * @param {string} at
 * @param {Since} since
 */
export const answers = (r, at, since) => commitsOf(r, at).every((c) => !drift('it', c, since(c)));

/**
 * What changed that ships or is tested since each commit the evidence names, a line each.
 * @param {Evidence} e
 * @param {Since} since
 */
export const drifted = (e, since) =>
  [...new Set([e.commit, ...e.runs.flatMap((r) => commitsOf(r, r.commit ?? e.commit))])].flatMap(
    (c) => drift('it', c, since(c)) ?? [],
  );
