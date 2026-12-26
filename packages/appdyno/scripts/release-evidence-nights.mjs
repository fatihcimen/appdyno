// The soaks a Mac keeps for its releases, one file each, a night's of `scripts/ci.sh --soak <serial>` and a sweep's own:
// written here as one begins and as it ends, and read for the next sweep of a release and for its check.
import { existsSync, mkdirSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { kindOf } from '../../../scripts/device-suites.mjs';
import { BESIDE_DEVICES } from './release-evidence-commits.mjs';
import { factsOf, read } from './release-evidence-facts.mjs';
import { contentOf } from './release-evidence-git.mjs';
import { atOf } from './release-evidence-rules.mjs';
import { lastNight, nightProblems, SOAK_STEPS } from './release-evidence-soak.mjs';

/**
 * @typedef {import('./release-evidence-rules.mjs').Facts} Facts
 * @typedef {import('./release-evidence-rules.mjs').Night} Night
 * @typedef {import('./release-evidence-rules.mjs').Run} Run
 */

/** In the person's own folder, as the night and the release stand in two checkouts. */
const NIGHTS = join(homedir(), '.appdyno-ci/soaks');

/**
 * Whether a night's commit holds the product of `to`: as git says it, and as the night recorded it only where git has
 * that commit no longer, as GitHub never had it.
 * @param {string} to
 * @returns {import('./release-evidence-soak.mjs').SameProduct}
 */
export const productOf = (to) => (from, product) =>
  (contentOf(from, BESIDE_DEVICES) ?? product) === contentOf(to, BESIDE_DEVICES);

/**
 * The last night's soak on this Mac of a device and of a commit's product, passed or not. Where one file does not
 * parse none is taken: it may be the last.
 * @param {Facts} facts
 * @param {string} commit
 * @returns {Night | undefined}
 */
export function nightHere(facts, commit) {
  const files = existsSync(NIGHTS) ? readdirSync(NIGHTS).filter((f) => f.endsWith('.json')) : [];
  /** @type {Night[]} */
  const nights = [];
  for (const f of files) {
    try {
      nights.push(/** @type {Night} */ (read(join(NIGHTS, f))));
    } catch (e) {
      console.error(
        `${join(NIGHTS, f)} cannot be read, and no night's soak is taken: ${String(e)}`,
      );
      return undefined;
    }
  }
  return lastNight(nights, facts, contentOf(commit, BESIDE_DEVICES));
}

/**
 * The night's soak that stands in a sweep of this device and commit: the last one, where it lacks nothing.
 * @param {Facts} facts
 * @param {string} commit
 * @param {number} now
 */
export function nightFor(facts, commit, now) {
  const night = nightHere(facts, commit);
  return night && !nightProblems(night, facts, now, productOf(commit)).length ? night : undefined;
}

/**
 * A night's soak, kept for a release: its file. With no run as it begins, so that one killed on the way is there with
 * no soak and is not looked past, and with its run as it ended.
 * @param {string} serial
 * @param {string} commit
 * @param {string} stamp
 * @param {Run | undefined} run
 * @param {boolean} clean whether the tree was as committed, from its beginning to its end
 */
export function keepNight(serial, commit, stamp, run, clean) {
  const { kind, device, os, host } = run ?? factsOf(serial);
  /** @type {Night} */
  const night = {
    ...{ kind, device, os, host },
    at: atOf(stamp),
    commit,
    product: contentOf(commit, BESIDE_DEVICES) ?? '',
    clean,
    steps: run?.steps.filter((s) => SOAK_STEPS.includes(s.step)) ?? [],
    ...(run?.soak && { soak: run.soak }),
    ...(run?.mcp && { mcp: run.mcp }),
  };
  mkdirSync(NIGHTS, { recursive: true });
  const file = join(NIGHTS, `${stamp}-${kindOf(serial)}.json`);
  // whole or not at all: a sweep may read it while it is written
  writeFileSync(`${file}.new`, `${JSON.stringify(night, null, 2)}\n`);
  renameSync(`${file}.new`, file);
  return file;
}
