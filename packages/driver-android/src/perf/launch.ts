import {
  COMPILE_MODES,
  sleep,
  type LaunchReading,
  median,
  type LaunchMode,
  type CompileMode,
  type Measured,
  type StartupAnalysis,
  inCall,
  run,
  reportProgress,
  throwIfCancelled,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { assertPkg } from '../adb.js';
import { launcherArg } from '../launcher.js';
import { traceProcessor } from '../tools.js';
import {
  type LaunchSample,
  parseAmStart,
  parseFullyDrawn,
  parseCompileStatus,
  parseSlowStartReasons,
  parseStartup,
} from './parse.js';
import { NAME_NEW_PROCESSES, PROCESS_STATS, recordTrace, queryFile } from './perfetto.js';
import { type PerfDevice, sh, at } from './shared.js';

export type LaunchStats = LaunchReading & { samples: LaunchSample[] };

/** In whole milliseconds, as the system reports a launch; nothing for no samples. */
const medianMs = (xs: number[]) => (xs.length ? Math.round(median(xs)) : undefined);

/** How long a launch's first run waits for "Fully drawn": an app that never reports it costs this once. */
const FULLY_DRAWN_WAIT_MS = 5_000;

/** `am start -f`: NEW_TASK | CLEAR_TASK, the activity made anew in a live process (as Macrobenchmark's warm). */
const RECREATE_ACTIVITY = '0x10008000';

/** How long a warm or hot start waits for the app sent home to stop. */
const STOP_WAIT_MS = 5_000;
/** An activity of the app on the screen, or still on its way off it. */
const NOT_STOPPED = /\bstate=(RESUMED|PAUSING|PAUSED|STOPPING)\b/;

const startupConfig = (pkg: string) => [
  'buffers { size_kb: 65536 fill_policy: RING_BUFFER }',
  `data_sources { config { name: "linux.ftrace" ftrace_config { ftrace_events: "sched/sched_switch" ftrace_events: "sched/sched_waking" ftrace_events: "sched/sched_blocked_reason" ${NAME_NEW_PROCESSES} atrace_categories: "am" atrace_categories: "view" atrace_categories: "gfx" atrace_categories: "dalvik" atrace_categories: "res" atrace_categories: "binder_driver" atrace_apps: "${pkg}" } } }`,
  // the time to initial display is read off the frame timeline
  'data_sources { config { name: "android.surfaceflinger.frametimeline" } }',
  'data_sources { config { name: "android.packages_list" } }',
  PROCESS_STATS,
  'duration_ms: 60000',
];

const startupSql = (pkg: string) => `
INCLUDE PERFETTO MODULE android.startup.startups;
INCLUDE PERFETTO MODULE android.startup.startup_breakdowns;
INCLUDE PERFETTO MODULE android.startup.time_to_display;
WITH s AS (SELECT * FROM android_startups WHERE package = '${pkg}' ORDER BY ts DESC LIMIT 1)
SELECT 'type' AS k, s.startup_type AS a, s.dur AS b FROM s
UNION ALL
SELECT 'display', d.time_to_initial_display, d.time_to_full_display
  FROM android_startup_time_to_display d JOIN s USING (startup_id)
UNION ALL
SELECT 'reason', b.reason, SUM(b.dur)
  FROM android_startup_opinionated_breakdown b JOIN s USING (startup_id) GROUP BY b.reason
UNION ALL
SELECT 'odex', sl.name, NULL
  FROM slice sl JOIN thread_track tt ON sl.track_id = tt.id JOIN thread t USING (utid) JOIN process p USING (upid)
  WHERE p.name = '${pkg}' AND sl.name GLOB 'location=* status=* filter=* reason=*'
UNION ALL
SELECT 'slice', n.name, android_sum_dur_for_startup_and_slice(s.startup_id, n.name)
  FROM s, (SELECT 'bindApplication' AS name UNION ALL SELECT 'inflate' UNION ALL SELECT 'ResourcesManager#getResources') n
UNION ALL
SELECT 'drawn', NULL, MIN(sl.ts) - s.ts
  FROM s JOIN android_startup_processes USING (startup_id) JOIN thread USING (upid)
  JOIN thread_track tt USING (utid) JOIN slice sl ON sl.track_id = tt.id
  WHERE sl.name GLOB 'reportFullyDrawn*' AND sl.ts >= s.ts;`;

/**
 * Launch time: `repeats` launches after one warm-up, the median of their TotalTime (TTID) and of their
 * "Fully drawn" (TTFD). Cold: from home, the app stopped; warm: from home, its activity made anew in the
 * live process; hot: from home, its activity brought back. Only launches the system reports in the
 * asked state count. `compile` holds for the whole measure and is reset after; `trace` adds one launch
 * inside a Perfetto recording, which is kept and analysed.
 */
export async function launch(
  d: PerfDevice,
  pkg: string,
  opts: { mode?: LaunchMode; repeats?: number; compile?: CompileMode; trace?: boolean } = {},
): Promise<Measured<LaunchStats>> {
  // it goes into the device's shell, and may have come from a kept run's file
  if (opts.compile && !COMPILE_MODES.includes(opts.compile))
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `compile is one of ${COMPILE_MODES.join(', ')}, not ${JSON.stringify(opts.compile)}`,
    );
  await d.readyToMeasure();
  assertPkg(pkg);
  const mode = opts.mode ?? 'cold';
  const repeats = Math.min(Math.max(opts.repeats ?? 3, 1), 10);
  if (opts.trace) await traceProcessor();
  const component = await launcherArg((c) => sh(d, c), pkg);
  const flags = mode === 'warm' ? `-f ${RECREATE_ACTIVITY} ` : '';
  const prepare = async () => {
    // measuring takes longer than a phone's screen stays on, and a dark one starts nothing: it reads UNKNOWN (0)
    await d.ensureAwake();
    // a cold start too: a phone plays the closing of an app stopped in front, and the start waits for it. A Xiaomi read
    // 1,969 ms so, and 1,535 from home
    await sh(d, 'input keyevent KEYCODE_HOME');
    await sleep(800);
    if (mode === 'cold') await sh(d, `am force-stop ${pkg}`);
    else {
      // a start is timed only from an app the system has stopped: one still paused on its way home is brought back
      // with none timed (LaunchState UNKNOWN), as on an API 36 emulator that took 1 to 2 s to stop it
      const end = Date.now() + STOP_WAIT_MS;
      while (
        Date.now() < end &&
        NOT_STOPPED.test(await sh(d, `dumpsys activity -p ${pkg} activities`))
      )
        await sleep(200);
    }
  };
  const raws: string[] = [];
  let drawnWaitMs = mode === 'hot' ? 0 : FULLY_DRAWN_WAIT_MS;
  /** One launch and its "Fully drawn" line, read from the log since it began (the log stays as it is). */
  const launchOnce = async (): Promise<LaunchSample> => {
    const since = (await sh(d, 'date +%s.%N')).trim();
    const raw = await sh(d, `am start -W ${flags}${component}`, 60_000);
    const s = parseAmStart(raw);
    const started = Date.now();
    let log: string;
    let drawn: number | undefined;
    do {
      await sleep(200);
      log = await sh(
        d,
        `logcat -v epoch -d -T ${since} -s ActivityTaskManager:I ActivityManager:I`,
      );
      drawn = parseFullyDrawn(log, pkg);
    } while (drawn === undefined && Date.now() - started < drawnWaitMs);
    await sleep(Math.max(0, 1_000 - (Date.now() - started)));
    raws.push(
      raw,
      log
        .split('\n')
        .filter((l) => l.includes(pkg))
        .join('\n'),
    );
    if (drawn !== undefined) s.fullyDrawnMs = drawn;
    return s;
  };
  let compile: LaunchReading['compile'];
  let before: string | undefined;
  let startup: StartupAnalysis | undefined;
  const samples: LaunchSample[] = [];
  try {
    if (opts.compile) {
      before = parseCompileStatus(await dexoptState(d, pkg));
      await sh(d, `cmd package compile -m ${opts.compile} -f ${pkg}`, 300_000);
      const status = parseCompileStatus(await dexoptState(d, pkg));
      compile = { asked: opts.compile, ...(status && { status }) };
    }
    // warm and hot start from one known task: a task begun by another intent gets a new activity on top
    if (mode !== 'cold') {
      await sh(d, `am force-stop ${pkg}`);
      await sh(d, `am start -W ${component} > /dev/null`, 60_000);
    }
    for (let i = 0; i <= repeats; i++) {
      // a cancel ends the launches between two at the latest, where a wait of its own took none
      throwIfCancelled('the launches');
      reportProgress(`launch ${i + 1} of ${repeats + 1}`);
      await prepare();
      const s = await launchOnce();
      if (i === 0) {
        if (s.fullyDrawnMs === undefined) drawnWaitMs = 0;
      } else samples.push(s); // the first launch warms caches up
    }
    if (opts.trace) {
      await prepare();
      const trace = await recordTrace(d, pkg, 'launch', startupConfig(pkg), {
        during: launchOnce,
        stop: true,
      });
      startup = await analyseStartup(pkg, trace);
    }
  } finally {
    if (opts.compile) await resetCompile(d, pkg, before);
  }
  const want = mode.toUpperCase();
  // a start the system timed as another state is none of this mode's; one it gave no state is counted, as the answer
  // counts it
  const ok = samples.filter(
    (s): s is LaunchSample & { totalMs: number } =>
      s.totalMs !== undefined && !(s.state && s.state !== want),
  );
  const m = medianMs(ok.map((s) => s.totalMs));
  const drawn = medianMs(ok.flatMap((s) => s.fullyDrawnMs ?? []));
  return {
    value: {
      mode,
      samples,
      ...(m !== undefined && { medianMs: m }),
      ...(drawn !== undefined && { fullyDrawnMedianMs: drawn }),
      ...(compile && { compile }),
      ...(startup && { startup }),
    },
    raw: raws.join('\n---\n'),
    at: at(),
  };
}

/**
 * The app's compiled code as the install left it, `before` the measure. Android 17's reset keeps a `.dm`'s profile
 * and compiles nothing with it, leaving at verify an app the `.dm` had compiled, so that one is compiled with it again.
 */
export async function resetCompile(d: PerfDevice, pkg: string, before: string | undefined) {
  const reset = `cmd package compile --reset ${pkg}`;
  const compiled = (s: string | undefined) => (s ?? '').includes('status=speed-profile');
  // every step of it, though the call that measured was cancelled
  await inCall({}, async () => {
    await sh(d, reset, 300_000);
    if (compiled(before) && !compiled(parseCompileStatus(await dexoptState(d, pkg))))
      await sh(d, `cmd package compile -m speed-profile -f ${pkg}`, 300_000);
  }).catch((e: unknown) => {
    // no later session puts it back, and an app left at another filter starts at another speed
    throw new DeviceError(
      e instanceof DeviceError ? e.code : 'UNSUPPORTED',
      `${pkg} is left compiled as the measure asked, not as its install left it: ${(e as Error).message}`,
      `adb shell ${reset}`,
    );
  });
}

/** What the device says about the app's compiled code; both formats name status and reason. */
export function dexoptState(d: PerfDevice, pkg: string) {
  return sh(d, `dumpsys package dexopt | grep -A 3 '\\[${pkg}\\]'`, 60_000);
}

async function analyseStartup(pkg: string, file: string): Promise<StartupAnalysis> {
  const csv = await queryFile(file, startupSql(pkg));
  // shortcut: slow_start_reason has no source but the v1 metric, which Perfetto v59 deprecates; move it to the standard
  // library once that has the reasons, or before Perfetto removes v1
  const { stdout: metric } = await run(
    await traceProcessor(),
    ['--run-metrics', 'android_startup', '--metrics-output=json', file],
    { timeout: 120_000, maxBuffer: 64 * 1024 * 1024 },
  );
  return parseStartup(csv, parseSlowStartReasons(metric, pkg), file);
}
