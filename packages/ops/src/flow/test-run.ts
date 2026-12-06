import { randomBytes } from 'node:crypto';
import { statSync, readdirSync } from 'node:fs';
import { extname, join, dirname, relative, resolve } from 'node:path';
import { functionalRun, safeName } from '@appdyno/core';
import {
  type Flow,
  type RunCase,
  type RunRecord,
  type TestSuite,
  type Timings,
  driftLines,
  gateLines,
  isFlaky,
  stepsInOrder,
  suitesOf,
  unmeasured,
  verdictOf,
} from '@appdyno/flows';
import { EXIT, exitAs, unmeasuredExit, type InconclusiveAs } from '@appdyno/perf';
import type { ServerContext } from '../context.js';
import { watchMemory } from '../device-memory.js';
import { isPoolName } from '../pool.js';
import type { Session } from '../session.js';
import type { Policy } from '../policy.js';
import { ToolError } from '../tool.js';
import { readInside } from '../writes.js';
import type { FlowRunner } from './runner.js';
import { freshSaid } from './fresh.js';
import { countedOf, laneQueue, laneValues, openLane } from './lane.js';
import { cleanupsSaid, preparedCommand } from './prepare.js';
import { inShard, type Shard } from './shard.js';
import { isShared, readFlow, readsOf } from './shared.js';
import { fileRunner, flowFor, type FileOptions, type FileRun } from './test-file.js';
import {
  appFacts,
  changedOn,
  contentsOf,
  deviceFacts,
  rerunOf,
  runFacts,
  saveRecord,
  setupOf,
  toolsOf,
  writeRun,
  type RunFiles,
} from './test-record.js';

/**
 * The `.flow` files the words name: a file, or every one under a directory, in name order, each where `policy` reads
 * (`readInside`), a word before it is looked at and a folder's file as a link in it may lead out.
 */
export function flowFiles(policy: Policy, paths: string[]): string[] {
  const files = paths.flatMap((p) => {
    if (!statSync(readInside(policy, p)).isDirectory()) return [p];
    const listed = (readdirSync(p, { recursive: true }) as string[])
      // a folder's shared setup and teardown, and what else a project marks so, are no tests of their own
      .filter((f) => extname(f) === '.flow' && !isShared(f))
      .sort()
      .map((f) => join(p, f));
    for (const f of listed) readInside(policy, f);
    return listed;
  });
  // a CI job that found nothing to run has not passed
  if (files.length === 0) throw new ToolError(`no .flow files in ${paths.join(', ')}`, 'NOT_FOUND');
  return files;
}

/**
 * The files holding any of `tags`, or all with none given, and none of `exclude`. A file that cannot be read stays,
 * to fail as such: its tags are not known, and a broken file must not leave a run unseen.
 */
export function flowsTagged(
  policy: Policy,
  files: string[],
  tags: string[] = [],
  exclude: string[] = [],
) {
  const chosen = files.filter((file) => {
    let have: string[];
    try {
      have = readFlow(file, policy).tags;
    } catch {
      return true;
    }
    const wanted = tags.length === 0 || tags.some((t) => have.includes(t));
    return wanted && !exclude.some((t) => have.includes(t));
  });
  if (chosen.length === 0)
    throw new ToolError(
      `no flow of ${files.length} is selected by ${[...tags.map((t) => `--tag ${t}`), ...exclude.map((t) => `--exclude-tag ${t}`)].join(' ')}`,
      'NOT_FOUND',
    );
  return chosen;
}

export type TestOptions = FileOptions &
  RunFiles & {
    files: string[];
    /** In order; none: the context's default device. */
    devices: string[];
    artifacts: string;
    /** A file that passed only on a retry fails the run: for a job that must not go green on a flaky file. */
    failOnFlaky?: boolean;
    /**
     * This part alone of `files` split in `n`: the rest are other jobs'. A part no file falls to runs nothing and
     * passes, as the split is the same on every machine and another part has each file.
     */
    shard?: Shard;
    /** What each file took on an earlier run: a shard's files are then dealt by time, not in turn. */
    timings?: Timings;
    /** The env file `fromFile` was read from, for the command that runs a file again. */
    envFile?: string;
    /** The command as it was run, a param's value left out: what the record says ran. */
    command?: string[];
    /**
     * With it, a measured run takes the files that hold this tag and an unmeasured one the rest: the two phases of a
     * parallel run that measures.
     */
    measureTag?: string;
    /**
     * Lane `i` of `n` of a parallel run, on its one device, in a folder under the run's: it takes its files from the
     * queue the run's lanes of its platform share, unless `eachDevice`.
     */
    lane?: Shard;
    /** Every file on every device, as a matrix across OS versions, where lanes would share the files. */
    eachDevice?: boolean;
    /**
     * Lanes, a child process each, started by `command` with the run's own `words`: see `runLanes`. `force`: more lanes
     * than this Mac's cores allow.
     */
    parallel?: { command: string[]; words: string[]; force?: boolean };
    log?: (line: string) => void;
  };

/**
 * What a run refuses before it begins: a measured file retried or on video, and lanes of a pool outside a parallel run.
 */
export function checkTest(
  o: Pick<TestOptions, 'retries' | 'iterations' | 'devices' | 'parallel' | 'video'>,
) {
  if (o.retries && o.iterations)
    throw new ToolError(
      'a measured flow is not retried: the gate would compare what a failed go left with what a later one read',
      'INVALID_ARGUMENT',
    );
  if (o.iterations && o.video && o.video !== 'off')
    throw new ToolError(
      "a measured flow is not recorded: the recorder's work would be in its numbers",
      'INVALID_ARGUMENT',
    );
  const counted = o.parallel ? undefined : o.devices.find((d) => countedOf(d));
  if (counted)
    throw new ToolError(
      `${counted} is lanes of a parallel run, each a device of the pool: add --parallel, or name one device`,
      'INVALID_ARGUMENT',
    );
}

/** The folder all of a run's files share: a file is named by its path under it, so two smoke.flow in two folders are two. */
/** How often a lane looks at its device's memory: a process table each time. */
const MEMORY_LOOK_MS = 5_000;

const sharedBy = (files: string[]) =>
  files
    .map((f) => dirname(resolve(f)))
    .reduce(
      (a, b) => {
        while (relative(a, b).startsWith('..')) a = dirname(a);
        return a;
      },
      dirname(resolve(files[0] ?? '.')),
    );

/** Whether a file, read where `policy` reads, holds a tag: one that cannot be read holds none, and fails where it runs. */
const holds = (policy: Policy, file: string, tag: string) => {
  try {
    return readFlow(file, policy).tags.includes(tag);
  } catch {
    return false;
  }
};

/**
 * The files a run takes, its shard's and then its phase's by the measure tag, each named by its path under the folder
 * all of `files` share: the same in a parallel run's parent and in each of its lanes.
 */
export function planOf(
  o: Pick<TestOptions, 'files' | 'shard' | 'timings' | 'measureTag' | 'iterations'>,
  policy: Policy,
) {
  const shared = sharedBy(o.files);
  const labelOf = (file: string) => relative(shared, resolve(file));
  const part = o.shard ? inShard(o.files, labelOf, o.shard, o.timings) : o.files;
  const tag = o.measureTag;
  const files =
    tag === undefined ? part : part.filter((f) => holds(policy, f, tag) === !!o.iterations);
  return { part, files, labelOf };
}

/** A run's record before its first case: what ran, where, of which commit. */
export function recordOf(
  ctx: ServerContext,
  o: Pick<TestOptions, 'command' | 'artifacts'>,
): RunRecord {
  const began = new Date().toISOString();
  return {
    schema: 1,
    id: `${began.replace(/[-:]|\.\d+/g, '')}-${randomBytes(2).toString('hex')}`,
    began,
    ended: began,
    ...verdictOf([]),
    command: o.command ?? [],
    ...runFacts(ctx),
    devices: [],
    cases: [],
    contents: contentsOf(o.artifacts, [], ctx.policy.secrets.length),
  };
}

/**
 * A run's end, from its record: its folder's files written, what to look at and the counts said, the counts the last
 * line but for the flaky files' names.
 */
export function endOf(
  r: RunRecord,
  o: Pick<TestOptions, 'artifacts' | 'failOnFlaky'> & RunFiles,
  log: (line: string) => void,
) {
  const { page } = writeRun(o.artifacts, r, o);
  const suites = suitesOf(r, (under) => under);
  const flaky = suites.flatMap((x) => x.cases.filter(isFlaky).map((c) => `${x.name}/${c.name}`));
  const all = suites.flatMap((x) => x.cases);
  const notRun = r.cases.filter((c) => c.outcome === 'not_run').length;
  // a file that did not run is a JUnit failure too, and is said apart; one a busy host kept from being measured is
  // skipped, as a gate that could not decide is, and neither is a pass
  const failed = all.filter((c) => c.failure).length - notRun + r.cases.filter(unmeasured).length;
  const passed = all.filter((c) => !c.failure && c.skipped === undefined).length - flaky.length;
  if (page) log(`report: ${page}`);
  // always, so that a run that exits 0 still shows what it took to
  log(
    `${passed} passed, ${flaky.length} flaky, ${failed} failed${notRun > 0 ? `, ${notRun} not run` : ''}`,
  );
  if (flaky.length > 0)
    log(
      `${o.failOnFlaky ? 'failed by --fail-on-flaky: ' : ''}flaky, passed only on a retry: ${flaky.join(', ')}`,
    );
  for (const line of [...gateLines(r), ...driftLines(r)]) log(line);
  return { passed: r.verdict === 'PASS', flaky, suites, record: r, ...(page && { page }) };
}

/**
 * A run's exit code: 1 for a FAIL, a measured file the gate calls slower among its reasons; else 3 where the gate could
 * not decide a measured file, which `inconclusive` maps to 1 or 0, but a file a busy host kept from running, which no
 * pass makes up for; else 0.
 */
export function testExit(r: RunRecord, inconclusive?: InconclusiveAs) {
  if (r.verdict === 'FAIL') return EXIT.regression;
  if (r.cases.some(unmeasured)) return unmeasuredExit(inconclusive);
  const undecided = r.cases.some((c) => c.measured?.outcome === 'inconclusive');
  return undecided ? exitAs(EXIT.inconclusive, inconclusive) : EXIT.pass;
}

/** The project's own commands a run of `files`, each as `read` takes it, will start: each said once, before any does. */
function preparesOf(policy: Policy, files: string[], read: (file: string) => Flow) {
  const commands = new Set<string>();
  for (const file of files) {
    try {
      for (const st of stepsInOrder(read(file)))
        if (st.action === 'prepare') {
          const c = preparedCommand(policy, st, file);
          commands.add(
            `prepare ${c.name} runs the project's own command: ${c.line} (in ${c.root})`,
          );
        }
    } catch {
      // a file that cannot be read, or names no command, fails as its own case
    }
  }
  return commands;
}

/**
 * Every file on every device, one after another; a lane of a parallel run, each file its queue gives it on its one
 * device. A failure leaves the picture, tree and log of its moment
 * under `artifacts`, and the next file still runs, on the settings this run found. The picture is painted over where
 * an element is a password field or holds a secret; what the app drew with no element behind it still shows. A retry
 * is a new run of the whole file, so a failed step never passes within one, and a file that passed only on a retry is
 * reported as flaky with what failed. Such a file leaves the run passed, unless `failOnFlaky`. A file's setup and
 * teardown run around each go at it, and a teardown that failed is a case of its own in JUnit, beside the file's: the
 * file's own result stays what its steps came to, and the run fails, as the next file starts from what the teardown
 * left. What this tool could not put back after a file, as a setting, is a cleanup failure of its own the same way:
 * that file is not retried, and the files after it on that device are not run, each with why, or left to the other
 * lanes. The run's record is kept after each file, and the folder's verdict, page, JUnit and pull request text are
 * written from it at the end.
 */
export async function runTests(
  ctx: ServerContext,
  runner: FlowRunner,
  o: TestOptions,
): Promise<{
  passed: boolean;
  flaky: string[];
  suites: TestSuite[];
  record: RunRecord;
  /** The run's page, where one was written. */
  page?: string;
}> {
  checkTest(o);
  const log = o.log ?? (() => undefined);
  const reads = readsOf(ctx, o);
  const { part, files, labelOf } = planOf(o, reads);
  const timed = o.timings && o.files.filter((f) => Object.hasOwn(o.timings ?? {}, labelOf(f)));
  if (o.shard)
    log(
      `shard ${o.shard.i}/${o.shard.n}: ${part.length} of ${o.files.length} files${timed ? `, dealt by time (${timed.length} of the ${o.files.length} timed)` : ''}`,
    );
  const read = (file: string) => flowFor(file, o, reads);
  const said = [...freshSaid(files, read), ...preparesOf(reads, files, read)];
  for (const line of [...said, ...(o.noSetup ? [] : cleanupsSaid(reads, files))]) log(line);
  const { host: here, ...start } = recordOf(ctx, o);
  const host: RunRecord['host'] = { ...here };
  const toolOf = toolsOf(ctx);
  const appOf = appFacts();
  const devices: RunRecord['devices'] = [];
  const cases: RunCase[] = [];
  /** Why the run failed beside its cases: a lane that opened no device ran none of what it was there for. */
  const also: string[] = [];
  const record = (): RunRecord => ({
    ...start,
    ended: new Date().toISOString(),
    ...verdictOf(cases, { failOnFlaky: o.failOnFlaky === true, also }),
    ...(o.shard && { shard: o.shard }),
    host,
    devices,
    cases,
    contents: contentsOf(o.artifacts, cases, ctx.policy.secrets.length),
  });
  const tool = ctx.options.tool ?? 'appdyno';
  // a functional run keeps a measure off this Mac while it runs, and steps aside before a file while another measures
  const busy = o.iterations ? undefined : functionalRun(tool);
  try {
    // a part with no file opens no device
    for (const device of files.length === 0 ? [] : o.devices.length > 0 ? o.devices : [undefined]) {
      let s: Session | undefined;
      let openError: Error | undefined;
      try {
        s = o.lane
          ? await openLane(ctx, device)
          : device
            ? await ctx.use(device)
            : await ctx.session();
      } catch (e) {
        openError = e as Error;
      }
      // a default device that would not open is still the one a run again is for
      const serial =
        s?.device.serial ?? device ?? (await ctx.defaultSerial().catch(() => undefined));
      const name = serial ?? 'device';
      log(`${name}:`);
      // a lane takes its files from its platform's queue: one with no device takes none, and the others run them
      const shares = o.lane && !o.eachDevice ? o.lane : undefined;
      const queue = shares && s && laneQueue(dirname(o.artifacts), s.device, shares.i, tool);
      if (shares && !queue) {
        const why = `${name} opened no device: ${openError?.message ?? 'none'}`;
        log(`  ${why}`);
        also.push(why);
        continue;
      }
      // a lane's device is looked at as its files run: what makes one lane slower than the others explainable
      const memory = s && o.lane ? watchMemory(s.device.serial, MEMORY_LOOK_MS) : undefined;
      let entry: (typeof devices)[number] | undefined;
      if (s) {
        const bootMs = ctx.holdings.booted.get(s.device.serial);
        entry = {
          ...(await deviceFacts(s)),
          ...(device && isPoolName(device) && { pool: true }),
          ...(bootMs !== undefined && { bootMs }),
          ...(o.lane && { lane: o.lane.i }),
        };
        devices.push(entry);
        const tools = await toolOf(s.device.serial);
        if (Object.keys(tools).length > 0) host.tools = { ...host.tools, ...tools };
      }
      // a lane's own account, where a value holds `{lane}` or `{serial}`
      const k = o.lane?.i ?? 1;
      const own = {
        params: laneValues(o.params, k, name),
        fromFile: laneValues(o.fromFile, k, name),
      };
      const run = fileRunner(ctx, runner, { ...o, ...own }, log);
      // its wait for the device came before its first file
      let queuedMs = serial === undefined ? undefined : ctx.queued.get(serial);
      /** Why the files left on this device do not run: one before them was not put back after. */
      let stopped: string | undefined;
      const one = async (file: string) => {
        const label = labelOf(file);
        const evidence = join(o.artifacts, safeName(name), safeName(label));
        const changed = changedOn(name);
        const setup = o.noSetup || stopped ? undefined : setupOf(reads, file);
        if (stopped) log(`  NOT RUN ${label}: ${stopped}`);
        else await busy?.next(log);
        // a lane says which file it took, for one who watches the lanes go
        if (o.lane && !stopped) log(`  starting ${label}`);
        const { stops, ...ran }: FileRun = stopped
          ? { outcome: 'not_run', ms: 0, attempts: [] }
          : await run(s, openError, file, label, evidence, (f) => relative(o.artifacts, f));
        const app = s && (await appOf(s));
        cases.push({
          device: name,
          file,
          label,
          ...ran,
          ...(stopped && { why: stopped }),
          ...(queuedMs !== undefined && { queuedMs }),
          ...(app && { app }),
          start: { changed, ...(setup && { setup }) },
          ...rerunOf(file, serial, { ...o, noPasscode: ctx.policy.passcode === false }),
        });
        queuedMs = undefined;
        stopped ??=
          stops &&
          `${label} was not cleaned up after (${stops}), and a file after it would start from what it left`;
        saveRecord(o.artifacts, record());
      };
      // a lane whose device was not put back takes no more of its queue: the other lanes run the rest
      for (const [i, file] of files.entries())
        if (!queue || (!stopped && queue.take(i))) await one(file);
      // a file a lane that died was running is another lane's to retry, where the run retries
      if (queue && o.retries)
        for (const [i, file] of files.entries())
          if (!stopped && queue.again(i, labelOf(file))) await one(file);
      const memMb = await memory?.stop();
      if (entry && memMb) {
        entry.memMb = memMb;
        saveRecord(o.artifacts, record());
      }
    }
  } finally {
    busy?.end();
  }
  return endOf(record(), o, log);
}
