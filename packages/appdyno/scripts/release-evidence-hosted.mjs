// The steps before the devices that a release's sweep leaves to GitHub's run of its commit, and what that run is held to.
// They run once so, beside the sweep, and not on this Mac too. No file and no tool is read here.

/**
 * What GitHub made of a commit's lint, types and unit tests: its run, and which of the jobs passed. `lacks` says why
 * the rest did not, where any did not.
 * @typedef {{ run: number; commit: string; passed: string[]; lacks?: string }} Hosted
 * @typedef {import('./release-evidence-rules.mjs').Step} Step
 */

export const HOSTED_STEPS = ['lint', 'typecheck', 'unit'];
/** The jobs of ci.yml that run them: the unit tests on a Mac, the viewer's self test beside them, and all on Linux. */
export const HOSTED_JOBS = ['check (26)', 'viewer-self-test', 'linux-unit'];
/**
 * The unit tests that judge a time less strictly on GitHub's shared Macs, by the variable CI: this Mac runs them all the
 * same, in the step `unit-mac`, and as strictly as it did in `unit`.
 */
export const MAC_TIMES = [
  'packages/core/test/view-depth.test.ts',
  'packages/core/test/viewer-self-test.test.ts',
];

/**
 * What a sweep's steps before the devices lack, each problem a line: the ones left out, and those left to GitHub that it
 * did not pass on that commit.
 * @param {Step[]} steps
 * @param {Hosted | undefined} hosted
 * @param {string} commit
 * @param {string[]} gates
 * @param {string} what whose they are
 */
export function leftOut(steps, hosted, commit, gates, what) {
  const absent = (/** @type {string} */ g) => !steps.some((s) => s.step === g);
  const left = hosted ? HOSTED_STEPS.filter(absent) : [];
  const needed = left.length ? [...gates.filter((g) => !left.includes(g)), 'unit-mac'] : gates;
  const out = needed.filter(absent);
  const said = out.length ? [`no step ${out.join(', ')}: its ${what} left them out`] : [];
  if (!hosted || !left.length) return said;
  const to = `${left.join(', ')} were left to GitHub's run ${hosted.run}`;
  if (hosted.commit !== commit)
    return [...said, `${to}, of another commit: ${hosted.commit.slice(0, 12)}`];
  const not = HOSTED_JOBS.filter((j) => !hosted.passed.includes(j));
  if (not.length)
    said.push(
      `${to}, which has not passed ${not.join(', ')}${hosted.lacks ? `: ${hosted.lacks}` : ''}`,
    );
  return said;
}
