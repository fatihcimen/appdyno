import {
  besideCases,
  FLAKY_FAILS,
  stoppedBefore,
  verdictOf,
  type Contents,
  type RunCase,
  type RunRecord,
} from './run-record.js';

/** A shard that never ran, as a verdict says it. */
const UNRUN_SHARD = /^shard (\d+)\/(\d+) did not run$/;

/** The shards a run answers for: its own, or a merged run's split but those it says did not run. */
function shardsOf(r: RunRecord): { i: number; n: number }[] {
  if (r.shard) return [r.shard];
  const unrun = r.why.flatMap((w) => {
    const m = UNRUN_SHARD.exec(w);
    return m ? [{ i: Number(m[1]), n: Number(m[2]) }] : [];
  });
  const n = unrun[0]?.n;
  return n === undefined
    ? []
    : Array.from({ length: n }, (_, k) => ({ i: k + 1, n })).filter(
        (s) => !unrun.some((u) => u.i === s.i),
      );
}

export class MergeError extends Error {}

/** A reason a merge says again of all its parts: what one of them said of it would be old. */
const SAID_AGAIN =
  /^(?:shard \d+\/\d+ did not run$|(?:shard \d+\/\d+ )?stopped before |no shard ran )/;

/** What a run says of the files it did not run: a shard names itself, as a merge has several. */
const stoppedIn = (p: RunRecord, left: string[]) =>
  left.length === 0
    ? []
    : [`${p.shard ? `shard ${p.shard.i}/${p.shard.n} ` : ''}${stoppedBefore(left)}`];

const NONE_FELL = 'no file fell to shard';
/** What a shard no file fell to says of itself, which a merge has no need to. */
export const noFileFell = ({ i, n }: { i: number; n: number }, all: number) =>
  `${NONE_FELL} ${i}/${n}: the others have all ${all}`;

/** What is said of a shard whose record cannot tell whether its run ended. */
const UNSURE = 'may have files that did not run';

/** Whether a run may be less than it was to be, as a shard an earlier version recorded does not say. */
export const unsureOf = (r: RunRecord) => (r.notes ?? []).some((n) => n.includes(UNSURE));

const BUILDS = ' is not one build on ';
/** An app that is not one build in all the cases, a line each: on two platforms it is two by nature. */
function buildsOf(cases: RunCase[], devices: RunRecord['devices']) {
  const platformOf = new Map(devices.map((d) => [d.serial, d.platform]));
  const builds = new Map<string, Set<string>>();
  for (const { app, device } of cases) {
    if (!app?.version && !app?.build) continue;
    const name = `${app.id}${BUILDS}${platformOf.get(device) ?? device}`;
    const build = [app.version, app.build && `(${app.build})`].filter(Boolean).join(' ');
    builds.set(name, (builds.get(name) ?? new Set()).add(build));
  }
  return [...builds].flatMap(([name, all]) =>
    all.size > 1 ? [`${name}: ${[...all].sort().join(' and ')}`] : [],
  );
}

/**
 * The files the shards were split from, where they were split from one selection; what tells two apart, where not. A
 * shard of an earlier version does not say, and the others speak for it.
 */
function splitOf(parts: RunRecord[]): { split?: string[]; apart?: string } {
  const [one, ...rest] = parts.flatMap((p) => (p.split ? [p.split] : []));
  if (!one) return {};
  const odd = rest.flatMap((s) => [
    ...s.filter((l) => !one.includes(l)),
    ...one.filter((l) => !s.includes(l)),
  ]);
  const [first] = odd;
  if (first === undefined) return { split: one };
  const more = new Set(odd).size - 1;
  return {
    apart: `${first}${more > 0 ? ` and ${more} more are` : ' is'} not in each`,
  };
}
const SELECTIONS = 'the shards are of different selections of files';

/**
 * Several runs' records as one: lanes of one run or shards of one suite, whichever they are. Two that hold the same file
 * on the same device are refused, and so are two of different commits, and shards of different selections, unless
 * `allowMixed`. A shard of the `n` that is not among them fails the whole, as what never ran is no pass; and so does a
 * file that one of them had left, or that none of them took.
 */
export function mergeRecords(parts: RunRecord[], { allowMixed = false } = {}): RunRecord {
  const [first] = parts;
  if (!first) throw new MergeError('nothing to merge: name the folders of the runs');
  const seen = new Set<string>();
  for (const c of parts.flatMap((p) => p.cases)) {
    const key = `${c.device}/${c.label}`;
    if (seen.has(key)) throw new MergeError(`two of the runs hold ${c.label} on ${c.device}`);
    seen.add(key);
  }
  const commits = [...new Set(parts.map((p) => p.repo?.commit ?? 'no commit'))];
  if (commits.length > 1 && !allowMixed)
    throw new MergeError(
      `the runs are of different commits (${commits.map((c) => c.slice(0, 12)).join(', ')}): --allow-mixed merges them all the same`,
    );
  // a merged run keeps no shard of its own: what it says did not run tells which of its split it holds
  const shards = parts.flatMap(shardsOf);
  const sizes = [...new Set(shards.map((s) => s.n))];
  if (sizes.length > 1)
    throw new MergeError(`the runs are shards of different splits: of ${sizes.join(' and of ')}`);
  const n = sizes[0] ?? 0;
  const twice = shards.find((s, k) => shards.findIndex((x) => x.i === s.i) !== k);
  if (twice) throw new MergeError(`two of the runs are shard ${twice.i}/${n}`);
  const missing = Array.from({ length: n }, (_, k) => k + 1).filter(
    (i) => !shards.some((s) => s.i === i),
  );
  const { split, apart } = splitOf(parts);
  if (apart && !allowMixed)
    throw new MergeError(`${SELECTIONS} (${apart}): --allow-mixed merges them all the same`);
  const cases = parts.flatMap((p) => p.cases);
  const ran = new Set(cases.map((c) => `${c.label} on ${c.device}`));
  const leftIn = (p: RunRecord) => (p.left ?? []).filter((l) => !ran.has(l));
  const left = [...new Set(parts.flatMap(leftIn))];
  // a shard still to come has its files with it: what none took is known once all are here
  const labels = new Set([
    ...cases.map((c) => c.label),
    ...left.map((l) => l.slice(0, l.lastIndexOf(' on '))),
  ]);
  const untaken = missing.length > 0 ? [] : (split ?? []).filter((l) => !labels.has(l));
  const devices = parts
    .flatMap((p) => p.devices)
    .filter((d, k, all) => all.findIndex((x) => JSON.stringify(x) === JSON.stringify(d)) === k);
  const sum = (of: (c: Contents) => number) => parts.reduce((t, p) => t + of(p.contents), 0);
  const old = parts.flatMap((p) => (p.shard && !p.left ? [`${p.shard.i}/${p.shard.n}`] : []));
  const notes = [
    ...new Set([
      ...parts.flatMap((p) =>
        (p.notes ?? []).filter((n) => !n.startsWith(NONE_FELL) && !n.includes(BUILDS)),
      ),
      ...(old.length > 0
        ? [
            `shard ${old.join(' and ')} ${UNSURE}: recorded by an earlier version, which does not say`,
          ]
        : []),
      ...(apart ? [`${SELECTIONS}: ${apart}`] : []),
      ...buildsOf(cases, devices),
    ]),
  ];
  const { shard: _one, left: _left, split: _split, undecided: _u, notes: _notes, ...whole } = first;
  return {
    ...whole,
    began: parts.map((p) => p.began).sort()[0] ?? first.began,
    ended:
      parts
        .map((p) => p.ended)
        .sort()
        .at(-1) ?? first.ended,
    ...verdictOf(cases, {
      failOnFlaky: parts.some((p) => p.why.some((w) => w.startsWith(FLAKY_FAILS))),
      also: [
        ...new Set([
          ...parts.flatMap((p) => besideCases(p.why).filter((w) => !SAID_AGAIN.test(w))),
          ...missing.map((i) => `shard ${i}/${n} did not run`),
          ...parts.flatMap((p) => stoppedIn(p, leftIn(p))),
          ...untaken.map((l) => `no shard ran ${l}`),
        ]),
      ],
    }),
    devices,
    cases,
    ...((left.length > 0 || parts.every((p) => p.left)) && { left }),
    ...(split && { split }),
    ...(notes.length > 0 && { notes }),
    contents: {
      shots: sum((c) => c.shots),
      painted: sum((c) => c.painted),
      videos: sum((c) => c.videos),
      trees: sum((c) => c.trees),
      logs: sum((c) => c.logs),
      crashes: sum((c) => c.crashes),
      hars: sum((c) => c.hars),
      bytes: sum((c) => c.bytes),
      secretsListed: Math.max(...parts.map((p) => p.contents.secretsListed)),
    },
  };
}
