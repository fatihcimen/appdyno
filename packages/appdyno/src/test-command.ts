import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  commentRun,
  DEFAULT_POLICY,
  endVideos,
  envValues,
  FAULT_BUDGET,
  flowFiles,
  flowsFor,
  flowsTagged,
  githubAnnotations,
  isVideoMode,
  JOURNEY_ITERATIONS,
  linksLine,
  mergeRuns,
  ownReach,
  paramsOf,
  readRun,
  readTimings,
  repoPaths,
  shardOf,
  shareLines,
  ToolError,
  testExit,
  zipRun,
  type ServerContext,
} from '@appdyno/ops';
import { isInconclusiveAs, isSampleCount, REMEASURE } from '@appdyno/perf';
import { parseArgs } from './args.js';
import { putBack } from './lifetime.js';
import { COMMANDS, usage } from './usage.js';

/** What the command line's context takes of `test`'s flags. */
type Opens = (values: {
  share?: boolean;
  wait?: string;
  measurements?: string;
  'update-baselines'?: boolean;
  'min-samples'?: string;
  'no-passcode'?: boolean;
  'allow-cloud'?: boolean;
}) => ServerContext;

/** The words as they were typed, a param's value left out: what a run's record says ran. */
const asRun = (words: string[]) => {
  const name = (pair: string) => pair.split('=')[0] ?? '';
  return [
    'appdyno',
    'test',
    ...words.map((w, i) =>
      words[i - 1] === '--param'
        ? name(w)
        : w.startsWith('--param=')
          ? `--param=${name(w.slice('--param='.length))}`
          : w,
    ),
  ];
};

const one = (words: string[]) => (words.length === 1 ? words[0] : undefined);

/** Words parsed by a command's flags, or undefined where they are wrong: a usage error, said with what was wrong. */
function wordsOf<T>(
  name: Parameters<typeof usage>[0],
  parse: () => T,
  err: (line: string) => void,
) {
  try {
    return parse();
  } catch (e) {
    if (!String((e as { code?: unknown }).code).startsWith('ERR_PARSE_ARGS')) throw e;
    err(`${(e as Error).message}\n${usage(name)}`);
    return undefined;
  }
}

/** `test merge|share|comment`: what is made of runs that are already there, with no device. */
const OF_RUNS: Record<string, (rest: string[], err: (line: string) => void) => number> = {
  merge: (rest, err) => {
    const words = wordsOf(
      'test merge',
      () =>
        parseArgs({ args: rest, allowPositionals: true, options: COMMANDS['test merge'].flags }),
      err,
    );
    if (!words) return 2;
    const { values, positionals } = words;
    if (
      positionals.length === 0 ||
      !values.out ||
      (values.inconclusive !== undefined && !isInconclusiveAs(values.inconclusive))
    ) {
      err(usage('test merge'));
      return 2;
    }
    const { record, page, links } = mergeRuns(positionals, values.out, {
      ...(values['allow-mixed'] && { allowMixed: true }),
      ...(values.junit && { junit: values.junit }),
      ...(values.sarif && { sarif: values.sarif }),
      ...(values['pr-body'] && { prBody: values['pr-body'] }),
    });
    console.log(readFileSync(join(values.out, 'verdict.txt'), 'utf8').trimEnd());
    const left = linksLine(links);
    if (left) console.log(left);
    console.log(`report: ${String(page)}`);
    return testExit(record, values.inconclusive);
  },
  share: (rest, err) => {
    const words = wordsOf(
      'test share',
      () =>
        parseArgs({ args: rest, allowPositionals: true, options: COMMANDS['test share'].flags }),
      err,
    );
    if (!words) return 2;
    const { values, positionals } = words;
    const dir = one(positionals);
    if (!dir) {
      err(usage('test share'));
      return 2;
    }
    if (!values.zip) {
      console.log(shareLines(readRun(dir)).join('\n'));
      return 0;
    }
    const packed = zipRun(dir, values.zip, {
      ...(values.with && { with: values.with }),
      ...(values.without && { without: values.without }),
    });
    console.log(shareLines({ ...readRun(dir), contents: packed.contents }).join('\n'));
    const left = linksLine(packed.links);
    if (left) console.log(left);
    console.log(`packed in ${packed.file}`);
    return 0;
  },
  comment: (rest, err) => {
    const words = wordsOf(
      'test comment',
      () =>
        parseArgs({ args: rest, allowPositionals: true, options: COMMANDS['test comment'].flags }),
      err,
    );
    if (!words) return 2;
    const { values, positionals } = words;
    const dir = one(positionals);
    if (!dir) {
      err(usage('test comment'));
      return 2;
    }
    console.log(commentRun(dir, values.out));
    return 0;
  },
};

/**
 * Whether a run prints GitHub's workflow commands: in a GitHub Actions job, where a line `::error` of the log is an
 * annotation on the pull request, unless the flag or `APPDYNO_NO_ANNOTATIONS=1` says not to.
 */
export const annotates = (env: NodeJS.ProcessEnv, off?: boolean) =>
  env.GITHUB_ACTIONS === 'true' && !off && env.APPDYNO_NO_ANNOTATIONS !== '1';

/** What a command was given wrong is a usage error, exit 2, as a wrong flag is. */
function usageError(e: unknown, err: (line: string) => void) {
  if (!(e instanceof ToolError) || e.code !== 'INVALID_ARGUMENT') throw e;
  err(e.message);
  return 2;
}

/** One of them, by its word. */
function ofRuns(run: (typeof OF_RUNS)[string], rest: string[], err: (line: string) => void) {
  try {
    return run(rest, err);
  } catch (e) {
    return usageError(e, err);
  }
}

/** The run's own flags, and those it gives each lane: a lane is given the rest of the run's words as they were typed. */
const RUN_OWN = new Set([
  'parallel',
  'device',
  'each-device',
  'artifacts',
  'junit',
  'sarif',
  'pr-body',
  'no-report',
  'no-annotations',
  'measure',
  'iterations',
  'measurements',
  'measure-tag',
  'remeasure',
  'inconclusive',
  'min-samples',
  'lane',
  'force',
]);

/** The words of a parallel run that each of its lanes takes: its files, its selection, its split and its values. */
const laneWords = (rest: string[]) =>
  parseArgs({
    args: rest,
    allowPositionals: true,
    options: COMMANDS.test.flags,
    tokens: true,
  }).tokens.flatMap((t) =>
    t.kind === 'positional'
      ? [t.value]
      : t.kind === 'option-terminator'
        ? ['--']
        : RUN_OWN.has(t.name)
          ? []
          : [t.rawName, ...(t.value === undefined ? [] : [t.value])],
  );

/**
 * `test`: flow files on one or more devices, with the run's record, verdict, page, JUnit and pull request text in its
 * artifacts folder; exit 1 when the verdict is FAIL. `self` starts this command line again, as a lane of a parallel run.
 */
export async function testCommand(
  rest: string[],
  open: Opens,
  err: (line: string) => void,
  self: string[],
) {
  const ofRun = Object.hasOwn(OF_RUNS, rest[0] ?? '') ? OF_RUNS[rest[0] ?? ''] : undefined;
  if (ofRun) return ofRuns(ofRun, rest.slice(1), err);
  const words = wordsOf(
    'test',
    () => parseArgs({ args: rest, allowPositionals: true, options: COMMANDS.test.flags }),
    err,
  );
  if (!words) return 2;
  const { values, positionals } = words;
  const iterations = Number(values.iterations ?? JOURNEY_ITERATIONS);
  const retries = Number(values.retries ?? 0);
  const remeasure = Number(values.remeasure ?? REMEASURE.times);
  const faults = values.faults ? Number(values['fault-budget'] ?? FAULT_BUDGET) : undefined;
  const shard = values.shard === undefined ? undefined : shardOf(values.shard);
  const lane = values.lane === undefined ? undefined : shardOf(values.lane);
  const video = values.video === undefined || isVideoMode(values.video) ? values.video : null;
  if (
    positionals.length === 0 ||
    (values.shard !== undefined && !shard) ||
    (values.lane !== undefined && !lane) ||
    !Number.isInteger(iterations) ||
    iterations < 1 ||
    !Number.isInteger(retries) ||
    retries < 0 ||
    !Number.isInteger(remeasure) ||
    remeasure < 0 ||
    remeasure > REMEASURE.most ||
    (faults !== undefined && (!Number.isInteger(faults) || faults < 1)) ||
    (values.inconclusive !== undefined && !isInconclusiveAs(values.inconclusive)) ||
    (values['min-samples'] !== undefined && !isSampleCount(values['min-samples'])) ||
    video === null
  ) {
    err(usage('test'));
    return 2;
  }
  if (values['record-network'] && values['replay-network']) {
    err(
      `--record-network writes what --replay-network runs on: one run records, a later one replays\n${usage('test')}`,
    );
    return 2;
  }
  if (values.measure && retries > 0) {
    err(
      `--measure takes no --retries: the gate would compare what a failed go left with what a later one read\n${usage('test')}`,
    );
    return 2;
  }
  let timings;
  try {
    timings = values.timings === undefined ? undefined : readTimings(values.timings);
  } catch (e) {
    return usageError(e, err);
  }
  const artifacts = values.artifacts ?? 'appdyno-artifacts';
  // a person's own words: a path they typed is read where it is
  const reads = ownReach(DEFAULT_POLICY);
  const files = flowsTagged(
    reads,
    flowFiles(reads, positionals),
    values.tag,
    values['exclude-tag'],
  );
  const ctx = open({
    ...(values.share && { share: true }),
    ...(values.wait !== undefined && { wait: values.wait }),
    ...(values.measurements && { measurements: values.measurements }),
    ...(values['update-baselines'] && { 'update-baselines': true }),
    ...(values['min-samples'] !== undefined && { 'min-samples': values['min-samples'] }),
    ...(values['no-passcode'] && { 'no-passcode': true }),
    // a phone of a device service is billed, and the person who runs this names each device themself
    'allow-cloud': true,
  });
  // a recorder runs apart from this process: a Ctrl-C ends the session, which stops it and puts back what the run changed,
  // once: a second signal of the other kind does not start it again, and one of the same kind finds no listener
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    void endVideos()
      .then(() =>
        putBack(ctx, (line) => err(`could not put back: ${Object.values(line).join(' ')}`)),
      )
      .then(() => process.exit(130));
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  // a lane ends with the run that started it, as a stop of the run's process alone reaches no lane: the run holds its
  // stdin, which closes as the run ends
  if (lane) {
    process.stdin.once('close', stop);
    process.stdin.resume();
    process.stdin.unref();
  }
  try {
    const { record } = await flowsFor(ctx).test({
      files,
      devices: values.device ?? [],
      ...(values.install && { install: values.install }),
      artifacts,
      junit: values.junit ?? join(artifacts, 'junit.xml'),
      ...(values.sarif && { sarif: values.sarif }),
      params: paramsOf(values.param),
      ...(values['env-file'] && {
        fromFile: envValues(reads, values['env-file']),
        envFile: values['env-file'],
      }),
      command: asRun(rest),
      ...(shard && { shard }),
      ...(timings && { timings }),
      ...(values['pr-body'] && { prBody: values['pr-body'] }),
      ...(values['no-report'] && { report: false }),
      retries,
      ...(values['fail-on-flaky'] && { failOnFlaky: true }),
      ...(values.measure && { iterations, remeasure }),
      ...(values['no-setup'] && { noSetup: true }),
      ...(video && { video }),
      ...(values['record-network'] && { network: 'record' as const }),
      ...(values['replay-network'] && { network: 'replay' as const }),
      ...(values.scenarios !== undefined && { scenarios: values.scenarios.split(',') }),
      ...(faults !== undefined && { faults }),
      ...(values.parallel && {
        parallel: {
          command: [...self, 'test'],
          words: laneWords(rest),
          ...(values.force && { force: true }),
        },
      }),
      ...(lane && { lane }),
      ...(values['each-device'] && { eachDevice: true }),
      // the phases of a parallel run that measures: a lane runs the files without the tag
      ...((values.parallel || lane) &&
        values['measure-tag'] !== undefined && { measureTag: values['measure-tag'] }),
      log: (line) => console.log(line),
    });
    // a lane's are the run's to print, once, from every lane's record
    if (!lane && annotates(process.env, values['no-annotations']))
      for (const line of githubAnnotations(record, repoPaths())) console.log(line);
    return testExit(record, values.inconclusive);
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
    process.stdin.off('close', stop);
    await ctx.end().catch(() => []);
    ctx.close();
  }
}
