import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { esc } from '@appdyno/core';
import { refusedRun, type Evidence, type RunRecord } from '@appdyno/flows';
import { noteRun, type Bug } from './flow/own-runs.js';
import { REPRO_FLOW, sharedFlow } from './flow/repro-flow.js';
import { readWhose } from './flow/share.js';
import { contentsOf, saveRecord } from './flow/test-record.js';

export { REPRO_FLOW };
/** Where its replay keeps its run, under the folder. */
export const REPLAY = 'replay';

const pre = (s: string) => `<pre>${esc(s)}</pre>`;

/** A page the flight recorder kept, by its name. */
const isFlight = (name: string) => name.includes('-flight-') && name.endsWith('.html');

/** A replay's run as the folder's own: one case, its files' paths from the folder, the folder's files counted. */
function reproRecord(dir: string, secretsListed: number) {
  if (!existsSync(join(dir, REPLAY, 'run.json'))) return undefined;
  let read: ReturnType<typeof readWhose>;
  try {
    read = readWhose(join(dir, REPLAY));
  } catch {
    // a replay still writing its record, or one stopped midway: the first time is bundled all the same
    return undefined;
  }
  const { record: r, own, from } = read;
  // one the person said no to replayed nothing
  if (refusedRun(r)) return undefined;
  const under = (e: Evidence): Evidence =>
    Object.fromEntries(Object.entries(e).map(([k, v]) => [k, `${REPLAY}/${v}`]));
  const cases = r.cases.map((c) => ({
    ...c,
    attempts: c.attempts.map((a) => ({ ...a, evidence: under(a.evidence) })),
  }));
  return { record: { ...r, cases, contents: contentsOf(dir, cases, secretsListed) }, own, from };
}

/**
 * What the replay showed, in a line, and whether it was the bug `again`, where that can be said: a crash the device
 * reported since it began is, as an app that dies after the step that killed it leaves the run passed; a page the flight
 * recorder kept meanwhile is said, not judged.
 */
function replayed(
  r: RunRecord | undefined,
  crash: string | undefined,
  flights: number[],
): { line: string; again?: boolean } {
  if (!r) return { line: 'Not replayed yet: the folder holds the first time only.' };
  const failure = r.cases.flatMap((c) => c.attempts.at(-1)?.failure ?? [])[0];
  const step = failure?.n === undefined ? '' : ` at step ${failure.n}`;
  if (failure)
    return { line: `Reproduced on replay: it failed${step}: ${failure.message}`, again: true };
  if (crash) return { line: `Reproduced on replay: the app crashed again: ${crash}`, again: true };
  if (flights.some((at) => at >= Date.parse(r.began)))
    return {
      line: 'The replay passed, and the flight recorder kept a page while it ran: see what it shows.',
    };
  return { line: 'Did not reproduce on replay: it happened 1 time of 2.', again: false };
}

/**
 * A reproduction's folder, for its page: since when it was begun, its record where it was replayed, and the head of
 * its page: what happened in one line, what the replay showed, the device and the build, how to run it again, the
 * steps and the pages the flight recorder kept. Nothing where the folder holds no `repro.flow`.
 */
export function reproOf(dir: string, clean: (s: string) => string, secretsListed: number) {
  const flow = join(dir, REPRO_FLOW);
  if (!existsSync(flow)) return undefined;
  const files = readdirSync(dir);
  const flights = files.filter(isFlight).sort();
  const at = (name: string) => statSync(join(dir, name)).mtimeMs;
  const { record, own, from } = reproRecord(dir, secretsListed) ?? {};
  const c = record?.cases[0];
  const device = record?.devices.find((d) => d.serial === c?.device);
  const build = c?.app && [c.app.id, c.app.version, c.app.build && `(${c.app.build})`];
  const facts = [
    device && `${device.name}, ${device.os}`,
    build?.filter(Boolean).join(' '),
    record?.repo &&
      `commit ${record.repo.commit.slice(0, 12)}${record.repo.dirty ? ', changed' : ''}`,
  ].filter(Boolean);
  /** The first line, by the first crash since the folder began; `again`, a crash since the replay began. */
  const headOf = (crash: string | undefined, line: string) => [
    `<p class="who">${esc(
      crash
        ? `The app crashed: ${clean(crash)}`
        : flights.length > 0
          ? `The flight recorder kept ${flights.length} page${flights.length > 1 ? 's' : ''} of the moment.`
          : 'Saved by hand: no crash, and no page of the moment.',
    )}</p>`,
    `<p class="facts">${esc(line)}</p>`,
    ...(facts.length > 0 ? [`<p class="facts">${esc(facts.join(' · '))}</p>`] : []),
    '<h2>Run it again</h2>',
    pre(c?.rerun ?? `appdyno test ${REPRO_FLOW} --retries 0`),
    '<h2>The steps</h2>',
    pre(
      clean(
        sharedFlow(readFileSync(flow, 'utf8'), record) ?? `${REPRO_FLOW} does not read as a flow`,
      ),
    ),
    `<h2>The moment (${flights.length})</h2>`,
    flights.length > 0
      ? `<ul>${flights.map((f) => `<li><a href="${esc(f)}">${esc(f)}</a></li>`).join('')}</ul>`
      : '<p class="note">no page: the flight recorder keeps one on a crash, a stall, or when asked</p>',
    ...(record
      ? [
          '<h2>The replay</h2>',
          `<p><a href="${REPLAY}/index.html">${esc(`${record.verdict}: its own page`)}</a></p>`,
        ]
      : []),
  ];
  // the folder is made by the first step that writes in it; a file system that keeps no birth time has its oldest file
  const born = statSync(dir).birthtimeMs;
  return {
    since: born > 0 ? born : Math.min(...files.map(at)),
    /** When the replay began, where it passed: a crash since then is the bug again. */
    replayed: record?.verdict === 'PASS' ? Date.parse(record.began) : undefined,
    /** The page's head by the first crash since the folder began and one `since` the replay did, and what keeps it. */
    told: (crash: string | undefined, since: string | undefined) => {
      const { line, again } = replayed(record, since && clean(since), flights.map(at));
      const happened = crash ? 'crash' : flights.length > 0 ? 'moment' : 'steps';
      const bug: Bug = { happened, ...(again !== undefined && { again }) };
      return {
        head: headOf(crash, line),
        /**
         * Its record beside the `page`, which `test share` and `test comment` read as a run's, this Mac's where the replay
         * is; with none, the page is what this Mac notes it by.
         */
        save: (page: string) => {
          if (!record) noteRun(dir, page, { from: undefined, bug });
          else if (own) noteRun(dir, saveRecord(dir, record), { from, bug });
          else saveRecord(dir, record);
        },
      };
    },
  };
}
