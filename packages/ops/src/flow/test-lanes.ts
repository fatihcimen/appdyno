import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { mergeRecords, verdictOf, type RunCase, type RunRecord } from '@appdyno/flows';
import { servicesOf } from '../cloud.js';
import type { ServerContext } from '../context.js';
import { serviceKeys } from '../policy.js';
import { isPoolName } from '../pool.js';
import { checkRoom, freeMb } from '../pool-room.js';
import { ToolError } from '../tool.js';
import { laneDir, lanesOf, queuesOf, takenDir } from './lane.js';
import type { FlowRunner } from './runner.js';
import { readRun } from './share.js';
import { readsOf } from './shared.js';
import { fileRunner } from './test-file.js';
import { clearReports, contentsOf, rerunOf } from './test-record.js';
import { planOf } from './test-plan.js';
import { checkTest, endOf, recordOf, runTests, type TestOptions } from './test-run.js';

type LaneRun = TestOptions & { parallel: NonNullable<TestOptions['parallel']> };

/** The folder of a parallel run's measured files, beside its lanes'. */
const MEASURED = 'measured';

/** How often the run looks at the host's load and free memory while its lanes run. */
const LOOK_MS = 5_000;

/** How a lane ended: the device it asked for, its record where it wrote one, and its process's exit. */
type Ended = { k: number; device: string | undefined; code: number | null; record?: RunRecord };

const recordIn = (dir: string) => {
  try {
    return readRun(dir);
  } catch {
    // a lane killed before its first file, or as it wrote: what it left is said by the run's not-run files
    return undefined;
  }
};

/**
 * Lane `k` of `n`: `appdyno test` on its one device in a process of its own, with the run's words. Its lines are said
 * whole, each under its device's name, as several lanes' lines come between each other's.
 */
function startLane(
  o: LaneRun,
  env: NodeJS.ProcessEnv,
  k: number,
  n: number,
  device: string | undefined,
  tag?: string,
) {
  const log = o.log ?? (() => undefined);
  const [program = '', ...args] = o.parallel.command;
  const child = spawn(
    program,
    [
      ...args,
      ...[
        '--lane',
        `${String(k)}/${String(n)}`,
        '--artifacts',
        laneDir(o.artifacts, k),
        '--no-report',
      ],
      ...(device ? ['--device', device] : []),
      ...(o.eachDevice ? ['--each-device'] : []),
      ...(tag ? ['--measure-tag', tag] : []),
      ...o.parallel.words,
    ],
    // its stdin is held while this process lives: the lane ends with the run, however the run ends
    { stdio: ['pipe', 'pipe', 'pipe'], env },
  );
  // a pool's lane is named by the device it leased once it says which, as it does before its files: `[lane 2] A1:`
  let name: string | undefined = device && !isPoolName(device) ? device : undefined;
  const say = (line: string) => log(`[${name ?? `lane ${String(k)}`}] ${line}`);
  createInterface({ input: child.stdout }).on('line', (line) => {
    say(line);
    // once, and never by the pool name of a lane that leased none
    const said = /^(\S+):$/.exec(line)?.[1];
    if (!name && said && !isPoolName(said)) name = said;
  });
  createInterface({ input: child.stderr }).on('line', say);
  return new Promise<Ended>((done) => {
    const ended = (code: number | null) => {
      const record = recordIn(laneDir(o.artifacts, k));
      done({ k, device, code, ...(record && { record }) });
    };
    child.on('error', (e) => {
      say(e.message);
      ended(null);
    });
    child.on('close', ended);
  });
}

/**
 * What the lanes run in: this process's environment, with the run's secrets as its caller gave them, a program's own
 * among them, in a file of this user's alone that goes once they have ended, and none of the shell's for them, which
 * the run read already, or would have refused. No secret is on a lane's command line.
 */
export function laneEnv(ctx: ServerContext) {
  const { APPDYNO_SECRETS: _listed, APPDYNO_SECRETS_FILE: _file, ...env } = process.env;
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-lanes-'));
  const file = join(dir, 'secrets');
  // a device service's keys are on no disk: a lane has them of the environment it inherits
  const keys = serviceKeys();
  const secrets = ctx.policy.secrets.filter((x) => !keys.includes(x));
  writeFileSync(file, secrets.join('\n'), { mode: 0o600 });
  // and at a Ctrl-C, whose end of the run is the process's own exit
  const gone = () => rmSync(dir, { recursive: true, force: true });
  process.once('exit', gone);
  return {
    env: { ...env, APPDYNO_SECRETS_FILE: file },
    end: () => {
      process.off('exit', gone);
      gone();
    },
  };
}

/** A part's record, its files named under its folder in the run's, and as no shard: the run is the shard. */
export function under(dir: string, r: RunRecord): RunRecord {
  const { shard: _shard, ...rest } = r;
  return {
    ...rest,
    cases: r.cases.map((c) => ({
      ...c,
      attempts: c.attempts.map((a) => ({
        ...a,
        evidence: Object.fromEntries(
          Object.entries(a.evidence).map(([kind, file]) => [kind, join(dir, file)]),
        ),
      })),
    })),
  };
}

/**
 * The lanes' files that no lane ran to its end: each not run, on the device of the lane that took it and ended while it
 * ran it, or else on a device of the lanes that would have shared it. With `--each-device`, a lane's every file on its
 * device.
 */
async function unrun(
  ctx: ServerContext,
  runner: FlowRunner,
  o: LaneRun,
  { items }: ReturnType<typeof planOf>,
  ended: Ended[],
  reasons: string[],
): Promise<RunCase[]> {
  const queues = queuesOf(o.artifacts);
  const groups: {
    devices: string[];
    takerOf?: (i: number) => { lane: number; serial: string } | undefined;
  }[] = o.eachDevice
    ? ended.map((e) => ({ devices: [e.record?.devices[0]?.serial ?? e.device ?? 'device'] }))
    : queues.length > 0
      ? queues.map((q) => ({ devices: q.serials, takerOf: q.takerOf }))
      : // no lane opened a device, to take a file with
        [{ devices: [ended[0]?.device ?? 'device'] }];
  const cases = ended.flatMap((e) => e.record?.cases ?? []);
  const run = fileRunner(ctx, runner, o, o.log ?? (() => undefined));
  const left: RunCase[] = [];
  for (const g of groups)
    for (const [i, { file, label, scenario }] of items.entries()) {
      if (cases.some((c) => c.label === label && g.devices.includes(c.device))) continue;
      const taker = g.takerOf?.(i);
      const device = taker?.serial ?? g.devices[0] ?? 'device';
      const why = taker
        ? `its lane, lane ${String(taker.lane)} on ${taker.serial}, ended while it ran it`
        : `no lane ran it: ${reasons.join('; ') || 'its lanes had ended'}`;
      left.push({
        device,
        file,
        label,
        ...(await run(undefined, new Error(why), file, label, '', (f) => f)),
        start: { changed: {} },
        // a lane's file is one the run does not measure
        ...rerunOf(file, device, {
          ...o,
          iterations: undefined,
          noPasscode: ctx.policy.passcode === false,
          ...(scenario && { scenario: scenario.from }),
        }),
      });
    }
  return left;
}

const files = (n: number) => `${String(n)} file${n === 1 ? '' : 's'}`;
const gb = (mb: number) => `${(mb / 1024).toFixed(1)} GB`;

/** The host over the lanes: its load at the start and at the peak, and its free memory at the lowest. */
type Host = { start: number; peak: number; lowestMb: number };

/**
 * Each lane's device, how long it took to boot where the lease booted it, its files and wait in line, and the host
 * over the lanes: what makes a slow run explainable.
 */
function summaryOf(ended: Ended[], host: Host) {
  const at = (n: number) => n.toFixed(1);
  const s = (ms: number) => `${String(Math.round(ms / 1_000))} s`;
  return [
    ...ended.map(({ k, device, code, record: r }) => {
      const d = r?.devices[0];
      const waited = r?.cases.find((c) => c.queuedMs !== undefined)?.queuedMs ?? 0;
      const ran = `${d?.bootMs === undefined ? '' : `booted in ${s(d.bootMs)}, `}${files(r?.cases.length ?? 0)}${waited >= 1_000 ? `, waited ${s(waited)} in line` : ''}${d?.memMb ? `, memory ${gb(d.memMb.peak)} at the peak` : ''}`;
      const what = !r ? `left no record (exit ${String(code)})` : d ? ran : `opened none`;
      return `lane ${String(k)}: ${d?.serial ?? device ?? 'device'}, ${what}`;
    }),
    `host load ${at(host.start)} at the start, ${at(host.peak)} at the peak, ${at(loadavg()[0] ?? 0)} at the end; free memory ${(host.lowestMb / 1024).toFixed(1)} GB at the lowest`,
  ];
}

/**
 * `files` in lanes, a child process each on a device of its own, so that a lane's crash, agent and command queue are
 * its own. The lanes of one platform share the files, each taking the next as it is free, unless `eachDevice`. With
 * `iterations`, the files that hold the measure tag (`perf` unless given) are measured once every lane has ended, one
 * device at a time, with the host to themselves. The lanes' records and the measured files' are one record in the run's
 * folder, with one verdict, in which a file no lane ran to its end is not run, and a lane that opened no device fails
 * the run.
 */
export async function runLanes(ctx: ServerContext, runner: FlowRunner, o: LaneRun) {
  checkTest(o);
  if (ctx.options.updateBaselines)
    throw new ToolError(
      'a parallel run does not save baselines: two lanes would write one file',
      'INVALID_ARGUMENT',
      'save them in a run of one device, without --parallel',
    );
  const lanes = o.devices.length > 0 ? lanesOf(o.devices) : [undefined];
  const twice = lanes.find((d, k) => d && !isPoolName(d) && lanes.indexOf(d) !== k);
  if (twice)
    throw new ToolError(`${twice} is named twice: a device is one lane`, 'INVALID_ARGUMENT');
  if (o.eachDevice && lanes.some((d) => d && isPoolName(d)))
    throw new ToolError(
      "--each-device runs every file on each device: a pool's devices are alike, so name the devices",
      'INVALID_ARGUMENT',
    );
  // each lane drives a device on this Mac, whoever booted it, but for a device service's; after the usage errors, which
  // hold on any Mac
  const here = lanes.filter((d) => !d || !servicesOf(ctx.providers, d)).length;
  if (!o.parallel.force) checkRoom({}, here, '--force');
  const log = o.log ?? (() => undefined);
  const base = recordOf(ctx, o);
  const tag = o.iterations ? (o.measureTag ?? 'perf') : undefined;
  // what an earlier run left in the folder would be read as this one's
  for (const f of existsSync(o.artifacts) ? readdirSync(o.artifacts) : [])
    if (/^(lane-\d+|\.taken|measured)$/.test(f))
      rmSync(join(o.artifacts, f), { recursive: true, force: true });
  clearReports(o.artifacts, o);
  // the lanes' files, as each lane plans them: the run's part, the measured files left out
  const plan = planOf({ ...o, measureTag: tag, iterations: undefined }, readsOf(ctx, o));
  const host: Host = { start: loadavg()[0] ?? 0, peak: loadavg()[0] ?? 0, lowestMb: freeMb() };
  const look = setInterval(() => {
    host.peak = Math.max(host.peak, loadavg()[0] ?? 0);
    host.lowestMb = Math.min(host.lowestMb, freeMb());
  }, LOOK_MS);
  let ended: Ended[] = [];
  const secrets = laneEnv(ctx);
  try {
    // a part with no file to run in lanes starts none
    if (plan.files.length > 0)
      ended = await Promise.all(
        lanes.map((d, k) => startLane(o, secrets.env, k + 1, lanes.length, d, tag)),
      );
  } finally {
    clearInterval(look);
    secrets.end();
  }
  const measuring = tag ? planOf({ ...o, measureTag: tag }, readsOf(ctx, o)).files : [];
  if (tag && measuring.length === 0)
    log(`--measure: no file holds the tag ${tag}, so none is measured`);
  let measured: RunRecord | undefined;
  if (tag && measuring.length > 0) {
    log(`measuring the ${files(measuring.length)} tagged ${tag}, one device at a time:`);
    // the run's own files are written once, of every lane and the measured files together
    const { parallel: _lanes, prBody: _pr, sarif: _sarif, ...apart } = o;
    measured = (
      await runTests(ctx, runner, {
        ...apart,
        measureTag: tag,
        devices: [...new Set(lanes.flatMap((d) => d ?? []))],
        artifacts: join(o.artifacts, MEASURED),
        junit: join(o.artifacts, MEASURED, 'junit.xml'),
        report: false,
        log: (line) => log(`[${MEASURED}] ${line}`),
      })
    ).record;
  }
  const parts = [
    ...ended.flatMap((e) => (e.record ? [under(`lane-${String(e.k)}`, e.record)] : [])),
    ...(measured ? [under(MEASURED, measured)] : []),
  ];
  const merged = mergeRecords([base, ...parts], { allowMixed: true });
  // a lane that ran nothing of what it was there for: none of its platform's files may have run
  const reasons = ended.flatMap((e) =>
    !e.record
      ? [`lane ${String(e.k)} left no record (exit ${String(e.code)})`]
      : e.record.devices.length === 0 && e.record.cases.length === 0
        ? e.record.why
        : [],
  );
  const cases = [...merged.cases, ...(await unrun(ctx, runner, o, plan, ended, reasons))];
  // the lanes' marks were for them alone
  rmSync(takenDir(o.artifacts), { recursive: true, force: true });
  const tools = Object.assign({}, ...parts.map((p) => p.host.tools ?? {})) as Record<
    string,
    string
  >;
  const r: RunRecord = {
    ...merged,
    ...verdictOf(cases, { failOnFlaky: o.failOnFlaky === true, also: reasons }),
    ...plan.split,
    // a file no lane ran is a case of its own by now
    left: [],
    host: { ...merged.host, ...(Object.keys(tools).length > 0 && { tools }) },
    // a device the lanes and the measured files both ran on is one device
    devices: merged.devices.filter(
      (d, k, all) => all.findIndex((x) => x.serial === d.serial) === k,
    ),
    cases,
    contents: contentsOf(o.artifacts, cases, ctx.policy.secrets.length),
  };
  for (const line of ended.length > 0 ? summaryOf(ended, host) : []) log(line);
  return endOf(r, o, log);
}
