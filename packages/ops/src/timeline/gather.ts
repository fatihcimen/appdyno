import {
  must,
  refreshMsOf,
  stopsInLog,
  type ClockReading,
  type FrameMarks,
  type LiveSample,
  type LogsAnswer,
  type NetworkEntry,
} from '@appdyno/core';
import type {
  ClockSource,
  LogLine,
  RequestSpan,
  StallSpan,
  StepSpan,
  Timeline,
  TimelineRow,
  VideoFacts,
} from '@appdyno/perf';
import { everyOf, startOf, stepOfAction, type Tie, type Timed } from '../network-ties.js';

/** A frame is in the video by about the next refresh: 1 to 18 ms on an emulator, 36 at host load 50, 8 to 14 on a Xiaomi, 10 to 20 on a Samsung. */
export const STAMPED_VIDEO_MS = 40;
/** A log line's time is printed to the ms; a trace's is its own clock's, a step past it. */
const PRINTED_MS = 1;
/** A reading is taken somewhere in the second it stands for. */
const SAMPLE_MS = 1_000;

const ON_DEVICE = 'the device';
const ON_MAC = 'this Mac';

/** What a run brought back, each by the clock it was read on. */
export type Gathered = {
  title: string;
  reason?: string;
  written: string;
  /** On the device's clock, as everything on the page is. */
  from: number;
  to: number;
  clocks: { first: ClockReading; last: ClockReading };
  frames: FrameMarks | { why: string };
  /** `by`: how it was put on the clock, in words: an estimate says it is one. */
  video?: { facts: VideoFacts; withinMs: number; by: string };
  noVideo?: string;
  samples: LiveSample[];
  logs: LogsAnswer;
  /**
   * Why no request can be listed, none when a capture ran; the actions that began them, where known; and those that
   * came at regular intervals.
   */
  requests: {
    entries: NetworkEntry[];
    why?: string;
    ties?: readonly Tie[];
    timed?: readonly Timed[];
  };
  steps: { began: number; at: number; op: string; ok: boolean }[];
  /** Hides what is known to be secret, in anything from a device. */
  clean: (text: string) => string;
  /** A person asked for whole URLs. */
  full?: boolean;
};

/** A request by what it is called: no query, which is where a token rides, unless a person asked for it. */
export function requestName(e: NetworkEntry, clean: (s: string) => string, full = false) {
  const method = e.method ?? 'GET';
  if (!e.url) return `${e.direction ?? ''} ${e.host ?? ''}`.trim();
  if (full) return clean(`${method} ${e.url}`);
  try {
    const { host, pathname } = new URL(e.url);
    return clean(`${method} ${host}${pathname}`);
  } catch {
    // what is not a URL has no parts to keep apart: its start is all that can be said to be a name
    return clean(`${method} ${must(e.url.split(/[?#]/)[0], 'its start')}`);
  }
}

/** Each stop of the main thread its log tells of. What a long frame already shows is left out: one stop is one row. */
export function stallsIn(logs: LogsAnswer, frames: FrameMarks['frames']): StallSpan[] {
  const refresh = refreshMsOf(frames.map((f) => f.at));
  return stopsInLog(logs.lines, (i) => logs.marks?.[i]?.at, refresh).flatMap((stop) => {
    const shown = frames.some(
      (f) => f.ms >= stop.ms / 2 && f.at < stop.at + stop.ms && f.at + f.ms > stop.at,
    );
    return shown ? [] : [{ ...stop, how: 'Skipped frames in its log' }];
  });
}

const inStretch = (at: number, g: Gathered) => at >= g.from && at <= g.to;

/** What the samples say of one measure: its marks, or why a device had none. */
function readings<T>(
  g: Gathered,
  field: keyof NonNullable<LiveSample['absent']>,
  make: (s: LiveSample, at: number) => T | undefined,
): TimelineRow<T> {
  const offset = g.clocks.first.offsetMs;
  const marks = g.samples.flatMap((s) => {
    const m = inStretch(s.at + offset, g) ? make(s, s.at + offset) : undefined;
    return m === undefined ? [] : [m];
  });
  const absent = g.samples.findLast((s) => s.absent?.[field])?.absent?.[field];
  return marks.length === 0 && absent ? { marks, absent } : { marks };
}

function clockSources(g: Gathered, frames: FrameMarks | undefined): ClockSource[] {
  const mac = g.clocks.first.boundMs + Math.abs(g.clocks.last.offsetMs - g.clocks.first.offsetMs);
  const moved = 'the offset measured';
  return [
    ...(g.video
      ? [
          {
            row: 'Video',
            readOn: ON_DEVICE,
            by: g.video.by,
            withinMs: g.video.withinMs,
          },
        ]
      : []),
    ...(frames?.frames.length
      ? [
          {
            row: 'Frames',
            readOn: ON_DEVICE,
            by: frames.placed?.by ?? 'their trace',
            withinMs: frames.placed?.withinMs ?? PRINTED_MS,
          },
        ]
      : []),
    ...(frames?.input?.length
      ? [{ row: 'Touches', readOn: ON_DEVICE, by: 'their trace', withinMs: PRINTED_MS }]
      : []),
    ...(g.logs.marks?.length
      ? [{ row: 'Log', readOn: ON_DEVICE, by: 'the time on each line', withinMs: PRINTED_MS }]
      : []),
    ...(g.steps.length ? [{ row: 'Steps', readOn: ON_MAC, by: moved, withinMs: mac }] : []),
    ...(g.requests.entries.length
      ? [{ row: 'Requests', readOn: ON_MAC, by: moved, withinMs: mac }]
      : []),
    ...(g.samples.length
      ? [{ row: 'Memory, traffic', readOn: ON_MAC, by: moved, withinMs: mac + SAMPLE_MS }]
      : []),
  ];
}

export const NO_REQUESTS =
  'no capture ran: `capture_network start` before a timeline lists them here';

/** All of it on one clock, as the page takes it. */
export function assemble(g: Gathered): Timeline {
  const { first, last } = g.clocks;
  const offset = first.offsetMs;
  const marks = 'why' in g.frames ? undefined : g.frames;
  const frames = (marks?.frames ?? []).filter((f) => inStretch(f.at, g));
  const logs: LogLine[] = g.logs.lines.flatMap((line, i) => {
    const mark = g.logs.marks?.[i];
    if (!mark || !inStretch(mark.at, g)) return [];
    return [{ at: mark.at, text: g.clean(line), ...(mark.level && { level: mark.level }) }];
  });
  const steps: StepSpan[] = g.steps.map((s) => ({
    at: s.began + offset,
    ms: s.at - s.began,
    name: s.op,
    ok: s.ok,
  }));
  // each request under the step whose action began it: that action began while the step's call ran
  const began = new Map(g.requests.ties?.flatMap((t) => t.requests.map((r) => [r.id, t.at])));
  const stepOf = (id: number | undefined) => {
    const at = id === undefined ? undefined : began.get(id);
    const i = at === undefined ? -1 : stepOfAction(g.steps, at);
    return i < 0 ? undefined : i;
  };
  const beats = new Map(
    g.requests.timed?.flatMap((t) => t.ids.map((id) => [id, everyOf(t.everyMs)])),
  );
  const requests: RequestSpan[] = g.requests.entries.flatMap((e) => {
    if (!e.at) return [];
    const step = stepOf(e.id);
    const every = e.id === undefined ? undefined : beats.get(e.id);
    return [
      {
        at: startOf(e) + offset,
        ...(e.ms !== undefined && { ms: e.ms }),
        name: requestName(e, g.clean, g.full),
        ...(e.status !== undefined && { status: e.status }),
        ...(e.error && { failed: true }),
        ...(e.id !== undefined && { id: e.id }),
        ...(step !== undefined && { step }),
        ...(every && { every }),
      },
    ];
  });
  const stalls = stallsIn(g.logs, frames).filter((s) => inStretch(s.at + s.ms, g));
  const none = marks ? undefined : (g.frames as { why: string }).why;
  return {
    title: g.title,
    ...(g.reason && { reason: g.clean(g.reason) }),
    written: g.written,
    from: g.from,
    to: g.to,
    clock: {
      offsetMs: offset,
      boundMs: first.boundMs,
      driftMs: Math.round((last.offsetMs - offset) * 10) / 10,
      sources: clockSources(g, marks),
    },
    ...(g.video && { video: g.video.facts }),
    ...(g.noVideo && { noVideo: g.noVideo }),
    frames: {
      marks: frames,
      ...(none && { absent: none }),
      ...(marks?.limits && { note: marks.limits }),
    },
    stalls: { marks: stalls },
    touches: {
      marks: (marks?.input ?? []).filter((m) => inStretch(m.at, g)),
      ...(!marks?.input && {
        absent: 'this device does not say what reached the app: Steps are what this tool sent',
      }),
    },
    steps: { marks: steps },
    network: {
      marks: requests,
      ...(g.requests.why
        ? { absent: g.requests.why }
        : { note: g.full ? 'whole URLs, as asked' : 'method, host and path, no query' }),
    },
    traffic: readings(g, 'networkInKbps', (s, at) =>
      s.networkInKbps === undefined
        ? undefined
        : { at, inKbps: s.networkInKbps, outKbps: s.networkOutKbps ?? 0 },
    ),
    logs: {
      marks: logs,
      ...(g.logs.lines.length === 0 && g.logs.note && { absent: g.logs.note }),
    },
    memory: readings(g, 'memoryMb', (s, at) =>
      s.memoryMb === undefined ? undefined : { at, mb: s.memoryMb },
    ),
  };
}
