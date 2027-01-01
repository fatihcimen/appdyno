import { readdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { cameTo, verdictWord } from '@appdyno/flows';
import { isShared, keptRuns, type Bug, type KeptRun } from '@appdyno/ops';
import { runFiles, runKeys, type RunKey, type Unit } from '@appdyno/perf';
import {
  baselineFor,
  comparedOf,
  judgedBy,
  percentOf,
  type CompareAsk,
  type Compared,
  type Places,
} from './compared.js';
import { judgedRuns, mainOf, type Main } from './history.js';

/** The device a result is of, by the name kept of it, and by its serial for a window that knows it by another. */
type On = { serial?: string; device?: string; devices?: number };

/** One of the newest results: a run of flows, a bug a person caught, or a measure. The window has the words. */
export type Result = On & { at: number } & (
    | {
        kind: 'run';
        file: string;
        verdict: string;
        said: string;
        /** Its one flow by name; none where it had several. */
        name?: string;
        passed: number;
        all: number;
      }
    | ({ kind: 'bug'; file: string; app?: string } & Bug)
    | {
        kind: 'measure';
        app: string;
        measure: Main['measure'];
        name?: string;
        verdict: 'slower' | 'faster' | 'same' | 'other' | 'first' | 'undecided';
        percent?: number;
        value: number;
        unit: Unit;
        /** The two builds it is the answer of, where one before it was kept to compare with. */
        builds?: Compared['builds'];
      }
  );

export type Results = {
  rows: Result[];
  /** How many flows a run of the folder takes; no count where it cannot be read, or is too large to be one of flows. */
  flows?: { folder: string; count?: number };
  compared?: Compared;
};

/** The list is of what a person did last, not of all they did: the dashboard has the rest. */
const SHOWN = 5;
/** A folder with more in it than this is a disk or a home, not one of flows. */
const LOOKED = 5_000;

/** The one device of a run, or how many it was on. */
function devicesOf({ cases, devices }: NonNullable<KeptRun['record']>): On {
  const [serial, ...more] = new Set(cases.map((c) => c.device));
  if (more.length > 0) return { devices: more.length + 1 };
  const name = devices.find((d) => d.serial === serial)?.name;
  return { ...(serial && { serial }), ...(name && { device: name }) };
}

function runRow({ dir, at, record, bug }: KeptRun): Result[] {
  const file = join(dir, 'index.html');
  const on = record ? devicesOf(record) : {};
  const app = record?.cases[0]?.app?.id;
  if (bug) return [{ kind: 'bug', at, file, ...bug, ...(app && { app }), ...on }];
  if (!record) return [];
  const { cases } = record;
  const [first] = cases;
  return [
    {
      kind: 'run',
      at,
      file,
      verdict: verdictWord(record),
      said: cameTo(record),
      ...(first && cases.length === 1 && { name: first.label.replace(/\.flow$/, '') }),
      // a file that passed on a retry passed, as Run Flows counts it
      passed: cases.filter((c) => c.outcome === 'passed' || c.outcome === 'flaky').length,
      all: cases.length,
      ...on,
    },
  ];
}

const VERDICTS = {
  regression: 'slower',
  improvement: 'faster',
  ok: 'same',
  new: 'first',
  noisy: 'undecided',
  'few-samples': 'undecided',
  refused: 'undecided',
} as const;

/**
 * The newest run of a key: against the build kept to compare with, as the page that compares two builds says it, or by
 * the runs before it; nothing where it holds no number this window has words for.
 */
async function measureRow(o: Places, dir: string, key: RunKey): Promise<Result[]> {
  const main = mainOf(key.scenario);
  const newest = (await judgedRuns(dir, key, main)).at(-1);
  if (!newest) return [];
  const { main: record } = newest;
  const baseline = await baselineFor(o, record.device.serial, key);
  const { builds, judged } = (baseline && (await judgedBy(dir, key, baseline))) ?? {};
  const alone = () => {
    const compared = newest.judge();
    const verdict = VERDICTS[compared.verdict];
    const told = verdict === 'slower' || verdict === 'faster';
    return { verdict, ...(told && percentOf(compared)), value: record.value, unit: record.unit };
  };
  const against = judged && {
    verdict: judged.verdict,
    ...('percent' in judged && { percent: judged.percent }),
    value: judged.now ?? record.value,
    unit: judged.unit ?? record.unit,
    builds,
  };
  return [
    {
      kind: 'measure',
      at: Date.parse(record.at),
      app: key.app,
      measure: main.measure,
      ...(main.measure === 'flow' && { name: key.scenario }),
      ...(against ?? alone()),
      serial: record.device.serial,
      device: record.device.model,
    },
  ];
}

/** When a run was kept, by its file's name, which is its time with the colons and the dot as dashes. */
const keptAt = (file: string) =>
  Date.parse(
    file
      .replace(/^(\d{4}-\d\d-\d\dT\d\d)-(\d\d)-(\d\d)(?:-(\d+))?Z-.*$/, '$1:$2:$3.$4Z')
      .replace('.Z', 'Z'),
  );

/** A result still to be read: when it was, by what costs no reading. */
type Waiting = { at: number; read: () => Promise<Result[]> };

/** The measures by when each key's newest was: a name is read of each, and no file. */
async function measuresWaiting(o: Places, dir: string): Promise<Waiting[]> {
  const keys = await runKeys(dir);
  const newest = await Promise.all(keys.map(async (k) => (await runFiles(dir, k)).at(-1)));
  return keys.flatMap((key, i) => {
    const at = keptAt(newest[i] ?? '');
    return Number.isNaN(at) ? [] : [{ at, read: () => measureRow(o, dir, key) }];
  });
}

/** The newest `SHOWN`: what is older than those is neither read nor judged. */
async function newestRows(o: Places): Promise<Result[]> {
  const runs: Waiting[] = [];
  for (const kept of keptRuns()) {
    for (const row of runRow(kept)) runs.push({ at: row.at, read: () => Promise.resolve([row]) });
    if (runs.length === SHOWN) break;
  }
  const measures = o.measurements ? await measuresWaiting(o, o.measurements) : [];
  const waiting = [...runs, ...measures].sort((a, b) => b.at - a.at);
  const rows: Result[] = [];
  for (const { read } of waiting) {
    if (rows.length === SHOWN) break;
    // a file another version wrote, or broke, is no reason to show nothing
    rows.push(...(await read().catch(() => [])));
  }
  return rows.sort((a, b) => b.at - a.at);
}

/** How many flows a run of the folder takes, as `flowFiles` lists them, read a folder at a time. */
async function flowsIn(folder: string): Promise<number | undefined> {
  const folders = [folder];
  let count = 0;
  let looked = 0;
  for (let dir = folders.pop(); dir !== undefined; dir = folders.pop()) {
    const here = await readdir(dir, { withFileTypes: true }).catch(() => undefined);
    if (!here && dir === folder) return undefined;
    looked += here?.length ?? 0;
    if (looked > LOOKED) return undefined;
    for (const f of here ?? []) {
      if (f.isDirectory()) folders.push(join(dir, f.name));
      else if (extname(f.name) === '.flow' && !isShared(f.name)) count++;
    }
  }
  return count;
}

/**
 * What the Tests page shows of what was done before, from files alone: no device is asked. The newest results of any
 * kind, how many flows `folder` has, and how far a comparison of two builds is.
 */
export async function resultsOf(
  o: Places,
  { folder, ...ask }: CompareAsk & { folder?: string } = {},
): Promise<Results> {
  const [rows, count, compared] = await Promise.all([
    newestRows(o),
    folder ? flowsIn(folder) : undefined,
    comparedOf(o, ask).catch(() => undefined),
  ]);
  return {
    rows,
    ...(folder && { flows: { folder, ...(count !== undefined && { count }) } }),
    ...(compared && { compared }),
  };
}
