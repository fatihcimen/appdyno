import { must } from './must.js';

export type FrameSummary = {
  totalFrames: number;
  jankyFrames: number;
  jankyPercent: number;
  p50Ms?: number;
  p90Ms?: number;
  p95Ms?: number;
  p99Ms?: number;
  slowUiThread?: number;
  deadlineMissed?: number;
  /** Frames of FROZEN_FRAME_MS or longer. */
  frozenFrames: number;
  /** The longest hitch, where the source counts hitches. */
  worstHitchMs?: number;
  fewFrames: boolean;
  /** What the numbers can and cannot see, where the source has limits (the simulator's frame probe). */
  limits?: string;
  /** The main thread's stalls, where the source sees them. */
  stalls?: { count: number; worstMs: number; totalMs: number };
  /** The session's frames by length, where the platform keeps a histogram: what Android vitals judges. */
  histogram?: FrameHistogram;
};

export type FrameHistogram = {
  frames: number;
  /** A bucket holds a whole millisecond and those above it: 16 ms is left out, so this is the least it can be. */
  over16: number;
  over700: number;
  /** The frames there were, where rows were read for each: a summary may count each one twice, and `over16` stays its. */
  rowFrames?: number;
};

export type FrameStats = FrameSummary & {
  /** From the per-frame rows (the last ~120 frames). */
  frames?: {
    count: number;
    slow: number;
    slowPercent: number;
    p50Ms: number;
    p95Ms: number;
    worstMs: number;
    /** The worst second: the one-second window of frames with the most slow frames. */
    worstWindow?: { frames: number; slow: number; avgMs: number };
    /** The newest frame's vsync, on the device's clock in ns: where a reader that resets nothing goes on from. */
    newestNs?: number;
  };
  /** Rows left out of `frames` as their times cannot be real: a frame said to end after it was read. */
  badRows?: number;
  /**
   * The frames the app presented on a surface of its own while they were counted, as a Flutter app or a game draws past
   * the View toolkit, which counts none of them: on a device that reads its surfaces.
   */
  surface?: SurfaceFrames;
};

/** Where a frame's main thread went: what it waited for, or that it was at work. */
export type FrameCause = 'lock' | 'binder' | 'gc' | 'busy' | 'starved' | 'io' | 'sleeping';

/** Why the frames that missed did, longest first; `top` only where one clears a floor, else it is unexplained. */
export type SlowFrameCauses = {
  slowFrames: number;
  causes: {
    cause: FrameCause;
    msPerFrame: number;
    /** Percent of the main thread's time in those frames. */
    share: number;
    frames: number;
    detail?: string;
  }[];
  top?: FrameCause;
};

const CAUSE_WORDS: Record<FrameCause, string> = {
  lock: 'waiting for a monitor lock',
  binder: 'in binder calls',
  gc: 'waiting for the garbage collector',
  busy: 'at work on the main thread',
  starved: 'waiting for a CPU',
  io: 'blocked in the kernel, as on disk',
  sleeping: 'asleep, with nothing named holding it',
};

/** One cause of slow frames in words: what a trace answers and what the gate's answer says. */
export const frameCauseText = (x: SlowFrameCauses['causes'][number]) =>
  `${CAUSE_WORDS[x.cause]}, ${x.msPerFrame} ms a frame (${x.share} %)${x.detail ? `: ${x.detail}` : ''}`;

export type FrameTimeline = {
  frames: number;
  /** Frames with any jank type (on an emulator nearly all: its display's prediction errors). */
  janky: number;
  jankyPercent: number;
  appDeadlineMissed: number;
  /** Frames of FROZEN_FRAME_MS or longer. */
  frozen: number;
  /** Frames late for the app's own timing alone: "App Resynced Jitter" without "App Deadline Missed". */
  appResynced?: number;
  /** The app's own share: frames whose type says the app was at fault (deadline missed, resynced). */
  appJankPercent: number;
  bufferStuffing: number;
  surfaceFlinger: number;
  p50Ms: number;
  p95Ms: number;
  worstMs: number;
  /** `android_frame_stats`, where the trace has doFrame and DrawFrame slices. */
  stats?: { frames: number; overrunP95Ms: number; overrunWorstMs: number; cpuP95Ms?: number };
  /** Why the frames that missed did, where the trace can say. */
  causes?: SlowFrameCauses;
  /** The kept trace. */
  tracePath?: string;
  /** The longest hold of the main thread its log told of, which may be in no frame here. */
  heldMs?: number;
};

/** The simulator's frame probe over a window (main-thread pacing, on the Mac's speed). */
export type ProbeSummary = {
  durationMs: number;
  frames: number;
  /** Intervals over 1.5 vsync. */
  missed: number;
  missedPercent: number;
  p50Ms: number;
  p95Ms: number;
  worstMs: number;
  /** Intervals of FROZEN_FRAME_MS or longer. */
  frozen: number;
  /** Intervals over 100 ms. */
  stalls: { count: number; worstMs: number; totalMs: number };
  /** When the app last finished handling a touch, as ms before the window's end. */
  lastInputMsAgo?: number;
  limits: string;
};

export type HitchSummary = {
  durationMs: number;
  /** Frames the display showed (all surfaces). */
  frames: number;
  /** A frame's time on the screen, of those drawn: a steady low rate has no hitch to count. */
  p95Ms?: number;
  /** The app's hitches (system ones left out). */
  hitches: number;
  hitchMs: number;
  worstMs: number;
  /** The screen stood still for FROZEN_FRAME_MS or longer: a hitch, or a hang of the main thread, of that length. */
  frozen: number;
  /** The main thread's hangs in the same recording. */
  stalls: { count: number; worstMs: number; totalMs: number };
  /** Hitch time per second of recording (Apple's hitch ratio, ms/s). */
  hitchRatio: number;
  causes: Record<string, number>;
};

/** One frame on the device's clock: from `at`, in ms since the epoch, for `ms`. `late`: the platform calls it the app's fault. */
export type FrameMark = { at: number; ms: number; late?: boolean };

/** A touch or a key as it reached the app, whoever made it: a span, as a swipe is many events. */
export type InputMark = { at: number; ms: number };

/** Every frame of a stretch of time, each where it was on the device's clock: what a timeline is drawn from. */
export type FrameMarks = {
  frames: FrameMark[];
  /** None where the source cannot see them, which is no evidence that nothing was touched. */
  input?: InputMark[];
  /** What these frames can and cannot see, where a source has limits. */
  limits?: string;
  /** How they came to the clock, where that is no clock of the device's own, and how far that was found to hold. */
  placed?: { by: string; withinMs: number };
  /**
   * Why a frame's own length is not seen here, only when the screen changed: a frame's `ms` is then the time to the
   * next change, and a frozen frame cannot be told from a screen held still.
   */
  untimed?: string;
  tracePath?: string;
};

/** Android's Choreographer, in the app's own log, as a main thread comes back late to a frame that was due. */
const SKIPPED_FRAMES = /Skipped (\d+) frames!/;
/** How long a refresh can be for what follows to mean anything: 240 Hz, and 30 Hz at its slowest. */
const REFRESH_MS = { least: 4, most: 34, otherwise: 1_000 / 60 };

/**
 * A refresh on this device, by when its frames came: the middle gap between frames a refresh apart, where most such gaps
 * agree on it. A few frames scattered round a launch tell nothing: 11 on a 60 Hz emulator, 7 to 26 ms apart, read as
 * 25.5 ms, and a hold of 90 frames skipped as 2.3 s.
 */
export function refreshMsOf(times: number[]) {
  const gaps = times
    .slice(1)
    .map((t, i) => t - must(times[i], 'a time'))
    .filter((g) => g >= REFRESH_MS.least && g <= REFRESH_MS.most)
    .sort((a, b) => a - b);
  const usual = gaps[gaps.length >> 1] ?? 0;
  const agree = gaps.filter((g) => Math.abs(g - usual) <= usual / 10).length;
  return agree >= Math.max(2, gaps.length / 2) ? usual : REFRESH_MS.otherwise;
}

/**
 * Each stop of a main thread a log tells of, ending at its line. A hold while the render thread goes on animating draws
 * no long frame in Perfetto's timeline, and on an emulator none in `gfxinfo` either: this line is all there is of it.
 * It comes only past 30 frames skipped.
 */
export function stopsInLog(
  lines: string[],
  at: (i: number) => number | undefined,
  refreshMs: number,
) {
  return lines.flatMap((line, i) => {
    const skipped = SKIPPED_FRAMES.exec(line)?.[1];
    const end = at(i);
    if (!skipped || end === undefined) return [];
    const ms = Number(skipped) * refreshMs;
    return [{ at: end - ms, ms }];
  });
}

/** A surface's frames as SurfaceFlinger presented them: what a game or an engine draws, which `gfxinfo` never sees. */
export type SurfaceFrames = {
  /** Empty, with no frames, when the app shows no surface. */
  layer: string;
  refreshMs: number;
  frames: number;
  fps: number;
  p50Ms: number;
  p95Ms: number;
  worstMs: number;
  /** Frames not presented less than 34 and 50 ms after the last: Play's two bars for a game's session. */
  slow34Percent: number;
  slow50Percent: number;
  /** A surface left alone keeps its old frames: false when no new one came as it was read. */
  drawing: boolean;
};
