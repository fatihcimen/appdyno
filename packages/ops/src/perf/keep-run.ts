import { execFileSync } from 'node:child_process';
import { stat, writeFile } from 'node:fs/promises';
import { loadavg, cpus } from 'node:os';
import { join } from 'node:path';
import {
  callDeadline,
  HostBusy,
  measureAlone,
  onMac,
  pause,
  type CompileMode,
  stateDir,
} from '@appdyno/core';
import {
  type DeviceInfo,
  type MeasureId,
  saveRefusal,
  deviceClass,
  hostLoadLimit,
  latestRuns,
  writeDashboard,
  type Metric,
  recordsOf,
  newId,
  noiseOf,
  type Noise,
  pruneTraces,
  saveRun,
  type StepKey,
} from '@appdyno/perf';
import type { ServerContext } from '../context.js';
import { streamingMirror } from '../mirror-state.js';
import type { Session } from '../session.js';
import { refused, ToolError } from '../tool.js';
import { installedNow } from './built.js';

let virtualHost: boolean | undefined;

/**
 * Whether this Mac is itself a virtual machine, as macOS says of one; read once. `APPDYNO_HOST_VIRTUAL` 0 or 1 says
 * it instead, for a virtual Mac whose load average does say how busy it is.
 */
export function hostIsVirtual() {
  const said = process.env.APPDYNO_HOST_VIRTUAL;
  if (said === '0' || said === '1') return said === '1';
  if (virtualHost === undefined) {
    try {
      virtualHost =
        onMac() &&
        execFileSync('/usr/sbin/sysctl', ['-n', 'kern.hv_vmm_present'], {
          encoding: 'utf8',
        }).trim() === '1';
    } catch {
      virtualHost = false;
    }
  }
  return virtualHost;
}

export const deviceInfo = (s: Pick<Session, 'device'>): DeviceInfo => ({
  serial: s.device.serial,
  platform: s.device.platform,
  model: s.device.hello?.model ?? 'unknown',
  os: s.device.hello?.osVersion ?? 'unknown',
  virtual: s.device.virtual,
});

/**
 * When this key's last run was kept: where a reading of what happened in a run starts, when a run has no window of its
 * own. Shortcut: a run's time is stamped after its reads, so what falls between the two belongs to neither run; a run
 * would have to keep the time of its read to close that.
 */
export async function lastRunAt(ctx: ServerContext, s: Session, app: string, scenario: string) {
  const key = { app, scenario, deviceClass: deviceClass(deviceInfo(s)) };
  const [run] = await latestRuns(ctx.measurementsDir, key, 1).catch(() => []);
  return run?.[0] && Date.parse(run[0].at);
}

/** That this device said it cannot give a measure, and why, for the dashboard. */
export const keepRefusal = (
  ctx: ServerContext,
  s: Session,
  app: string,
  measure: MeasureId,
  reason: string,
) =>
  saveRefusal(ctx.measurementsDir, {
    deviceClass: deviceClass(deviceInfo(s)),
    measure,
    app,
    reason,
    at: new Date().toISOString(),
  });

/** The page an open browser reloads; a number is kept whatever becomes of it. */
export const rewriteDashboard = async (ctx: ServerContext) => {
  try {
    await writeDashboard(ctx.measurementsDir, ctx.perfDir);
  } catch {
    // the next kept run, or `perf dashboard`, writes it again and says what is wrong
  }
};

/** How often a kept run looks at what traces take: it walks the folder, and a run comes every few seconds. */
const PRUNE_EVERY_MS = 3_600_000;

/**
 * Down to the limit, by one state folder's runs and only in it. A context that keeps its runs elsewhere does not know
 * what those traces are for, so it is refused and not guessed at.
 */
export function pruneNow(ctx: ServerContext, limitGb: number, dryRun = false) {
  const state = stateDir();
  if (ctx.measurementsDir !== join(state, 'measurements'))
    throw new ToolError(
      `traces are in ${state} and this context keeps its runs in ${ctx.measurementsDir}: a prune goes by one folder's runs`,
      'UNSUPPORTED',
      'leave out --measurements',
    );
  return pruneTraces({
    state,
    project: ctx.perfDir,
    limitBytes: limitGb * 2 ** 30,
    dryRun,
  });
}

/**
 * At most hourly across processes, by a file's time, and only where the entry point asked (`autoPrune`): the server and
 * the command line of a user. Nothing else that makes a context ever prunes by itself. A number is kept whatever becomes
 * of this. After what writes a trace: a kept run, a measurement kept with none, a flight recorder's page.
 */
export async function pruneWhenDue(ctx: ServerContext) {
  if (!ctx.options.storage?.autoPrune) return;
  const stamp = join(stateDir(), 'traces-pruned');
  try {
    const last = await stat(stamp).then(
      (x) => x.mtimeMs,
      () => 0,
    );
    if (Date.now() - last < PRUNE_EVERY_MS) return;
    await writeFile(stamp, '');
    await pruneNow(ctx, ctx.traceLimitGb);
  } catch {
    // `perf prune` says what is wrong
  }
}

/**
 * `body` with this Mac to itself, as a measure that keeps a run has it, waited for up to `waitMs` while another process
 * measures or runs functional files, and within a client's call no longer than its time. A busy host is `HostBusy`,
 * inconclusive with nothing measured: a test run tells it apart from a failure, and a tool's answer refuses it as any
 * device error. One the call's time cut short says the same call made again waits again: the host keeps no line.
 */
export function hostAlone<T>(ctx: ServerContext, body: () => Promise<T>, waitMs = ctx.waitsMs) {
  const tool = ctx.options.tool ?? 'appdyno';
  const left = callDeadline() - Date.now();
  if (left >= waitMs) return measureAlone(tool, waitMs, ctx.say, body);
  return measureAlone(tool, left, ctx.say, body).catch((e: unknown) => {
    throw e instanceof HostBusy
      ? new HostBusy(
          `${e.what} as this call's time ran out`,
          'make the same call again: it waits for the host again',
        )
      : e;
  });
}

/** `hostAlone` for a tool: a busy host refused as any device error. */
export const measuredAlone = <T>(
  ctx: ServerContext,
  body: () => Promise<T>,
  waitMs = ctx.waitsMs,
) => hostAlone(ctx, body, waitMs).catch(refused);

/** What a run's numbers are judged beside, as they are now: this Mac's load, the device's, its heat, a mirror. */
async function conditionsOf(s: Pick<Session, 'device' | 'timeline' | 'flight'>) {
  const vitals = (await s.device.measure.vitals().catch(() => undefined))?.value;
  return {
    load: {
      host: loadavg(),
      hostCpus: cpus().length,
      ...(hostIsVirtual() && { hostVirtual: true }),
      ...(vitals?.load && { device: vitals.load }),
      ...(vitals?.parkedKernelThreads !== undefined && {
        deviceParked: vitals.parkedKernelThreads,
      }),
      ...(vitals?.cpuPressure !== undefined && { devicePressure: vitals.cpuPressure }),
      ...(vitals?.cpuBusyPercent !== undefined && { deviceBusy: vitals.cpuBusyPercent }),
      // a timeline's or a flight recorder's video runs the same encoder on the device; a window paused for this runs none
      ...((streamingMirror(s.device.serial) ?? s.timeline ?? s.flight) && { mirrored: true }),
    },
    ...(vitals?.thermalStatus !== undefined && { thermal: vitals.thermalStatus }),
    ...(vitals?.batteryTempC !== undefined && { batteryTempC: vitals.batteryTempC }),
  };
}

/** The marks a wait can see go: a loaded Mac, a busy or hot device. A mirror, a build, a state not read stay. */
const PASSING: Noise[] = ['high-host-load', 'high-device-load', 'hot-device'];

/** How often a wait for a quiet Mac and a cool device looks again. */
const QUIET_LOOK_MS = 5_000;

/**
 * Until none of `marks` that pass with time is on this Mac or the device any longer, looking every few seconds, up to
 * `waitMs`: whether they went. It says once what it waits for.
 */
export async function quietFor(
  ctx: ServerContext,
  s: Pick<Session, 'device' | 'timeline' | 'flight'>,
  marks: Noise[],
  waitMs: number,
) {
  const end = Date.now() + waitMs;
  const waited = PASSING.filter((m) => marks.includes(m));
  for (let told = false; waited.length > 0; told = true) {
    // as a number timed on this Mac would be marked, whatever the device
    const now = noiseOf(
      { ...(await conditionsOf(s)), build: 'unknown', device: deviceInfo(s) },
      true,
    );
    const still = waited.filter((m) => now.includes(m));
    if (still.length === 0) return true;
    if (Date.now() >= end) return false;
    if (!told) ctx.say(`waiting to measure again: ${still.join(', ')}`);
    await pause(Math.min(QUIET_LOOK_MS, end - Date.now()));
  }
  return true;
}

/** What it says while it waits for the load below, and a window says in its own words. */
export const WAITS_FOR_LOAD = "waiting for this Mac's load to come down";

/** How long a baseline waits for this Mac's load to come down, before each of its runs. */
const CALM_MS = 60_000;

/**
 * What stands in the way of a run a baseline is to hold, where this Mac's load stays past what such a run may have: a
 * run under it would be measured whole and then left out. Waited for up to a minute, and within a client's call no
 * longer than its time. None where the load is in no number: on a phone that times its own starts, as on Android; nor on
 * a virtual Mac, whose load says nothing.
 */
export async function loadInTheWay(ctx: ServerContext, s: Pick<Session, 'device'>) {
  if (hostIsVirtual() || !(s.device.virtual || s.device.platform === 'ios')) return undefined;
  const limit = hostLoadLimit(cpus().length);
  const end = Math.min(Date.now() + CALM_MS, callDeadline());
  for (let told = false; ; told = true) {
    const load = loadavg()[0] ?? 0;
    if (load <= limit) return undefined;
    // the load upwards, the limit downwards: one just over the other must not read as the same
    const said = `this Mac's load is ${Math.ceil(load * 10) / 10}, and a baseline needs ${Math.floor(limit * 10) / 10} or less`;
    if (Date.now() >= end) return said;
    if (!told) ctx.say(`${WAITS_FOR_LOAD}: ${said}`);
    await pause(Math.min(QUIET_LOOK_MS, end - Date.now()));
  }
}

/** What a measure keeps of a run. */
export type KeptRun = {
  app: string;
  scenario: string;
  /** What measured it. */
  source: string;
  /** The file with what the device said. */
  raw: string;
  metrics: Metric[];
  compile?: CompileMode | undefined;
  startedNs?: number | undefined;
  /** The steps or spans measured, in order: what the gate checks the run's history by. */
  steps?: StepKey[];
  /** The device as it named itself, where no agent's hello did: a run measured with nothing on the device. */
  device?: DeviceInfo;
};

/** What a wrapped command's run is kept as: only such runs compare with it. */
export const WRAPPED_SOURCE = 'measure';

/**
 * The app and scenario `measure_performance` kept last in each context, which a comparison naming no scenario is of:
 * a run any other way keeps, as a flow's journey, forgets it, as a gate then judges them all.
 */
export const measuredLast = new WeakMap<ServerContext, { app: string; scenario: string }>();

/**
 * A run's records, with the context each number is judged by; read after the measured window, so it does not
 * disturb it. Whatever measures next (a flow's journey, step by step) keeps its numbers here and compare_performance
 * reads them like any other: name the scenario and the metrics.
 */
export async function keepRun(
  ctx: ServerContext,
  s: Pick<Session, 'device' | 'timeline' | 'flight'>,
  { app, scenario, source, raw, metrics, compile, startedNs, steps, device }: KeptRun,
) {
  const m = s.device.measure;
  const now = await conditionsOf(s);
  const [build, installed] = await Promise.all([
    m.buildType(app).catch(() => undefined),
    installedNow(s.device, app),
  ]);
  const h = s.device.hello;
  const records = recordsOf(
    {
      run: newId('run'),
      app,
      scenario,
      source,
      raw,
      device: device ?? deviceInfo(s),
      build: build ?? 'unknown',
      ...(installed && { installed }),
      ...(compile && { compile }),
      ...(startedNs !== undefined && { startedNs }),
      ...now,
      tool: h?.agentVersion ?? 'unknown',
      at: new Date().toISOString(),
      ...(steps && { steps }),
      ...(source === WRAPPED_SOURCE && { wrapped: true }),
    },
    metrics,
  );
  await saveRun(ctx.measurementsDir, records);
  measuredLast.delete(ctx);
  await rewriteDashboard(ctx);
  await pruneWhenDue(ctx);
  return [...new Set(records.flatMap((r) => r.noise))];
}
