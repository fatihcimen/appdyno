import { mkdirSync, rmSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  FROZEN_FRAME_MS,
  measuredLive,
  measureClock,
  safeName,
  sleep,
  stateDir,
  tracesDir,
  type ClockReading,
  type FrameMarks,
  type LiveField,
  type LiveSample,
} from '@appdyno/core';
import type { ServerContext } from '../context.js';
import { pruneWhenDue } from '../perf/keep-run.js';
import { filming, noRecordingRuns } from '../record.js';
import type { Session } from '../session.js';
import { ToolError } from '../tool.js';
import { stallsIn } from './gather.js';
import { VideoRing } from './ring.js';
import { recordFrames, writePage, type FrameRecording } from './sources.js';
import { runnerOnly } from '../runner-only.js';

export const DEFAULT_FLIGHT_SECONDS = 30;
export const MAX_FLIGHT_SECONDS = 120;
/** A look queues behind what the device is doing: 22 s apart on a loaded emulator, and what it keeps has to outlast that. */
export const MIN_FLIGHT_SECONDS = 20;
/** What is read: what says a stall and what is worth keeping. A stream's numbers are read as they come. */
const WATCHED: readonly LiveField[] = ['fps', 'memoryMb'];
/**
 * How often it looks. Each look cost a Xiaomi about 5 points of its CPU at once a second, and nothing is lost by looking
 * less: the ring holds the moment, a frozen frame stays counted until it is read, and a log and a crash report stay.
 */
const LOOK_MS = 5_000;
/** A trace that outlives this process ends by itself by then, and one is started before that, so none has a hole. */
const FRAMES_SECONDS = 600;
const FRAMES_RENEWED_MS = 480_000;
/** What comes after a stall is part of it: the screen coming back. */
const AFTER_MS = 2_000;
/** How long a report of why an app went is waited for, whatever the app does meanwhile. */
const CRASH_WAIT_MS = 4_000;
/** And while the app stays away: a simulator's came 10 s after its app fell, on a loaded Mac, and the crash was lost. */
const LATE_CRASH_MS = 20_000;
const POLL_MS = 500;
/** Each is a few MB, and a stall that repeats is one to look at. */
const MAX_SAVES = 20;
const ASKED = 'a person asked';

/** A stretch no one kept leaves nothing of its trace on this Mac. */
const dropTrace = async (marks: FrameMarks | { why: string }) => {
  if ('tracePath' in marks && marks.tracePath) await rm(marks.tracePath, { force: true });
};

/** Where a flight recorder keeps its ring on this Mac: made as it starts, gone when it stops. */
export const flightFolder = (serial: string) => join(stateDir(), 'flight', safeName(serial));

/** What a dead process left of a ring on this Mac. */
export const dropFlightFolder = (serial: string) =>
  rmSync(flightFolder(serial), { recursive: true, force: true });

export type RunningFlight = {
  seconds: number;
  saved: string[];
  /** What its start finished: a recording that had ended on its own. */
  ended?: string;
  /** Keeps what it holds now, as a stall would: in `dir` where given, else where its start said. */
  save(dir?: string): Promise<string | undefined>;
  /** Ends every source and leaves nothing of what was held. */
  stop(): Promise<void>;
};

type Armed = {
  frames: FrameRecording;
  ring: VideoRing | undefined;
  noVideo: string | undefined;
  endLive: () => void;
  timers: NodeJS.Timeout[];
  /** The next trace coming up, which only then replaces `frames`. */
  renewing: Promise<unknown>;
  first: ClockReading;
  /** When it began to watch, on the device's clock. */
  since: number;
  /** When it last looked, on this Mac. */
  lookedAt: number;
  /** How far its log has been read, on the device's clock. */
  logsReadTo: number;
  pid: string | undefined;
  samples: LiveSample[];
};

/** Whether a second's reading says the screen stood still, in words for a person. */
const stallOf = (s: LiveSample) => {
  const worst = s.worstFrameMs ?? 0;
  return worst >= FROZEN_FRAME_MS
    ? `a stall of ${Math.round(worst)} ms`
    : (s.frozenFrames ?? 0) > 0
      ? 'a frozen frame'
      : undefined;
};

type Device = Session['device'];

/** The ring's trace is about to end: the next one is up before it does, and what disarms waits for that. */
function renewFrames(device: Device, app: string, seconds: number, a: Armed) {
  const old = a.frames;
  const renewing = recordFrames(device, app, FRAMES_SECONDS, seconds).then(async (next) => {
    a.frames = next;
    await dropTrace(await old.finish());
  });
  a.renewing = renewing.catch(() => undefined);
  return renewing;
}

/** The screen's video going round in segments on this Mac, or why there is none. */
async function videoRing(s: Session, folder: string, segmentSeconds: number, offsetMs: number) {
  const { serial, recorder } = s.device;
  let noVideo = recorder.oneAtATime
    ? 'this device gives one recording at a time, so no ring of them is kept'
    : undefined;
  let ring: VideoRing | undefined;
  if (!recorder.oneAtATime) {
    ring = new VideoRing(recorder, folder, segmentSeconds, offsetMs);
    ring.onHandle = (handle, file) =>
      filming.write(serial, {
        handle,
        since: new Date().toISOString(),
        file,
        owner: s.owner,
        by: 'flight',
      });
    await ring.rotate().catch((e: unknown) => {
      noVideo = e instanceof Error ? e.message : String(e);
      ring = undefined;
    });
  }
  return { ring, noVideo };
}

/** The page of a stretch kept for `why`: its video sealed, its frames and numbers. */
async function pageOf(
  ctx: ServerContext,
  s: Session,
  a: Armed,
  k: {
    app: string;
    why: string;
    marks: Awaited<ReturnType<FrameRecording['finish']>>;
    end: number;
    seconds: number;
    folder: string;
    to: string;
  },
) {
  const { device } = s;
  const video = await a.ring?.seal(join(k.folder, `whole.${device.recorder.extension}`));
  filming.remove(device.serial);
  const last = await measureClock(() => device.wallClock()).catch(() => a.first);
  const stamp = new Date().toISOString().replace(/\W/g, '');
  return writePage(ctx, s, {
    app: k.app,
    ...(a.pid && { pid: a.pid }),
    reason: k.why,
    // no further back than it was watching: what came before that is not what it saw
    from: Math.max(k.end - k.seconds * 1_000, a.since),
    to: k.end,
    clocks: { first: a.first, last },
    frames: k.marks,
    ...(video && { video }),
    ...(!video && { noVideo: a.noVideo ?? 'the screen could not be kept' }),
    samples: a.samples,
    steps: k.folder,
    dir: k.to,
    name: `${safeName(k.app)}-flight-${stamp}.timeline.html`,
    ...(video && { videoFile: video.file }),
  });
}

/** No recording of the device's own runs, and the app runs; what was finished of one that had ended on its own. */
async function mayFly(s: Session, app: string) {
  const ended = await noRecordingRuns(s, ', and the flight recorder makes its own');
  if (!(await s.device.appRunning(app)))
    throw new ToolError(`${app} is not running: launch it first`, 'APP_NOT_RUNNING');
  return ended;
}

/** The ring's folder, with nothing in it. */
const emptied = (folder: string) => {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true, mode: 0o700 });
};

/**
 * Why what an app that went leaves is kept: a report says it crashed, or a person said to keep it, at `askedAt`. One a
 * person closed has neither, and nothing is kept. A late report is waited for no longer than the app is away, as one that
 * runs again is to be watched, nor longer than a few seconds once a person waits, for the page or for the recorder's end.
 */
async function whyGone(
  { device, app, seconds }: { device: Device; app: string; seconds: number },
  a: Armed,
  isOver: () => boolean,
  askedAt: () => number | undefined,
) {
  const began = Date.now();
  // a report from before it was armed is of a death it kept already: a restart soon after finds it again
  const since = Math.max(a.since, began + a.first.offsetMs - (seconds + 5) * 1_000);
  for (;;) {
    const isLong = Date.now() - began >= CRASH_WAIT_MS;
    const q = { app, since, limit: 1, ...(!isLong && { quick: true }) };
    const c = await device.crashes(q).catch(() => undefined);
    if (c?.reports[0]) return `a crash: ${c.reports[0].reason}`;
    const [now, asked] = [Date.now(), askedAt()];
    const isWaitedFor = isOver() || (asked !== undefined && now - asked >= CRASH_WAIT_MS);
    if (
      now - began >= LATE_CRASH_MS ||
      (isLong && (isWaitedFor || (await device.appRunning(app).catch(() => false))))
    )
      return asked === undefined ? undefined : ASKED;
    await sleep(POLL_MS);
  }
}

/**
 * By its process where a device has that to say: Android restarts a crashed app within the second, and it runs. One
 * the system holds for its "keeps stopping" keeps its process, dead until the dialog is answered.
 */
const stillThere = async (device: Device, app: string, a: Armed) =>
  device.appPid
    ? (await device.appPid(app)) === a.pid && !(await device.appCrashing?.(app).catch(() => false))
    : device.appRunning(app);

/** What its log says of a stop no frame shows, since the last time it looked. */
async function stallInLog(device: Device, app: string, a: Armed) {
  if (!device.measure.logTellsStalls) return undefined;
  const since = a.logsReadTo;
  const upTo = Date.now() + a.first.offsetMs;
  const logs = await device
    .logs({ app, level: 'info', since, maxLines: 200, timed: true, ...(a.pid && { pid: a.pid }) })
    .catch(() => undefined);
  // a log that was not read is read from there at the next look: a stall in it was passed over without a word
  if (!logs) return undefined;
  a.logsReadTo = upTo;
  const stopped = stallsIn(logs, []).some((x) => x.ms >= FROZEN_FRAME_MS);
  return stopped ? 'a stall of its main thread' : undefined;
}

/**
 * A timeline with no end: it holds the last `seconds` of a device and keeps them when the app crashes or stalls, by the
 * signals the measures read. Opt-in: nothing of it runs until a person asks, and it ends with its session. Its video
 * goes round in segments on this Mac, its frames in the device's own ring, and each ends by itself if this process dies.
 */
export async function startFlight(
  ctx: ServerContext,
  s: Session,
  app: string,
  seconds: number,
  dir: string | undefined,
): Promise<RunningFlight> {
  runnerOnly(s, 'record_session kind: flight');
  const { device } = s;
  const { serial, measure } = device;
  const ended = await mayFly(s, app);
  const folder = flightFolder(serial);
  const clear = () => emptied(folder);
  clear();
  const to = dir ?? tracesDir();
  mkdirSync(to, { recursive: true });
  const segmentSeconds = Math.ceil(seconds / 2);
  const saved: string[] = [];
  let armed: Armed | undefined;
  let busy = false;
  /** What holds the sources now: a stop that came in the middle of a save would find nothing armed, and leave it all on. */
  let working: Promise<unknown> = Promise.resolve();
  let over = false;
  let lastSave = 0;
  /** What an app that went leaves, while the report of why is waited for; and a person's word meanwhile to keep it. */
  let leaving: Promise<string | undefined> | undefined;
  let asked: { at: number; into: string } | undefined;

  const arm = async (): Promise<Armed> => {
    const first = await measureClock(() => device.wallClock());
    if (measure.framesByProbe) await measure.attachProbe(app);
    const frames = await recordFrames(device, app, FRAMES_SECONDS, seconds);
    const { ring, noVideo } = await videoRing(s, folder, segmentSeconds, first.offsetMs);
    const a: Armed = {
      frames,
      ring,
      noVideo,
      first,
      since: Date.now() + first.offsetMs,
      lookedAt: 0,
      logsReadTo: Date.now() + first.offsetMs,
      endLive: () => undefined,
      timers: [],
      renewing: Promise.resolve(),
      pid: undefined,
      samples: [],
    };
    armed = a;
    try {
      a.pid = await device.appPid?.(app);
      a.timers.push(
        setInterval(
          () => void renewFrames(device, app, seconds, a).catch(() => undefined),
          FRAMES_RENEWED_MS,
        ),
      );
      const turning = ring;
      if (turning)
        a.timers.push(
          setInterval(() => void turning.rotate().catch(() => undefined), segmentSeconds * 1_000),
        );
      a.endLive = await (device.liveMetrics ?? measuredLive(device, WATCHED, LOOK_MS)).start(
        (sample) => void watch(a, sample),
        app,
      );
      return a;
    } catch (e) {
      // a flight that did not start has no stop: what is up by now would turn for ever
      await disarm(undefined);
      throw e;
    }
  };

  /**
   * Ends what is armed, and writes a page of it if there is a reason to. A reason still to be known is asked for once
   * everything has ended: what goes round would lose the seconds before a crash to those its report is waited for.
   */
  const disarm = async (
    reason: string | undefined | (() => Promise<string | undefined>),
    into = to,
  ) => {
    const a = armed;
    if (!a) return undefined;
    armed = undefined;
    a.timers.forEach(clearInterval);
    a.endLive();
    const end = Date.now() + a.first.offsetMs;
    await a.renewing;
    const marks = await a.frames.finish();
    if (typeof reason === 'function') await a.ring?.end();
    const why = typeof reason === 'function' ? await reason() : reason;
    if (!why) {
      await dropTrace(marks);
      await a.ring?.drop();
      filming.remove(serial);
      return undefined;
    }
    const where = asked?.into ?? into;
    const page = await pageOf(ctx, s, a, { app, why, marks, end, seconds, folder, to: where });
    clear();
    saved.push(page.file);
    lastSave = Date.now();
    // behind the page: a walk of the traces holds no save of the recorder
    void pruneWhenDue(ctx);
    return page.file;
  };

  /** One at a time, whoever asks: what holds `busy` has the sources in its hands. */
  const alone = async <T>(work: () => Promise<T>) => {
    if (busy || over) return undefined;
    busy = true;
    const running = work();
    working = running.catch(() => undefined);
    try {
      return await running;
    } finally {
      busy = false;
    }
  };

  const keep = async (why: string, into?: string) => {
    try {
      return await disarm(why, into);
    } finally {
      if (!over) await arm();
    }
  };

  /** An app that went: what it held is kept or dropped, by why it went. */
  const gone = async (a: Armed) => {
    leaving = disarm(() =>
      whyGone(
        { device, app, seconds },
        a,
        () => over,
        () => asked?.at,
      ),
    );
    try {
      await leaving;
    } finally {
      leaving = asked = undefined;
    }
  };

  /** What it holds, kept now; of an app that just went, once its report came or a few seconds passed. */
  const save = (into?: string) => {
    if (!leaving) return alone(() => keep(ASKED, into));
    asked ??= { at: Date.now(), into: into ?? to };
    return leaving;
  };

  /** After a crash it waits for the app, at no cost but a look each second. */
  const comeBack = async () => {
    while (!over && !(await device.appRunning(app).catch(() => false))) await sleep(POLL_MS * 2);
    if (!over) await arm();
  };

  const watch = async (a: Armed, sample: LiveSample) => {
    a.samples.push(sample);
    while (a.samples.length > seconds + 2) a.samples.shift();
    // a stream's numbers come each second whatever is asked: what they cost to look at is ours to spare
    if (Date.now() - a.lookedAt < LOOK_MS && !stallOf(sample)) return;
    a.lookedAt = Date.now();
    await alone(async () => {
      if (a !== armed) return;
      if (!(await stillThere(device, app, a))) {
        await gone(a);
        await comeBack();
        return;
      }
      if (saved.length >= MAX_SAVES || Date.now() - lastSave < seconds * 1_000) return;
      const stall = stallOf(sample) ?? (await stallInLog(device, app, a));
      if (!stall) return;
      await sleep(AFTER_MS);
      await keep(stall);
    }).catch(() => undefined); // what a person turned on goes on: a save that failed loses that one
  };

  await arm();
  return {
    seconds,
    saved,
    ...(ended && { ended }),
    save,
    stop: async () => {
      over = true;
      await working;
      await disarm(undefined);
      rmSync(folder, { recursive: true, force: true });
    },
  };
}
