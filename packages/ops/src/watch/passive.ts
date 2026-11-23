import {
  measureClock,
  measuredLive,
  type ClockReading,
  type CrashReport,
  type Device,
  type FrameMarks,
  type LiveSample,
  type LogsAnswer,
} from '@appdyno/core';
import { ToolError } from '../tool.js';

/** Each crash the run may have had: the system keeps a few, and a run with more has a pattern to see in these. */
const MAX_CRASHES = 20;

/** What a run gave, every time on the device's clock but `samples`, which are this Mac's and moved by `clocks.first`. */
export type PassiveRun = {
  from: number;
  to: number;
  clocks: { first: ClockReading; last: ClockReading };
  /** What an agent's hello would have named the device by. */
  about: { model: string; osVersion: string };
  frames: FrameMarks | { why: string };
  samples: LiveSample[];
  log: LogsAnswer;
  crashes: CrashReport[];
  /** Why the crashes could not be read, where they could not. */
  noCrashes?: string;
};

export type Watching = { stop(): Promise<PassiveRun> };

/**
 * A crash's time as its report says it, by the device's own clock: `2026-11-18 03:11:59.170` on Android (its local time,
 * read in this Mac's zone, as its driver reads it) and `2026-11-18 03:11:59.00 +0300` on iOS. One of no such shape has none.
 */
export function crashTime(at: string): number | undefined {
  const m = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d(?:\.\d+)?)(?:\s*([+-]\d\d):?(\d\d))?/.exec(at);
  if (!m) return undefined;
  const [, day = '', time = '', hours, minutes = '00'] = m;
  const ms = Date.parse(`${day}T${time}${hours ? `${hours}:${minutes}` : ''}`);
  return Number.isNaN(ms) ? undefined : ms;
}

/** Memory moves slowly, and a live window reads it as seldom. */
const MEMORY_EVERY_MS = 5_000;

/**
 * The app's memory every few seconds until the answer is called: by the passive source's own reader where it has one,
 * as Android's `dumpsys meminfo` has the app answer on its own threads, else by the device's measure.
 */
function watchMemory(device: Device, app: string, push: (s: LiveSample) => void) {
  const kb =
    device.passive?.memoryKb ?? (async (a: string) => (await device.measure.memory(a)).value.kb);
  let on = true;
  let timer: NodeJS.Timeout | undefined;
  let reading: Promise<unknown> = Promise.resolve();
  const tick = () => {
    const at = Date.now();
    reading = kb(app)
      .then(
        (k) => push({ at, app, memoryMb: Math.round(k / 1024) }),
        (e: unknown) =>
          push({ at, app, absent: { memoryMb: e instanceof Error ? e.message : String(e) } }),
      )
      .finally(() => {
        if (on) timer = setTimeout(tick, Math.max(0, MEMORY_EVERY_MS - (Date.now() - at)));
      });
  };
  tick();
  return async () => {
    on = false;
    clearTimeout(timer);
    await reading;
  };
}

/**
 * Watches `app` with nothing of this tool's on the device: no agent, no runner, nothing in the app, no claim, and
 * nothing that opens the device. Its frames, its log, its CPU each second and its memory every few, and at the end the
 * crashes since. An app not running yet is watched from when it starts.
 */
export async function watchPassively(device: Device, app: string): Promise<Watching> {
  const { passive } = device;
  if (!passive)
    throw new ToolError(
      `${device.serial} cannot be watched with nothing of this tool's on it: an emulator, an Android phone or a simulator can`,
      'UNSUPPORTED',
    );
  const first = await measureClock(() => passive.wallClock());
  const about = await passive.about();
  const since = Date.now();
  const frames = await passive.frames(app);
  const log = await passive.log(app);
  const samples: LiveSample[] = [];
  // readers that ask the device itself, the app's pid each time: a runner restarts the app
  const endCpu = await measuredLive(device, ['cpuPercent']).start((s) => {
    // what this reader was not asked is the other reader's to say
    const { memoryMb: _, ...absent } = s.absent ?? {};
    samples.push({ ...s, absent });
  }, app);
  const endMemory = watchMemory(device, app, (s) => samples.push(s));
  return {
    stop: async () => {
      const to = Date.now();
      await Promise.all([endCpu(), endMemory()]);
      const [drawn, logged] = await Promise.all([frames.stop(), log.stop()]);
      const last = await measureClock(() => passive.wallClock()).catch(() => first);
      const crashes = await device
        .crashes({ app, since, limit: MAX_CRASHES })
        .then((c) => ({ reports: c.reports }))
        .catch((e: unknown) => ({ reports: [], why: e instanceof Error ? e.message : String(e) }));
      return {
        from: since + first.offsetMs,
        to: to + first.offsetMs,
        clocks: { first, last },
        about,
        frames: drawn,
        samples,
        log: logged,
        crashes: crashes.reports,
        ...('why' in crashes && { noCrashes: crashes.why }),
      };
    },
  };
}
