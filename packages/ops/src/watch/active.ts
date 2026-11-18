import {
  FROZEN_FRAME_MS,
  quantile,
  type FrameMark,
  type FrameMarks,
  type InputMark,
  type LiveSample,
} from '@appdyno/core';
import { SETTLE_DEFAULT } from '@appdyno/protocol';
import type { RunSpan } from './spans.js';

/** From `at` to `end`, on the device's clock. */
export type Stretch = { at: number; end: number };

/** What a run was watched with: frames and input on the device's clock, readings a second on this Mac's. */
export type Watched = {
  /** Frames the app drew: a display link's ticks come while it is still, and would all read as work. */
  frames: FrameMarks | { why: string };
  samples: LiveSample[];
  /** The device's clock minus this Mac's: what puts a reading on the device's. */
  offsetMs: number;
};

/**
 * A span with its numbers, its `ms` being its wall time: mostly the runner's. None is ever a zero for something not
 * seen: `absent` says why it is not there.
 */
export type MeasuredSpan = RunSpan & {
  /** The app at work: drawing, or on the CPU. */
  activeMs?: number;
  /** The rest: the app still while the runner waited, polled or talked to its driver. */
  waitingMs?: number;
  /** From the end of each input that moved the screen to the end of the frames it set off. */
  response?: { p50Ms: number; p95Ms: number; n: number };
  framesP95Ms?: number;
  frozen?: number;
  /** The most the app held in a reading inside the span. */
  memoryKb?: number;
  absent: Partial<Record<'active' | 'response' | 'frames' | 'frozen' | 'memory', string>>;
};

/** Over this share of one core the app is at work, whether or not it draws. */
const BUSY_CPU_PERCENT = 10;
/** A reading is taken somewhere in the second it stands for. */
const SAMPLE_MS = 1_000;
/** Frames closer than this are one stretch of work: past the settle's quiet window, the screen held still. */
const BURST_GAP_MS = SETTLE_DEFAULT.quietMs;

/** Stretches that overlap, or are less than `gapMs` apart, as one; in order. */
function joined(xs: Stretch[], gapMs = 0): Stretch[] {
  const out: Stretch[] = [];
  for (const x of xs.toSorted((a, b) => a.at - b.at)) {
    const last = out.at(-1);
    if (last && (x.at <= last.end || x.at - last.end < gapMs)) last.end = Math.max(last.end, x.end);
    else out.push({ ...x });
  }
  return out;
}

/** Frames that follow each other closer than the quiet window, as one burst of the app's work. */
export const bursts = (frames: FrameMark[]) =>
  joined(
    frames.map((f) => ({ at: f.at, end: f.at + f.ms })),
    BURST_GAP_MS,
  );

/** The stretches the app was at work, over the whole run: its frame bursts, and the seconds it used the CPU. */
export function busy(w: Watched): Stretch[] {
  const drawn = 'why' in w.frames ? [] : bursts(w.frames.frames);
  const computing = w.samples.flatMap((s) =>
    (s.cpuPercent ?? 0) > BUSY_CPU_PERCENT
      ? [{ at: s.at + w.offsetMs, end: s.at + w.offsetMs + SAMPLE_MS }]
      : [],
  );
  return joined([...drawn, ...computing]);
}

/** The parts of `xs` within `s`. */
export const inside = (xs: Stretch[], s: Stretch) =>
  xs.flatMap((x) => {
    const at = Math.max(x.at, s.at);
    const end = Math.min(x.end, s.end);
    return end > at ? [{ at, end }] : [];
  });

const length = (xs: Stretch[]) => xs.reduce((sum, x) => sum + x.end - x.at, 0);

/** Each input's response: from its end, as a swipe's own length is the person's, to the end of the burst it set off. */
function responses(input: InputMark[], drawn: Stretch[]) {
  return input.flatMap((i) => {
    const end = i.at + i.ms;
    const burst = drawn.find((b) => b.end > end && b.at <= end + BURST_GAP_MS);
    return burst ? [burst.end - end] : [];
  });
}

/** Why the run never had a reading of `field`: one it had elsewhere says nothing of why a span had none. */
const reason = (w: Watched, field: 'cpuPercent' | 'memoryMb') =>
  w.samples.some((s) => s[field] !== undefined)
    ? undefined
    : w.samples.findLast((s) => s.absent?.[field])?.absent?.[field];

function responseOf(marks: FrameMarks | undefined, drawn: Stretch[], s: Stretch) {
  if (!marks) return { why: 'no frames' };
  if (!marks.input) return { why: 'this device does not say what reached the app' };
  const input = marks.input.filter((i) => i.at >= s.at && i.at < s.end);
  if (input.length === 0) return { why: 'no input reached the app in this span' };
  const ms = responses(input, drawn);
  if (ms.length === 0) return { why: 'nothing that reached the app moved the screen' };
  const at = (q: number) => Math.round(quantile(ms, q));
  return { p50Ms: at(0.5), p95Ms: at(0.95), n: ms.length };
}

/** What each span comes to, from what the run was watched with. */
export function measureSpans(spans: RunSpan[], w: Watched): MeasuredSpan[] {
  const marks = 'why' in w.frames ? undefined : w.frames;
  const noFrames = 'why' in w.frames ? w.frames.why : undefined;
  const drawn = marks ? bursts(marks.frames) : [];
  const working = busy(w);
  return spans.map((span) => {
    const s = { at: span.at, end: span.at + span.ms };
    const absent: MeasuredSpan['absent'] = {};
    const out: MeasuredSpan = { ...span, absent };
    // a reading stands for its second, as in `busy`: a span shorter than one still has the one it fell in
    const readings = w.samples.filter((r) => {
      const at = r.at + w.offsetMs;
      return at < s.end && at + SAMPLE_MS > s.at;
    });
    if (marks || readings.some((r) => r.cpuPercent !== undefined)) {
      out.activeMs = Math.round(length(inside(working, s)));
      out.waitingMs = Math.round(span.ms) - out.activeMs;
    } else
      absent.active = `no frames (${String(noFrames)}) and no CPU reading (${reason(w, 'cpuPercent') ?? 'none in this span'})`;
    const times = (marks?.frames ?? []).flatMap((f) =>
      f.at >= s.at && f.at < s.end ? [f.ms] : [],
    );
    // a span the app drew nothing in froze nothing, and has no slowest frames
    if (marks?.untimed) absent.frozen = marks.untimed;
    else if (marks) out.frozen = times.filter((ms) => ms >= FROZEN_FRAME_MS).length;
    if (times.length) out.framesP95Ms = Math.round(quantile(times, 0.95));
    else absent.frames = noFrames ?? 'no frame in this span';
    const response = responseOf(marks, drawn, s);
    if ('why' in response) absent.response = response.why;
    else out.response = response;
    const memory = readings.flatMap((r) => (r.memoryMb === undefined ? [] : [r.memoryMb]));
    if (memory.length) out.memoryKb = Math.max(...memory) * 1024;
    else absent.memory = reason(w, 'memoryMb') ?? 'no memory reading in this span';
    return out;
  });
}
