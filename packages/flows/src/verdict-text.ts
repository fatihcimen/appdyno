import { faultLines } from './fault-record.js';
import { unsureOf } from './run-merge.js';
import {
  besideCases,
  gateSaid,
  tally,
  type Contents,
  type RunCase,
  type RunRecord,
} from './run-record.js';

/** How many cases a verdict names before it sends its reader to the page. */
const MAX_CASE_LINES = 30;

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A length of time as a line says it: 42s, 6m12s. */
export const took = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`;
};

/**
 * A run's verdict in a word: INCONCLUSIVE for one that failed nothing where the gate could not decide a measured file,
 * as its exit code is then 3.
 */
export const verdictWord = (r: RunRecord) =>
  r.verdict === 'PASS' && r.cases.some((c) => c.measured?.outcome === 'inconclusive')
    ? 'INCONCLUSIVE'
    : r.verdict;

/** The verdict as each report opens with it: a pass that may not be whole says so there, and not below alone. */
export const verdictSaid = (r: RunRecord) =>
  `${verdictWord(r)}${r.verdict === 'PASS' && unsureOf(r) ? ', but may be incomplete' : ''}`;

/**
 * What a run came to, for one who reads no log. `All passed` is said of a run that did all it was there for and had
 * nothing left to decide, and of no other: cases that all passed may be half of it.
 */
export function cameTo(r: RunRecord) {
  const t = tally(r.cases);
  const failed = t.failed + t.teardowns + t.cleanups > 0;
  if (r.verdict === 'FAIL') {
    if (failed) return 'Some failed';
    if (t.notRun > 0 || besideCases(r.why).length > 0) return 'Run incomplete';
    if (r.cases.some((c) => c.measured?.outcome === 'regression')) return 'Measured slower';
    return t.flaky > 0 ? 'Some passed only on a retry' : 'Some failed';
  }
  if (verdictWord(r) === 'INCONCLUSIVE') return 'Measurement inconclusive';
  if (r.cases.length === 0) return 'No file to run';
  if (unsureOf(r)) return 'Passed, but may be incomplete';
  return t.flaky > 0 ? 'Some passed only on a retry' : 'All passed';
}

/** A reason a run's counts give by themselves, or its gate in its own words. */
const COUNTED = /^\d+ (?:failed|not run|measured slower)$/;

/** Why a run is no plain pass, in the first reason that its counts do not give: none where they say all of it. */
export const becauseOf = (r: RunRecord): string | undefined => {
  const by = (outcome: string) => r.cases.find((c) => c.measured?.outcome === outcome);
  const gate = by('regression') ?? by('inconclusive');
  return (
    r.why.find((w) => !COUNTED.test(w)) ??
    (gate?.measured && `${gate.label}: ${gateSaid(gate.measured)}`) ??
    r.notes?.[0]
  );
};

/** What a run says beside its verdict, a line each. */
export const noteLines = (r: RunRecord) => (r.notes ?? []).map((n) => `NOTE ${n}`);

/**
 * What the gate said of each measured file that ran and did not pass, or passed only once measured again, a line each:
 * `REGRESSION`, `INCONCLUSIVE` or `PASS`, its first reason, and what measuring it again did.
 */
export const gateLines = (r: RunRecord) =>
  r.cases.flatMap((c) => {
    const m = c.measured;
    return !m || (m.outcome === 'pass' && !m.remeasured) || c.outcome === 'not_run'
      ? []
      : [`${m.outcome.toUpperCase()} ${c.device} ${c.label}: ${gateSaid(m)}`];
  });

/**
 * Where each file's JSON answers changed shape from the project's network baseline, a line each with its device and
 * file: a warning beside the verdict, which it leaves as it was.
 */
export const driftLines = (r: RunRecord) =>
  r.cases.flatMap((c) => (c.drift ?? []).map((d) => `DRIFT ${c.device} ${c.label}: ${d}`));

/** The run in one line, the verdict first: what a job's log, a pull request and the page all open with. */
export function verdictLine(r: RunRecord) {
  const t = tally(r.cases);
  const devices = new Set(r.cases.map((c) => c.device)).size || r.devices.length;
  return [
    `${verdictSaid(r)}: ${t.passed} passed, ${t.flaky} flaky, ${t.failed} failed`,
    ...(t.notRun > 0 ? [`, ${t.notRun} not run`] : []),
    ` on ${count(devices, 'device')} in ${took(Date.parse(r.ended) - Date.parse(r.began))}`,
    ...(r.shard ? [`, shard ${r.shard.i}/${r.shard.n}`] : []),
  ].join('');
}

/** The cases a reader has to look at, the failed ones first: all but those that passed with nothing left behind. */
export const notable = (r: RunRecord) => {
  const rank = (c: RunCase) => ['failed', 'not_run', 'flaky', 'passed'].indexOf(c.outcome);
  return r.cases
    .filter((c) => c.outcome !== 'passed' || leftWrong(c))
    .sort((a, b) => rank(a) - rank(b));
};

/** What a case left that was not cleaned up, by its teardown or after it: the first that failed, where any did. */
const leftWrong = (c: RunCase) =>
  (['teardown', 'cleanup'] as const).find((part) => c[part] && !c[part].ok);

/** What a case came to, in a word: one that passed and left something wrong, by what left it. */
export const wordOf = (c: RunCase) =>
  c.outcome === 'passed'
    ? `${(leftWrong(c) ?? 'teardown').toUpperCase()} FAILED`
    : ({ failed: 'FAIL', not_run: 'NOT RUN', flaky: 'FLAKY' } as const)[c.outcome];

/** The failure a line shows for a case: its last, or the teardown's where its own steps passed. */
export const failureOf = (c: RunCase) => c.attempts.findLast((a) => a.failure);

/** The picture a line leads to: the one with the step's element outlined, where there is one. */
const pictureOf = (c: RunCase) => {
  const e = failureOf(c)?.evidence;
  return e?.shotMarked ?? e?.shot;
};

/**
 * Why a case is to be looked at: why it did not run, its failure or, where its own steps passed, what it left wrong;
 * and what it left uncleaned, where that is not already said.
 */
export const saidOf = (c: RunCase) => {
  const part = c.outcome === 'passed' ? leftWrong(c) : undefined;
  const own = c.why ?? (part ? c[part]?.failed[0] : failureOf(c)?.failure?.message);
  const left = part !== 'cleanup' && c.cleanup?.ok === false ? c.cleanup.failed[0] : undefined;
  return [own, left].filter(Boolean).join('; ') || 'failed';
};

/** The names a rerun's line leaves out, as what to do about them. */
export const needsLine = (needs: string[] | undefined) =>
  needs?.length ? `set ${needs.join(', ')} in the environment or an env file` : undefined;

/**
 * `verdict.txt`: the verdict's line, why where it failed, then a line for each case that failed, was flaky or did not
 * run, with its picture and the command that runs it alone, or what `rerun` says in its place. `pathOf` turns a path
 * under the run's folder into one the reader can open.
 */
export function verdictText(
  r: RunRecord,
  pathOf: (under: string) => string,
  rerun = (c: RunCase) => {
    const needs = needsLine(c.needs);
    return `${c.rerun}${needs ? ` (${needs})` : ''}`;
  },
) {
  const cases = notable(r);
  const lines = cases.slice(0, MAX_CASE_LINES).map((c) => {
    const shot = pictureOf(c);
    return [
      `${wordOf(c)} ${c.device} ${c.label} ${saidOf(c)}`,
      ...(shot ? [pathOf(shot)] : []),
      `rerun: ${rerun(c)}`,
    ].join(' | ');
  });
  return [
    verdictLine(r),
    ...(r.why.length > 0 ? [`because: ${r.why.join('; ')}`] : []),
    ...noteLines(r),
    ...gateLines(r),
    ...driftLines(r),
    ...faultLines(r.cases),
    ...lines,
    ...(cases.length > lines.length
      ? [`and ${cases.length - lines.length} more: see ${pathOf('index.html')}`]
      : []),
    '',
  ].join('\n');
}

const MB = 1024 * 1024;

/** What a run's folder holds, a line a kind, the least hidden first: read before the folder is sent to anyone. */
export function holdsLines(c: Contents) {
  return [
    ...(c.videos > 0
      ? [
          `${count(c.videos, 'video')}, NOT painted: anything shown on screen is in them, typed passwords included`,
        ]
      : []),
    `${count(c.shots, 'picture')}: painted over where an element is a password field or holds a listed secret (${c.painted} had one); text drawn with no element behind it is not, and neither is a picture a screenshot step saved`,
    `${count(c.trees, 'screen tree')}, ${count(c.logs, 'log tail')} and ${count(c.crashes, 'crash report')}, with listed secrets and what looks like a credential hidden`,
    count(c.hars, 'network capture'),
    ...(c.without?.length ? [`left out of this copy: ${c.without.join(', ')}`] : []),
    `${(c.bytes / MB).toFixed(1)} MB. Listed secrets: ${c.secretsListed}.`,
  ];
}

const cell = (s: string) => s.replace(/[\\|]/g, '\\$&').replace(/\s*\n\s*/g, ' ');

/** The app, the commit and the devices of a run, a line each: what was tested, on what. */
export function factsOf(r: RunRecord) {
  const apps = [
    ...new Set(
      r.cases.flatMap((c) =>
        c.app
          ? [
              `${c.app.id}${c.app.version ? ` ${c.app.version}` : ''}${c.app.build ? ` (${c.app.build})` : ''}`,
            ]
          : [],
      ),
    ),
  ];
  return [
    ...(apps.length > 0 ? [`app: ${apps.join(', ')}`] : []),
    ...(r.repo
      ? [
          `commit: ${r.repo.commit.slice(0, 12)}${r.repo.branch ? ` on ${r.repo.branch}` : ''}${r.repo.dirty ? ', with changes not committed' : ''}`,
        ]
      : []),
    ...r.devices.map(
      (d) =>
        `device: ${d.name} (${d.serial}), ${d.os}${d.virtual ? ', virtual' : ''}${d.memMb ? `, memory ${(d.memMb.peak / 1024).toFixed(1)} GB at the peak` : ''}${
          Object.keys(d.conditions).length > 0
            ? `; ${Object.entries(d.conditions)
                .map(([k, v]) => `${k} ${v}`)
                .join(', ')}`
            : ''
        }`,
    ),
    ...r.devices.flatMap(({ name, session: s }) =>
      s ? [`${name} was ${s.service}'s, session ${s.id}, its video and logs: ${s.page}`] : [],
    ),
    [
      `appdyno ${r.tool.version} on ${r.host.os} ${r.host.arch}`,
      ...Object.entries(r.host.tools ?? {}).map(([name, version]) => `${name} ${version}`),
      `load ${r.host.load1.toFixed(1)}`,
    ].join(', '),
  ];
}

/**
 * A pull request's text for the run, as Markdown: the verdict, the cases to look at with a link to each one's picture,
 * what was tested, the commands that run each again, and what the report holds. No picture is in it, as a pull
 * request's text holds no file: each link is a path inside the run's folder, as a job uploads it.
 */
export function prBody(r: RunRecord) {
  const cases = notable(r);
  const shown = cases.slice(0, MAX_CASE_LINES);
  const needs = needsLine([...new Set(shown.flatMap((c) => c.needs ?? []))]);
  const said = [...noteLines(r), ...gateLines(r), ...driftLines(r)];
  return [
    `## appdyno test: ${verdictSaid(r)}`,
    '',
    verdictLine(r),
    ...(r.why.length > 0 ? ['', `Because: ${r.why.join('; ')}.`] : []),
    ...said.flatMap((l, i) => [...(i === 0 ? [''] : []), `- ${l}`]),
    ...(shown.length > 0
      ? [
          '',
          '| | device | file | what | picture |',
          '| --- | --- | --- | --- | --- |',
          ...shown.map((c) => {
            const shot = pictureOf(c);
            return `| ${wordOf(c)} | ${cell(c.device)} | ${cell(c.label)} | ${cell(saidOf(c))} | ${shot ? `[picture](${shot})` : ''} |`;
          }),
          ...(cases.length > shown.length ? ['', `And ${cases.length - shown.length} more.`] : []),
          '',
          'To run each again:',
          '',
          '```sh',
          ...shown.map((c) => c.rerun),
          '```',
          ...(needs ? ['', `Before that, ${needs}.`] : []),
        ]
      : []),
    '',
    ...factsOf(r).map((f) => `- ${f}`),
    '',
    `The whole report is \`index.html\` in the run's folder, which the links above are paths in. It holds: ${holdsLines(r.contents).join('; ')}`,
    '',
  ].join('\n');
}
