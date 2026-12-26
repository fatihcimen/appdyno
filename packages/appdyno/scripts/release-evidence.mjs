// What a release was run on: every suite a simulator and an Android device take, swept one file at a time, and half an
// hour of soak on each, made on a Mac by `scripts/ci.sh --release-evidence --all-on <id>`, one device a run, and kept by
// version in docs/reference/evidence/<version>.json with the commit it ran on. `.github/workflows/release.yml` refuses a
// tag with none for its commit, for an earlier one whose changes since touch only the docs, the site and the changelog,
// or for one of the same content but those in a history written anew. It names the device by its model and OS, never by
// its serial, and no path of this Mac.
//   node packages/appdyno/scripts/release-evidence.mjs ready                          exit 2 where the tree holds a change
//   node packages/appdyno/scripts/release-evidence.mjs gate <commit>
//     the record of the run that passed that commit's gates, exit 1 with none
//   node packages/appdyno/scripts/release-evidence.mjs hosted <commit>
//     GitHub's run a sweep of that commit leaves its lint, types and unit tests to, exit 1 with none
//   node packages/appdyno/scripts/release-evidence.mjs hosted
//     what GitHub made of them since, into the evidence that names its run: for one that had not passed them yet
//   node packages/appdyno/scripts/release-evidence.mjs facts <id>
//     the device's model and OS as JSON, which ci.sh keeps in a sweep's record before its first step
//   node packages/appdyno/scripts/release-evidence.mjs add <run.json> <id> <commit> [<gate.json>]
//     that run's sweep and soak, in place of the same device's, with the run whose gates it took: exit 1 with what the
//     check would refuse of it, which is kept all the same
//   node packages/appdyno/scripts/release-evidence.mjs rerun <suite> <id> <commit> [<run.json> [<gate.json>]]
//     exit 2 where that suite, or `soak`, may not be run again; with a run, its result beside the sweep's own
//   node packages/appdyno/scripts/release-evidence.mjs soaked <serial> <commit> <stamp> [.ci/runs/<stamp>.json]
//     a night's soak of that commit, kept for a release's sweep to take: as it begins, and with the record as it ended
//   node packages/appdyno/scripts/release-evidence.mjs night <serial> <commit>
//     when the night's soak ran that a sweep of that commit takes in place of its own, exit 1 with none
//   node packages/appdyno/scripts/release-evidence.mjs regate
//     the gates HEAD passed in a run of their own, in place of each run's
//   node packages/appdyno/scripts/release-evidence.mjs check [<version>]              exit 1 with what a tag of this commit lacks
//   node packages/appdyno/scripts/release-evidence.mjs show [<version>]               the file as a page a person reads
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { suitesOf } from '../../../scripts/device-suites.mjs';
import { jobsOn } from './hosted-run.mjs';
import { drifted } from './release-evidence-commits.mjs';
import { factsOf, read, repo } from './release-evidence-facts.mjs';
import { contentOf, git, sinceTo } from './release-evidence-git.mjs';
import { HOSTED_JOBS } from './release-evidence-hosted.mjs';
import { keepNight, nightFor, nightHere, productOf } from './release-evidence-nights.mjs';
import { page } from './release-evidence-page.mjs';
import {
  FOLDER,
  gateOf,
  gateProblems,
  gateRun,
  lastGates,
  merged,
  NEEDED,
  problems,
  rerunRefusal,
  runOf,
  runProblems,
  withRerun,
} from './release-evidence-rules.mjs';
import { longOf, redSince, soaked } from './release-evidence-soak.mjs';

export { AFTER_RUN } from './release-evidence-commits.mjs';
export { factsOf } from './release-evidence-facts.mjs';
export { page } from './release-evidence-page.mjs';
export {
  FOLDER,
  gateOf,
  gateRun,
  merged,
  NEEDED,
  problems,
  rerunRefusal,
  runOf,
  withRerun,
} from './release-evidence-rules.mjs';
export { MAY_RUN_NOTHING } from './release-evidence-suites.mjs';

/**
 * @typedef {import('./release-evidence-rules.mjs').Evidence} Evidence
 * @typedef {import('./release-evidence-hosted.mjs').Hosted} Hosted
 * @typedef {import('./release-evidence-rules.mjs').Report} Report
 * @typedef {import('./release-evidence-rules.mjs').Run} Run
 * @typedef {import('./release-evidence-rules.mjs').RunRecord} RunRecord
 * @typedef {import('./release-evidence-rules.mjs').SoakFile} SoakFile
 */

/**
 * What in the tree differs from its commit, but the evidence itself: before a run, files not tracked too, as a stray
 * test file would run; after it, the tracked ones alone, as a sweep may leave a folder of its own behind.
 * @param {'all' | 'no'} untracked
 */
const changes = (untracked) =>
  git('status', '--porcelain', `--untracked-files=${untracked}`, '--', '.', `:!${FOLDER}`)
    .split('\n')
    .filter(Boolean);

const versionHere = () =>
  /** @type {{ version: string }} */ (read(join(repo, 'packages/appdyno/package.json'))).version;

/** @param {string} version */
const evidenceOf = (version) =>
  /** @type {Evidence | undefined} */ (read(join(repo, FOLDER, `${version}.json`)));

/** @param {Evidence} e */
function written(e) {
  const file = join(repo, FOLDER, `${e.version}.json`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(e, null, 2)}\n`);
}

/** Where ci.sh keeps its runs' records, each named by its stamp. */
const RUNS = '.ci/runs';

/**
 * What GitHub has made by now of the steps a run left to it, by its newest run of that commit.
 * @param {string} commit
 * @param {number} run the one the steps were left to
 * @returns {Promise<Hosted>}
 */
async function hostedNow(commit, run) {
  const { run: newest = run, passed, lacks } = await jobsOn(commit, HOSTED_JOBS);
  return { run: newest, commit, passed, ...(lacks && { lacks }) };
}

/** A run's record with GitHub asked of the steps it left there. @param {RunRecord} r @returns {Promise<RunRecord>} */
const withHosted = async (r) =>
  typeof r.hosted === 'number' ? { ...r, hosted: await hostedNow(r.head ?? '', r.hosted) } : r;

/** @param {string} file */
const recordOf = (file) => withHosted(/** @type {RunRecord} */ (read(file)));

/** The record of the last run here that ran any of the gates, as ci.sh left it, with GitHub asked of what it left there. */
async function lastHere() {
  const dir = join(repo, RUNS);
  const records = (existsSync(dir) ? readdirSync(dir) : [])
    .filter((f) => f.endsWith('.json'))
    .map((f) => /** @type {RunRecord} */ (read(join(dir, f))));
  const last = lastGates(records);
  return last && withHosted(last);
}

/**
 * The record that answers for a commit's gates, among those ci.sh left here.
 * @param {string} commit
 */
async function gateHere(commit) {
  const last = await lastHere();
  return last && gateRun([last], commit, Date.now(), sinceTo(commit));
}

/**
 * Whether nothing of a run is written, and why, said: its record is of another commit, or of a tree changed on the way.
 * @param {string} file
 * @param {string} commit
 */
function refused(file, commit) {
  const { head = '', clean } = /** @type {RunRecord} */ (read(file));
  const why =
    head !== commit
      ? `is of ${head.slice(0, 12) || 'no commit it names'}, not of this commit`
      : clean !== true && 'ran on a tree with a change not committed';
  if (why) console.error(`release evidence: ${file} ${why}: nothing written`);
  return Boolean(why);
}

/**
 * A run as the evidence keeps it, from ci.sh's record of it and what it left in the logs. The device is as the record
 * read it before the first step: one that died during the run is asked of now only where a record has none.
 * @param {string} recordFile
 * @param {string} serial
 */
async function ranOn(recordFile, serial) {
  const record = await recordOf(recordFile);
  const logs = (/** @type {string} */ name) => join(repo, '.ci/logs', `${record.stamp}-${name}`);
  return runOf(
    record,
    (step) => /** @type {Report | undefined} */ (read(logs(`${step}.json`))),
    /** @type {SoakFile | undefined} */ (read(join(logs('soak'), 'soak.json'))),
    record.facts ?? factsOf(serial),
    /** @type {SoakFile | undefined} */ (read(join(logs('soak'), 'soak-mcp.json'))),
  );
}

/**
 * The suites a release needs of a kind of device, by the names a sweep's steps give them: an iPhone's are not held.
 * @param {string} kind
 */
const expectedOf = (kind) =>
  NEEDED.includes(kind)
    ? suitesOf(kind).map((f) => f.replace(/^device-tests\/|\.test\.ts$/g, ''))
    : [];

/** The hash of a commit's content, to be named beside it: git has the commit now, and may not where a tag is checked. */
const treeOf = (/** @type {string} */ commit) => {
  const tree = contentOf(commit);
  return tree ? { tree } : {};
};

/** A run's gates as the evidence names them, with the content they ran on. */
const gateHeld = (/** @type {RunRecord} */ record) => {
  const gate = gateOf(record);
  return { ...gate, ...treeOf(gate.commit) };
};

/** @param {string | undefined} gateFile */
const gateIn = async (gateFile) => (gateFile ? gateHeld(await recordOf(gateFile)) : undefined);

/** How long after a sweep began its tag may still be checked: a night too old by then would cost the sweep its soak. */
const SWEEP_AHEAD = 24 * 3_600_000;

/**
 * This run's sweep and soak, into this version's evidence, with the run whose gates it took where it ran none, and what
 * the check of a tag will refuse of it, said now: it is kept all the same, for a rerun to mend.
 * @param {string} recordFile
 * @param {string} serial
 * @param {string} commit
 * @param {string} [gateFile]
 */
async function add(recordFile, serial, commit, gateFile) {
  if (git('rev-parse', 'HEAD') !== commit) {
    console.error(`HEAD moved from ${commit} while it ran: nothing written`);
    return 2;
  }
  if (refused(recordFile, commit)) return 2;
  const gate = await gateIn(gateFile);
  const ran = await ranOn(recordFile, serial);
  // a sweep that left its soak to an earlier one names it, asked for again now: a later one may have been red
  const night = soaked(ran) ? undefined : nightFor(ran, commit, Date.now());
  const run = { ...ran, commit, ...treeOf(commit), ...(night && { night }), ...(gate && { gate }) };
  const version = versionHere();
  const was = evidenceOf(version);
  const since = sinceTo(commit);
  const e = merged(was, version, commit, run, since);
  // another device's run stays where it answers for this commit, its changes since in the docs alone
  if (was && was.commit !== commit && e.runs.length === 1)
    console.log(
      `${FOLDER}/${version}.json held ${was.commit}: it starts again with this commit's run`,
    );
  written(e);
  console.log(`${FOLDER}/${version}.json: ${run.device}, ${String(run.suites.length)} suites`);
  const said = runProblems(run, since, Date.now(), expectedOf(run.kind), productOf(commit));
  for (const line of said) console.error(`release evidence: ${run.device}: ${line}`);
  return said.length ? 1 : 0;
}

/**
 * Whether a suite, or `soak`, may be run again alone on this device, and with a run, its result beside the sweep's.
 * @param {string} of
 * @param {string} serial
 * @param {string} commit
 * @param {string} [recordFile]
 * @param {string} [gateFile]
 */
async function rerun(of, serial, commit, recordFile, gateFile) {
  if (git('rev-parse', 'HEAD') !== commit) {
    console.error(`HEAD moved from ${commit} while it ran: nothing written`);
    return 2;
  }
  if (recordFile && refused(recordFile, commit)) return 2;
  const version = versionHere();
  const e = evidenceOf(version);
  const run = recordFile ? await ranOn(recordFile, serial) : undefined;
  const facts = run ?? factsOf(serial);
  const long = (/** @type {Run} */ r) => [
    ...longOf(r, Date.now(), productOf(commit)),
    ...redSince(r, nightHere(r, commit)),
  ];
  const refusal = rerunRefusal(
    e,
    version,
    commit,
    facts,
    of,
    sinceTo(commit),
    long,
    expectedOf(facts.kind),
  );
  if (!e || refusal) {
    console.error(`release evidence: ${String(refusal)}`);
    return 2;
  }
  if (!run) return 0;
  const suite = run.suites.find((s) => s.file === of);
  const { at, soak, mcp } = run;
  const gate = await gateIn(gateFile);
  // the gates of a commit that had none are its own, and are named as those
  const steps = run.steps.filter((s) => !gate?.steps.some((g) => g.step === s.step));
  const again = of === 'soak' && { ...(soak && { soak }), ...(mcp && { mcp }) };
  const x = { of, at, commit, ...treeOf(commit), steps, ...(suite && { suite }), ...again };
  written(withRerun(e, facts, x, gate));
  console.log(`${FOLDER}/${version}.json: ${run.device}, ${of} run again`);
  return 0;
}

/**
 * What the last run's gates lack where that is GitHub's part of them alone: nothing is run again here for it.
 * @param {string} commit
 */
async function waitsFor(commit) {
  const last = await lastHere();
  if (typeof last?.hosted !== 'object' || !last.hosted) return undefined;
  const lacks = (/** @type {Hosted} */ h) =>
    gateProblems(gateOf({ ...last, hosted: h }), sinceTo(commit), Date.now());
  return lacks({ ...last.hosted, passed: HOSTED_JOBS }).length
    ? undefined
    : `${RUNS}/${last.stamp}.json does not answer for this commit's gates: ${lacks(last.hosted).join('; ')}`;
}

/** The gates HEAD passed in a run of their own, in place of each run's: no gate is run again with a device. */
async function regate() {
  const version = versionHere();
  const e = evidenceOf(version);
  const head = git('rev-parse', 'HEAD');
  if (!e || drifted(e, sinceTo(head)).length) {
    console.error('release evidence: no evidence of this commit to name its gates in');
    return 2;
  }
  const record = await gateHere(head);
  if (!record) {
    const waits = await waitsFor(head);
    console.error(
      `release evidence: ${waits ?? `no run in ${RUNS} passed this commit's gates, the tree as committed: scripts/ci.sh first`}`,
    );
    return 2;
  }
  const gate = gateHeld(record);
  written({ ...e, runs: e.runs.map((r) => ({ ...r, gate })) });
  console.log(`${FOLDER}/${version}.json: the gates of the run of ${gate.at}`);
  return 0;
}

/**
 * GitHub's run that a sweep of this commit leaves its lint, types and unit tests to: one that passed them, or still may.
 * @param {string} commit
 */
async function hosted(commit) {
  const { run, passed, going, lacks } = await jobsOn(commit, HOSTED_JOBS);
  const theirs = run !== undefined && (going || passed.length === HOSTED_JOBS.length);
  if (theirs) console.log(String(run));
  else console.error(`run here: ${String(lacks)}`);
  return theirs ? 0 : 1;
}

/** GitHub asked again of the steps this version's evidence left to it, where it had not passed them yet. */
async function rehost() {
  const e = evidenceOf(versionHere());
  if (!e) {
    console.error('release evidence: no evidence of this version');
    return 2;
  }
  const again = async (/** @type {Hosted | undefined} */ h) =>
    h && h.passed.length < HOSTED_JOBS.length ? hostedNow(h.commit, h.run) : h;
  const runs = [];
  /** @type {string[]} */
  const said = [];
  for (const r of e.runs) {
    const [own, gates] = [await again(r.hosted), await again(r.gate?.hosted)];
    for (const h of [own, gates]) if (h?.lacks) said.push(`${r.device}: ${h.lacks}`);
    runs.push({
      ...r,
      ...(own && { hosted: own }),
      ...(r.gate && { gate: { ...r.gate, ...(gates && { hosted: gates }) } }),
    });
  }
  written({ ...e, runs });
  for (const line of said) console.error(`release evidence: ${line}`);
  return said.length ? 1 : 0;
}

/**
 * What a tag of HEAD lacks, said, and the page of what there is.
 * @param {string} version
 */
function check(version) {
  const e = evidenceOf(version);
  const head = git('rev-parse', 'HEAD');
  const p = problems(e, {
    version,
    now: Date.now(),
    since: sinceTo(head),
    expected: Object.fromEntries(NEEDED.map((kind) => [kind, expectedOf(kind)])),
    same: productOf(head),
  });
  // said on the Mac that keeps the nights: GitHub has none of them
  for (const r of e?.runs ?? [])
    p.push(...redSince(r, nightHere(r, head)).map((line) => `${r.device}: ${line}`));
  if (e) {
    const text = page(e);
    console.log(text);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  }
  for (const line of p) console.error(`release evidence: ${line}`);
  return p.length ? 1 : 0;
}

/** @param {string[]} args */
async function main([command, ...args]) {
  if (['ready', 'add', 'rerun', 'regate'].includes(command ?? '')) {
    const left = changes(command === 'ready' ? 'all' : 'no');
    if (left.length) {
      console.error(
        `commit first: a run of code not committed proves nothing of a commit\n${left.join('\n')}`,
      );
      return 2;
    }
  }
  if (command === 'ready') return 0;
  const [a = '', b = '', c = '', d, f] = args;
  if (command === 'add' && (args.length === 3 || args.length === 4)) return add(a, b, c, d);
  if (command === 'rerun' && args.length >= 3 && args.length <= 5) return rerun(a, b, c, d, f);
  if (command === 'regate') return regate();
  if (command === 'gate' && args.length === 1) {
    const record = await gateHere(a);
    if (record) console.log(`${RUNS}/${record.stamp}.json`);
    return record ? 0 : 1;
  }
  if (command === 'hosted') return args.length ? hosted(a) : rehost();
  if (command === 'soaked' && (args.length === 3 || args.length === 4)) {
    const clean = d !== undefined && /** @type {RunRecord} */ (read(d)).clean === true;
    console.log(
      `the soak, kept for a later sweep of this product: ${keepNight(a, b, c, d ? await ranOn(d, a) : undefined, clean)}`,
    );
    return 0;
  }
  if (command === 'night' && args.length === 2) {
    const night = nightFor(factsOf(a), b, Date.now() + SWEEP_AHEAD);
    if (night) console.log(night.at);
    return night ? 0 : 1;
  }
  if (command === 'facts' && args.length === 1) {
    console.log(JSON.stringify(factsOf(a)));
    return 0;
  }
  const version = args[0] ?? versionHere();
  if (command === 'check') return check(version);
  if (command === 'show') {
    const e = evidenceOf(version);
    process.stdout.write(
      e ? page(e) : `# Release evidence: appdyno ${version}\n\nNone was committed.\n`,
    );
    return 0;
  }
  console.error(
    'usage: release-evidence.mjs ready | gate <commit> | hosted [<commit>] | facts <id> | add <run.json> <id> <commit> [<gate.json>] | rerun <suite> <id> <commit> [<run.json> [<gate.json>]] | soaked <id> <commit> <stamp> [<run.json>] | night <id> <commit> | regate | check [<version>] | show [<version>]',
  );
  return 2;
}

if (realpathSync(process.argv[1] ?? '') === import.meta.filename)
  process.exitCode = await main(process.argv.slice(2));
