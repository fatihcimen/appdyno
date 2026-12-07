import {
  callSignal,
  deviceStateFile,
  exclusively,
  sleep,
  throwIfCancelled,
  type HitchSummary,
} from '@appdyno/core';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { Simctl, xcodeEnv } from './simctl.js';
import { installedXcodes, olderXcodeHint, xcodeInUse } from './xcode-env.js';
import { heldTable, hitchSummary, stallSpans } from './trace-parse.js';
import { openedOrAgain, stoppedLate, traceTable } from './trace-read.js';
import { traceStart } from './trace-kept.js';
import { childrenNamed, endLeftBehind, HUB } from './left-behind.js';
import { startWord } from './trace-processes.js';
import { watchKtraces } from './trace-temp.js';
import { runnerStarted } from './runner-start.js';

export { traceDetail, traceTable } from './trace-read.js';
export { queryTraceFile, traceStart } from './trace-kept.js';

/**
 * How long a recording may take to stop after its time limit before it is ended (a phone took 14 s; a signal at 60 s
 * on a Mac at load 200 left a trace that reads "instrument run data is missing").
 */
const STOP_MS = 120_000;

/** The whole recording is cut at this, whatever the tool does, or past its own time and stop where those are longer. */
const CAP_MS = 240_000;

/** How long the tool may take to say it has started: a minute at load 200; one silent longer never began. */
const START_MS = 90_000;
const KILL_MS = 30_000;

/** A recording attached to a process leaves the tool blind to it for a while: 189 and 196 s, measured, on iOS 27.2. */
const FIND_PROCESS_MS = 240_000;
const FIND_RETRY_MS = 5_000;

export type TraceRecording = {
  template: string;
  /** `template` names one instrument: for when the whole template cannot record. */
  instrument?: boolean;
  device: string;
  /** A process to attach to; none, or one the tool cannot find: every process. */
  attach?: () => Promise<number>;
  /** What every process cannot answer: a process the tool cannot find is looked up once more instead. */
  attachedOnly?: boolean;
  /**
   * `instrument`: where the tool finds no process by it at all, whether the process gives its task port, so that it is
   * recorded beside the Leaks template, by which the tool still finds it.
   */
  pairable?: () => Promise<boolean>;
  /** Recorded beside this template, the instrument `template` names added to it. */
  beside?: string;
  /**
   * Recorded once more where the tool was stopped late and cannot open what it left: for a recording whose `during`
   * bears a second run, and that is no launch, which a second recording would find started already.
   */
  again?: boolean;
  /** Started by the tool itself, with this environment, in place of an attach. */
  launch?: { app: string; env?: Record<string, string> };
  seconds: number;
  dir: string;
  during?: () => Promise<unknown>;
  /** Ends when `during` does, rather than when `seconds` are up. */
  endWithDuring?: boolean;
  /** Told when the tool has ended, whether `during` has or not: a recording that ends by itself while `during` waits. */
  ended?: () => void;
};

/**
 * Records one trace with Xcode's trace tool: `during` starts when the tool says the recording has
 * started, and the stop is bounded. The trace stays at `dir` for Instruments.
 */
export async function recordTrace(r: TraceRecording): Promise<string> {
  const tracePath = await exclusively(
    deviceStateFile('traces-recording', r.device),
    r.template,
    (o) =>
      new DeviceError(
        'DEVICE_CLAIMED',
        `a recording is running on ${r.device} (${o.tool}, pid ${o.pid}, since ${o.since}): a second would come back empty`,
        'wait for it to end',
      ),
    // the device still held for the second
    async () => {
      const first = await recordInTurn(r);
      return r.again ? openedOrAgain(first, () => recordInTurn(r)) : first;
    },
  );
  newest.set(r.device, { tracePath, at: Date.now() });
  return tracePath;
}

/** The newest recording of each device, and when it ended. */
const newest = new Map<string, { tracePath: string; at: number }>();

/** How long what a recording says of a device's state stays true of it. */
const RECENT_MS = 300_000;

/** What this process last recorded of a device, while it says something of the device as it is now. */
export function recentTrace(device: string) {
  const held = newest.get(device);
  return held && Date.now() - held.at < RECENT_MS ? held.tracePath : undefined;
}

/** A trace deleted after its read, which the device's newest is then no longer. */
export function forgetTrace(device: string, tracePath: string) {
  if (newest.get(device)?.tracePath === tracePath) newest.delete(device);
}

const notFound = (e: unknown) => e instanceof Error && e.message.includes('Cannot find process');

/** A process every iPhone and simulator runs, looked up by its name where the tool found none by its pid. */
const ALWAYS_RUNS = 'SpringBoard';

/**
 * A template the tool found an app by where it found none by any other: Leaks and Allocations, which take the task port,
 * attached on that iPhone 13 Pro Max; Power Profiler beside Leaks read a busy core 7.1 where alone, on an app it
 * launched, it read 8.0.
 */
const PAIR = 'Leaks';

/** Whether the tool finds no process at all, as one that always runs is not found by its name either. */
async function findsNone(r: TraceRecording) {
  const { template, instrument, device, dir } = r;
  return recordOnce({ template, instrument, device, dir, seconds: 1 }, ALWAYS_RUNS).then(
    async (probe) => (await rm(probe, { recursive: true, force: true }), false),
    notFound,
  );
}

async function recordInTurn(r: TraceRecording): Promise<string> {
  const givenUp = Date.now() + FIND_PROCESS_MS;
  for (let tries = 0; ; tries++) {
    const pid = await r.attach?.();
    try {
      return await recordOnce(r, pid);
    } catch (e) {
      // a phone's tool stops finding running processes after an attached recording, whichever way they are named
      // (the same live process not found, then found, with the tool's service restarted too)
      if (!pid || !notFound(e)) throw e;
      // every process is still recorded, where that has what is asked
      if (!r.attachedOnly) return recordOnce(r, undefined);
      // one blind to every process stays so: an iPhone 13 Pro Max on iOS 27.2.1 with Xcode 27.2 found none, SpringBoard
      // by its name neither, for hours and after a restart, by Power Profiler, Activity Monitor and Time Profiler alike
      if (!tries && (await findsNone(r))) {
        const pairs = r.instrument && r.pairable;
        const refusal = (also = '') =>
          new DeviceError(
            'UNSUPPORTED',
            `the trace tool finds no process on ${r.device} to attach ${r.template} to: not ${pid}, nor ${ALWAYS_RUNS} by its name, though both run${also}`,
            `it is Xcode's trace tool that finds none, not the app's doing, and on an iPhone 13 Pro Max on iOS 27.2.1 with Xcode 27.2 it stayed so for hours and through a restart: measure again in a few minutes, else with another Xcode, or once Xcode or the phone is updated${pairs ? `. The ${PAIR} template, which takes the task port, still finds an app signed for development, which is measured beside it` : ''}`,
          );
        if (pairs && (await r.pairable?.()))
          // a failed recording beside Leaks, as of an app that gives no task port, is this same refusal
          return recordOnce({ ...r, beside: PAIR }, pid).catch((paired: unknown) => {
            throw paired instanceof DeviceError && paired.code === 'UNSUPPORTED'
              ? refusal(`, and beside the ${PAIR} template ${paired.message}`)
              : paired;
          });
        throw refusal();
      }
      if (Date.now() > givenUp)
        throw new DeviceError(
          'TIMEOUT',
          `the trace tool did not find process ${pid} for ${FIND_PROCESS_MS / 1000} s, though it runs`,
          // without its own, the agent would read the device's: that it did not answer
          "a phone's trace tool does not find a process for minutes after a recording attached to it: measure again in a few minutes",
        );
      await sleep(FIND_RETRY_MS);
      throwIfCancelled('the recording');
    }
  }
}

/** What the tool said of a failed recording: its errors, else how its output ends. */
const failure = (log: string) => {
  const lines = log.trim().split('\n');
  const errors = lines.flatMap((l) => /\[Error\]\s*(.*)/.exec(l)?.[1] ?? []);
  return (errors.length ? errors : lines.slice(-2)).join(' ');
};

/** Where this device is a simulator of a newer iOS than the Xcode in use, what to say of it. */
async function olderXcodeOf(device: string) {
  const runtime = /iOS-(\d+)-(\d+)$/.exec(
    (await new Simctl().list()).find((s) => s.udid === device)?.runtime ?? '',
  );
  const xcode = xcodeInUse();
  return runtime && xcode
    ? olderXcodeHint(xcode, `${runtime[1] ?? ''}.${runtime[2] ?? ''}`, installedXcodes())
    : undefined;
}

async function recordOnce(r: TraceRecording, attach: number | string | undefined): Promise<string> {
  await runnerStarted(r.device);
  await mkdir(r.dir, { recursive: true });
  const tracePath = join(
    r.dir,
    `${r.template.toLowerCase().replace(/\W+/g, '-')}-${Date.now()}.trace`,
  );
  const cap = Math.max(CAP_MS, r.seconds * 1000 + STOP_MS);
  const temp = await watchKtraces({ spanMs: cap + KILL_MS });
  const note = `dev.appdyno.trace.${randomBytes(6).toString('hex')}`;
  const word = startWord(note, START_MS);
  const { started } = word;
  const signal = callSignal();
  const rec = spawn(
    'xcrun',
    [
      'xctrace',
      'record',
      ...(r.beside ? ['--template', r.beside] : []),
      r.instrument ? '--instrument' : '--template',
      r.template,
      '--device',
      r.device,
      '--time-limit',
      `${r.seconds}s`,
      '--notify-tracing-started',
      note,
      '--output',
      tracePath,
      '--no-prompt',
      // what is launched takes the rest of the line
      ...(r.launch
        ? [
            ...Object.entries(r.launch.env ?? {}).flatMap(([k, v]) => ['--env', `${k}=${v}`]),
            '--launch',
            '--',
            r.launch.app,
          ]
        : attach
          ? ['--attach', String(attach)]
          : ['--all-processes']),
    ],
    { env: xcodeEnv(), ...(signal && { signal }) },
  );
  if (rec.pid) temp.follow(rec.pid);
  const left = new Set<number>();
  const helpers = async () => {
    for (const pid of rec.pid ? await childrenNamed(rec.pid, HUB) : []) left.add(pid);
  };
  let log = '';
  rec.stdout.on('data', (b: Buffer) => (log += String(b)));
  rec.stderr.on('data', (b: Buffer) => (log += String(b)));
  const exited = new Promise<number | null>((res) => {
    rec.on('exit', res);
    rec.on('error', () => res(-1));
  });
  void exited.then(() => r.ended?.());
  const began = Date.now();
  // a tool still at work at its limit: a read of what it leaves that fails says so
  const cut = () => {
    const s = Math.round((Date.now() - began) / 1000);
    stoppedLate(
      tracePath,
      `did not finish a ${r.seconds} s recording by itself: it was stopped ${s} s in`,
    );
    rec.kill('SIGINT');
  };
  let stop = setTimeout(cut, cap);
  let end = setTimeout(() => rec.kill('SIGKILL'), cap + KILL_MS);
  // its limit counts from its start, which took more than a minute on a Mac at load 200
  let over = false;
  void started.then(async (said) => {
    if (over) return;
    // a tool this silent hung before it recorded: its time and stop window, waited out as well, made 213 s
    if (!said) {
      clearTimeout(stop);
      clearTimeout(end);
      // its service outlives a tool ended so, as Xcode 26.5's did on an iOS 27.2 simulator
      await helpers();
      rec.kill('SIGINT');
      end = setTimeout(() => rec.kill('SIGKILL'), KILL_MS);
      return;
    }
    void helpers();
    const limit = Math.min(r.seconds * 1000 + STOP_MS, cap);
    clearTimeout(stop);
    clearTimeout(end);
    stop = setTimeout(cut, limit);
    end = setTimeout(() => rec.kill('SIGKILL'), limit + KILL_MS);
  });
  try {
    // undefined: the tool ended at once; true: it never began
    const hung = await Promise.race([started.then((said) => !said), exited.then(() => undefined)]);
    if (r.during && hung === false) await r.during();
    if (r.endWithDuring) {
      await helpers();
      rec.kill('SIGINT');
    }
    const code = await exited;
    throwIfCancelled('the recording');
    // another tool's recording: the trace it leaves is empty, whatever the exit code says
    if (/could not lock kperf/i.test(log))
      throw new DeviceError(
        'DEVICE_CLAIMED',
        `another recording holds ${r.device}'s performance counters: ${failure(log)}`,
        'wait for it to end, or stop it in Instruments',
      );
    // a phone that left, by its cable or a hub, and nothing this device cannot do
    if (/Cannot record until the device is connected/i.test(log))
      throw new DeviceError(
        'DEVICE_GONE',
        `${r.device} went away during the recording: ${failure(log)}`,
        'check its cable or hub, then measure again',
      );
    if (hung)
      throw new DeviceError(
        'TIMEOUT',
        `the trace tool did not start a ${r.seconds} s recording in ${START_MS / 1000} s: it was stopped`,
        (await olderXcodeOf(r.device).catch(() => undefined)) ??
          'nothing is wrong with the device: the trace tool hung before it recorded; measure again',
      );
    // a stopped recording still has what it caught
    if (
      code !== 0 &&
      (!existsSync(tracePath) || (code !== null && log.includes('Recording failed')))
    )
      throw new DeviceError('UNSUPPORTED', `the trace tool could not record: ${failure(log)}`);
    return tracePath;
  } finally {
    over = true;
    clearTimeout(stop);
    clearTimeout(end);
    word.end();
    // `during` failed with the tool at work: it must end before what it holds can go
    if (rec.exitCode === null && rec.signalCode === null) {
      await helpers();
      rec.kill('SIGINT');
      end = setTimeout(() => rec.kill('SIGKILL'), KILL_MS);
    }
    await exited;
    clearTimeout(end);
    await endLeftBehind(left, HUB);
    // behind the result: what wrote the files holds them for some seconds more
    void temp.done().catch(() => undefined);
  }
}

/** The app's hitches and hangs while `during` runs, from when the trace began, for as long as `during` takes. */
export async function recordStallSpans(
  device: string,
  pid: () => Promise<number>,
  seconds: number,
  dir: string,
  during: () => Promise<unknown>,
) {
  const known = await pid();
  const tracePath = await recordTrace({
    template: 'Animation Hitches',
    device,
    attach: () => Promise.resolve(known),
    seconds,
    dir,
    during,
    endWithDuring: true,
  });
  return {
    tracePath,
    started: await traceStart(tracePath),
    spans: stallSpans(
      await traceTable(tracePath, 'hitches'),
      await traceTable(tracePath, 'potential-hangs'),
      known,
    ),
  };
}

/** Animation hitches of a process on a phone: the Animation Hitches template while `during` runs. */
export async function recordHitches(
  device: string,
  pid: () => Promise<number>,
  seconds: number,
  dir: string,
  during?: () => Promise<unknown>,
): Promise<HitchSummary & { tracePath: string }> {
  const known = await pid();
  const tracePath = await recordTrace({
    template: 'Animation Hitches',
    device,
    attach: () => Promise.resolve(known),
    seconds,
    dir,
    ...(during && { during }),
  });
  const held = async (schema: string) => heldTable(await traceTable(tracePath, schema), schema);
  const summary = hitchSummary(
    await held('hitches'),
    await held('displayed-surfaces-interval'),
    seconds * 1000,
    await held('potential-hangs'),
    known,
  );
  // no frames is no reading, never "no hitches"; and it is this screen's, not the device's
  if (summary.frames === 0)
    throw new DeviceError(
      'CHECK_FAILED',
      'the trace tool recorded no frames: nothing moved on the screen',
      `open a screen that scrolls or animates, in front; the trace is at ${tracePath}`,
    );
  return { ...summary, tracePath };
}
