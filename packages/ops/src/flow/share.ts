import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import {
  holdsLines,
  MergeError,
  mergeRecords,
  prBody,
  RunRecord,
  Timings,
  timingsOf,
  type Contents,
  type Evidence,
} from '@appdyno/flows';
import { must, onMac } from '@appdyno/core';
import { ToolError } from '../tool.js';
import { REPRO_FLOW, sharedFlow } from './repro-flow.js';
import { noteRun, ownRun } from './own-runs.js';
import { contentsOf, filesUnder, kindOf, put, writeRun, type RunFiles } from './test-record.js';

/** What a run writes at the top of its folder from its record: a merge or a copy writes its own. */
const WRITTEN = [
  'run.json',
  'verdict.txt',
  'index.html',
  'junit.xml',
  'pr.md',
  'timings.json',
  'a11y.json',
];

/** The record of the run a folder holds. */
export const readRun = (dir: string): RunRecord => readWhose(dir).record;

/**
 * The record of the run a folder holds, whether this Mac made it, and then the folder it was started in, which only this
 * Mac's own note says: of one read, as the file may change between two.
 */
export function readWhose(dir: string): { record: RunRecord; own: boolean; from?: string } {
  const file = join(dir, 'run.json');
  if (!existsSync(file))
    throw new ToolError(`no run.json in ${dir}: it is not a test run's folder`, 'INVALID_ARGUMENT');
  const text = readFileSync(file, 'utf8');
  const read = RunRecord.safeParse(JSON.parse(text));
  if (!read.success)
    throw new ToolError(
      `${file} is not a run's record as this version writes it`,
      'INVALID_ARGUMENT',
    );
  // a run stopped midway leaves the video of its last file, which its record never named: they are counted as they are
  const videos = filesUnder(dir).filter((f) => kindOf(f) === 'videos').length;
  const record = { ...read.data, contents: { ...read.data.contents, videos } };
  const made = ownRun(text);
  return { record, own: made !== undefined, ...(made?.from !== undefined && { from: made.from }) };
}

/**
 * What each file took, from a `timings.json` that `test merge` wrote or from a run's `run.json`. One that cannot be
 * read is refused, never split by path instead: two jobs that split two ways run a file twice, or never.
 */
export function readTimings(file: string): Timings {
  let read: unknown;
  try {
    read = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new ToolError(`--timings ${file}: ${(e as Error).message}`, 'INVALID_ARGUMENT');
  }
  const run = RunRecord.safeParse(read);
  if (run.success) return timingsOf(run.data);
  const timings = Timings.safeParse(read);
  if (timings.success) return timings.data;
  throw new ToolError(
    `--timings ${file} is neither a run's run.json nor the timings.json test merge writes`,
    'INVALID_ARGUMENT',
  );
}

/** A file of its own, not a link to one. */
const fileHere = (file: string) => lstatSync(file, { throwIfNoEntry: false })?.isFile() === true;

/**
 * A run's folder into another, the files written from the record aside, those `skip` names, and every link in it: what
 * a link leads to may be any file of this Mac, and is no part of the run. A reproduction's `repro.flow` goes as its
 * replay hid it, as the person wrote it may hold a secret as it is; one that does not read as a flow stays behind. How
 * many links it left out.
 */
function copyRun(
  from: string,
  to: string,
  r: RunRecord,
  skip: (file: string) => boolean = () => false,
) {
  let links = 0;
  cpSync(from, to, {
    recursive: true,
    filter: (file) => {
      // the folder named is the one a person chose, a link to it or not
      if (file !== from && lstatSync(file).isSymbolicLink()) return (links++, false);
      return !([...WRITTEN, REPRO_FLOW].includes(relative(from, file)) || skip(file));
    },
  });
  const flow = join(from, REPRO_FLOW);
  const shared = fileHere(flow) ? sharedFlow(readFileSync(flow, 'utf8'), r) : undefined;
  if (shared !== undefined) put(join(to, REPRO_FLOW), shared);
  return links;
}

/** What a copy says of the links it left out, if any. */
export const linksLine = (links: number) =>
  links > 0
    ? `left out ${String(links)} link${links === 1 ? '' : 's'}: what a link leads to may be any file of this Mac, and is no part of the run`
    : undefined;

/**
 * Several runs' folders as one, in `out`: lanes of one run or shards of one suite. Their files are copied, and one
 * record, verdict, page, JUnit and pull request text are written over them all. What cannot be one run is refused
 * before anything is written: see `mergeRecords`. It is a run of this Mac's where each of them is: a report of a CI job's,
 * merged here, still says what another machine wrote.
 */
export function mergeRuns(
  dirs: string[],
  out: string,
  o: RunFiles & { allowMixed?: boolean } = {},
) {
  const read = dirs.map(readWhose);
  const records = read.map((x) => x.record);
  let merged: RunRecord;
  try {
    merged = mergeRecords(records, o);
  } catch (e) {
    if (e instanceof MergeError) throw new ToolError(e.message, 'INVALID_ARGUMENT');
    throw e;
  }
  let links = 0;
  for (const [i, dir] of dirs.entries())
    if (resolve(dir) !== resolve(out)) links += copyRun(dir, out, must(records[i], 'its record'));
  const record = {
    ...merged,
    command: ['appdyno', 'test', 'merge', ...dirs, '--out', out],
    contents: contentsOf(out, merged.cases, merged.contents.secretsListed),
  };
  // for the next run's --timings, which a job finds beside the merged report
  put(join(out, 'timings.json'), `${JSON.stringify(timingsOf(record), null, 1)}\n`);
  const { text, ...files } = writeRun(out, record, o);
  // its lines keep the paths of the runs it is made of, which begin in one folder or in none that can be said
  const [from, ...others] = new Set(read.map((x) => x.from));
  if (read.every((x) => x.own)) noteRun(out, text, { from: others.length > 0 ? undefined : from });
  return { record, links, ...files };
}

/** The kinds a copy can be made without, by the kinds of file each takes away and the evidence that named them. */
const LEAVES: Record<string, { files: (keyof Contents)[]; evidence: (keyof Evidence)[] }> = {
  video: { files: ['videos'], evidence: ['video'] },
  logs: { files: ['logs', 'crashes'], evidence: ['log', 'crash'] },
  trees: { files: ['trees'], evidence: ['tree'] },
};

/** What a folder holds, as sentences, the least hidden first: what to read before it is sent to anyone. */
export const shareLines = (r: RunRecord) => [
  'This folder holds:',
  ...holdsLines(r.contents).map((line) => `  ${line}`),
];

const kindsOf = (words: string | undefined) => {
  const kinds = (words ?? '').split(',').filter(Boolean);
  const unknown = kinds.find((k) => !Object.hasOwn(LEAVES, k));
  if (unknown)
    throw new ToolError(
      `${unknown} is no kind to leave out or keep: ${Object.keys(LEAVES).join(', ')}`,
      'INVALID_ARGUMENT',
    );
  return kinds;
};

/** A reproduction's own page, which a copy keeps whole: it holds the log, the crashes and the screens as text. */
export const reproPage = (dir: string) =>
  fileHere(join(dir, REPRO_FLOW)) && fileHere(join(dir, 'index.html'));

/**
 * A run's folder packed into one zip file, the kinds `without` names left out of it and of its record and page. A
 * folder that holds a video is not packed until `with` or `without` says video: a video is not painted over, so a
 * person has to choose.
 */
export function zipRun(dir: string, file: string, o: { with?: string; without?: string } = {}) {
  const r = readRun(dir);
  const [keep, without] = [kindsOf(o.with), kindsOf(o.without)];
  if (r.contents.videos > 0 && !keep.includes('video') && !without.includes('video'))
    throw new ToolError(
      [
        ...shareLines(r),
        'a video is not painted over: say --without video to leave the videos out, or --with video to send them',
      ].join('\n'),
      'INVALID_ARGUMENT',
    );
  const page = reproPage(dir);
  const inPage = without.filter((k) => k !== 'video');
  if (page && inPage.length > 0)
    throw new ToolError(
      `a reproduction's page holds its log, crashes and screens as text, and goes whole: --without ${inPage.join(',')} would send them in it`,
      'INVALID_ARGUMENT',
      `share it whole, or its replay's folder: appdyno test share ${join(dir, 'replay')} --zip --without ${inPage.join(',')}`,
    );
  const left = without.flatMap((k) => LEAVES[k]?.files ?? []);
  const gone = new Set(without.flatMap((k) => LEAVES[k]?.evidence ?? []));
  const copy = mkdtempSync(join(tmpdir(), 'appdyno-share-'));
  try {
    const links = copyRun(dir, copy, r, (f) => left.some((kind) => kindOf(f) === kind));
    const cases = r.cases.map((c) => ({
      ...c,
      attempts: c.attempts.map((a) => ({
        ...a,
        evidence: Object.fromEntries(
          Object.entries(a.evidence).filter(([k]) => !gone.has(k as keyof Evidence)),
        ),
      })),
    }));
    const contents = {
      ...contentsOf(copy, cases, r.contents.secretsListed),
      ...(without.length > 0 && { without }),
    };
    // by the folder itself: the copy is opened wherever it is unpacked
    writeRun(copy, { ...r, cases, contents }, { named: (under) => under });
    // what the person reviewed before it went to anyone, its head and all, over the run's page
    if (page) cpSync(join(dir, 'index.html'), join(copy, 'index.html'));
    const to = resolve(file);
    rmSync(to, { force: true });
    // the Mac's own; elsewhere the one on the PATH
    try {
      execFileSync(onMac() ? '/usr/bin/zip' : 'zip', ['-r', '-q', to, '.'], { cwd: copy });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      throw new ToolError('this host has no zip to pack the copy', 'UNSUPPORTED', 'install zip');
    }
    return { file: to, contents, links };
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

/** The pull request's text again, from the record a folder holds: `pr.md` in it unless `out` names another file. */
export function commentRun(dir: string, out = join(dir, 'pr.md')) {
  put(out, prBody(readRun(dir)));
  return resolve(out);
}
