import { randomBytes } from 'node:crypto';
import { join, dirname, relative } from 'node:path';
import { functionalRun, safeName } from '@appdyno/core';
import {
  type Flow,
  type RunCase,
  type RunRecord,
  type TestSuite,
  type Timings,
  deviceSuites,
  driftLines,
  faultLines,
  gateLines,
  isFlaky,
  noteLines,
  stepsInOrder,
  suitesOf,
  unmeasured,
  verdictOf,
} from '@appdyno/flows';
import { EXIT, exitAs, unmeasuredExit, type InconclusiveAs } from '@appdyno/perf';
import type { ServerContext } from '../context.js';
import { watchMemory } from '../device-memory.js';
import { isPoolName } from '../pool.js';
import type { Policy } from '../policy.js';
import { ToolError } from '../tool.js';
import type { FlowRunner } from './runner.js';
import { freshSaid } from './fresh.js';
import { noteRun } from './own-runs.js';
import { countedOf, laneQueue, laneValues } from './lane.js';
import { cleanupsSaid, preparedCommand } from './prepare.js';
import type { Shard } from './shard.js';
import { readsOf } from './shared.js';
import { fileRunner, flowFor, type FileOptions, type FileRun } from './test-file.js';
import { checkBuilds, giveBackAfter, openDevice } from './test-device.js';
import { checkFaults, faultSweep, type FaultItem } from './test-faults.js';
import { planOf, scenariosOf, type RunItem } from './test-plan.js';
import {
  appFacts,
  changedOn,
  clearReports,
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

export type TestOptions = FileOptions &
  RunFiles & {
    files: string[];
    /** In order; none: the context's default device. */
    devices: string[];
    /** The builds put on each device before its files, one for each platform; none: the app is there already. */
    install?: string[];
    artifacts: string;
    /** Each file runs once in each scenario, a case each: see `scenariosOf`. */
    scenarios?: string[];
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
    /** After each file's clean go, a go per fault of each endpoint it called, this many endpoints at most: see `faultSweep`. */
    faults?: number;
    /**
     * Lanes, a child process each, started by `command` with the run's own `words`: see `runLanes`. `force`: more lanes
     * than this Mac's cores allow.
     */
    parallel?: { command: string[]; words: string[]; force?: boolean };
    log?: (line: string) => void;
  };

/** How often a lane looks at its device's memory: a process table each time. */
const MEMORY_LOOK_MS = 5_000;

/**
 * What a run refuses before it begins: a measured file retried, on video or on a recording, and lanes of a pool outside a
 * parallel run.
 */
export function checkTest(
  o: Pick<
    TestOptions,
    | 'retries'
    | 'iterations'
    | 'devices'
    | 'parallel'
    | 'video'
    | 'network'
    | 'eachDevice'
    | 'scenarios'
    | 'faults'
    | 'install'
  >,
) {
  checkFaults(o);
  checkBuilds(o.install ?? []);
  if (o.scenarios && (o.network || o.iterations))
    throw new ToolError(
      `--scenarios runs each file on a scenario's rules: it goes without ${o.network ? `--${o.network}-network` : '--measure'}`,
      'INVALID_ARGUMENT',
    );
  if (o.scenarios) scenariosOf(o.scenarios);
  if (o.iterations && o.network)
    throw new ToolError(
      `a measured flow runs on its server's network: --${o.network}-network goes without --measure`,
      'INVALID_ARGUMENT',
    );
  // a file's HAR is the answers of one go: a second device's would write over it
  if (
    o.network === 'record' &&
    (o.devices.length > 1 || o.parallel || o.eachDevice || o.devices.some((d) => countedOf(d)))
  )
    throw new ToolError(
      '--record-network records each file once, on one device: its HAR is what one go was answered',
      'INVALID_ARGUMENT',
    );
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
  const { page, text } = writeRun(o.artifacts, r, o);
  noteRun(o.artifacts, text);
  const suites = suitesOf(r, (under) => under);
  const flaky = suites.flatMap((x) => x.cases.filter(isFlaky).map((c) => `${x.name}/${c.name}`));
  // what failed the run with no case of its own is no file of the count
  const all = deviceSuites(r, (under) => under).flatMap((x) => x.cases);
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
  for (const line of [...noteLines(r), ...gateLines(r), ...driftLines(r), ...faultLines(r.cases)])
    log(line);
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
  const { part, files, labelOf, items, split } = planOf(o, reads);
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
  /** Each device by the name its cases go under, once it is known. */
  const names = o.devices.length > 0 ? [...o.devices] : ['device'];
  /** The files with no case yet: a lane cannot say, as another may take them. */
  const leftNow = () => {
    const ran = new Set(cases.map((c) => `${c.label} on ${c.device}`));
    return names.flatMap((n) => items.map((i) => `${i.label} on ${n}`)).filter((l) => !ran.has(l));
  };
  const record = (): RunRecord => {
    const left = o.lane ? undefined : leftNow();
    return {
      ...start,
      ended: new Date().toISOString(),
      ...verdictOf(cases, { failOnFlaky: o.failOnFlaky === true, also, ...(left && { left }) }),
      ...split,
      host,
      devices,
      cases,
      ...(left && { left }),
      contents: contentsOf(o.artifacts, cases, ctx.policy.secrets.length),
    };
  };
  const keep = () => {
    noteRun(o.artifacts, saveRecord(o.artifacts, record()));
  };
  const tool = ctx.options.tool ?? 'appdyno';
  // a functional run keeps a measure off this Mac while it runs, and steps aside before a file while another measures
  const busy = o.iterations ? undefined : functionalRun(tool);
  clearReports(o.artifacts, o);
  try {
    // a part with no file opens no device
    const asked = files.length === 0 ? [] : o.devices.length > 0 ? o.devices : [undefined];
    for (const [at, device] of asked.entries()) {
      const { s, openError } = await openDevice(ctx, o, device, log);
      // a default device that would not open is still the one a run again is for
      const serial =
        s?.device.serial ?? device ?? (await ctx.defaultSerial().catch(() => undefined));
      const name = serial ?? 'device';
      names[at] = name;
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
      const sweep = o.faults
        ? faultSweep(ctx, runner, { ...o, ...own, budget: o.faults }, log)
        : undefined;
      // its wait for the device came before its first file
      let queuedMs = serial === undefined ? undefined : ctx.queued.get(serial);
      /** Why the files left on this device do not run: one before them was not put back after. */
      let stopped: string | undefined;
      const one = async ({ file, label, scenario, fault }: RunItem & { fault?: FaultItem }) => {
        const evidence = join(o.artifacts, safeName(name), safeName(label));
        const changed = changedOn(name);
        const setup = o.noSetup || stopped ? undefined : setupOf(reads, file);
        if (stopped) log(`  NOT RUN ${label}: ${stopped}`);
        else await busy?.next(log);
        // a lane says which file it took, for one who watches the lanes go
        if (o.lane && !stopped) log(`  starting ${label}`);
        // a go of the sweep is judged against its file's clean go, which learns what the file called
        const watch = fault && sweep?.watch(fault, s);
        const go = () =>
          (watch && sweep ? sweep.run : run)(
            s,
            openError,
            file,
            label,
            evidence,
            (f) => relative(o.artifacts, f),
            scenario?.from,
            watch?.around ?? (s && sweep?.learn(s, file, label)),
          );
        const { stops, ...ran }: FileRun = stopped
          ? { outcome: 'not_run', ms: 0, attempts: [] }
          : await go().then((went) => watch?.judge(went, label) ?? went);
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
          ...rerunOf(file, serial, {
            ...o,
            noPasscode: ctx.policy.passcode === false,
            ...(scenario && { scenario: scenario.from }),
          }),
        });
        queuedMs = undefined;
        stopped ??=
          stops &&
          `${label} was not cleaned up after (${stops}), and a file after it would start from what it left`;
        keep();
      };
      // a lane whose device was not put back takes no more of its queue: the other lanes run the rest
      for (const [i, item] of items.entries())
        if (!queue || (!stopped && queue.take(i))) await one(item);
      // a file a lane that died was running is another lane's to retry, where the run retries
      if (queue && o.retries)
        for (const [i, item] of items.entries())
          if (!stopped && queue.again(i, item.label)) await one(item);
      // the sweep's goes, once every file's clean go has run: its plan said first
      for (const item of sweep?.items(name) ?? []) await one(item);
      const memMb = await memory?.stop();
      if (entry && memMb) {
        entry.memMb = memMb;
        keep();
      }
      if (s) await giveBackAfter(ctx, s, cases, log);
    }
  } finally {
    busy?.end();
  }
  return endOf(record(), o, log);
}
