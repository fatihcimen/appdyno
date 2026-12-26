// What git says of this repository to the evidence of a release: what changed between two commits, and what a commit
// holds of what ships or is tested, by which one written anew in a replayed history is known for the same.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { AFTER_RUN } from './release-evidence-commits.mjs';
import { repo } from './release-evidence-facts.mjs';

/** @typedef {import('./release-evidence-commits.mjs').Since} Since */

/**
 * What git says of this repository. It throws where git fails: nothing said would read as nothing changed.
 * @param {...string} args
 */
export const git = (...args) =>
  execFileSync('git', args, {
    cwd: repo,
    encoding: 'utf8',
    timeout: 60_000,
    maxBuffer: 64 * 1024 * 1024,
  }).trimEnd();

/** @param {...string} args */
const holds = (...args) => spawnSync('git', args, { cwd: repo }).status === 0;

/** @param {string} commit */
const has = (commit) =>
  /^[0-9a-f]{40}$/.test(commit) && holds('cat-file', '-e', `${commit}^{commit}`);

/**
 * One hash over every file of a commit but those `left` names, each by its path, its mode and its content: the same hash
 * is the same files. None where git has no such commit.
 * @param {string} commit
 * @param {RegExp} [left] what may differ: by default what may change after a run and before its tag
 */
export function contentOf(commit, left = AFTER_RUN) {
  if (!has(commit)) return undefined;
  const files = git('ls-tree', '-r', '-z', '--full-tree', commit)
    .split('\0')
    .filter((line) => line && !left.test(line.slice(line.indexOf('\t') + 1)));
  return createHash('sha256').update(files.join('\0')).digest('hex');
}

/** How many commits back one of the same content is looked for: more than a release has, and some seconds of git's. */
const BACK = 500;

/**
 * What changed from a commit to `to`, none where it is neither `to`, nor one before it, nor of the content of one of
 * them: a history replayed without its merges holds each file as it was, in commits of its own, and what came after the
 * run is what came after the commit of its content. The content is as git says it of that commit, and as the run
 * recorded it only where git has the commit no longer, as GitHub never had it. A file moved into the docs is one taken
 * from the code: both of its paths. They are asked for unquoted: git writes a name with a letter such as `ğ` in quotes,
 * and it was then taken for one outside the docs.
 * @param {string} to
 * @returns {Since}
 */
export const sinceTo = (to) => (from, tree) => {
  if (!/^[0-9a-f]{40}$/.test(from)) return undefined;
  if (from === to) return [];
  const changed = (/** @type {string} */ since) =>
    git('diff', '--name-only', '-z', '--no-renames', since, to).split('\0').filter(Boolean);
  if (holds('merge-base', '--is-ancestor', from, to)) return changed(from);
  const held = contentOf(from) ?? tree;
  if (!held) return undefined;
  const line = git('rev-list', `--max-count=${String(BACK)}`, to).split('\n');
  const same = line.find((commit) => contentOf(commit) === held);
  return same ? changed(same) : undefined;
};
