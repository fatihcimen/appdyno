import type { Kind, MarkedSpan, Metric, Span, TimelineRow, Unit } from '@appdyno/perf';
import { busy, inside, type MeasuredSpan, type Watched } from './active.js';

/** A span's kind: `wrap.<its id>.<what>`. */
export const wrapKind = (id: string, what: string): Kind => `wrap.${id}.${what}`;

/**
 * What of a span the gate judges: the app's own time and what its screen did. Never its wall time, which is mostly the
 * runner's, nor the waiting that is the rest of it.
 */
const GATED: [what: string, unit: Unit, read: (s: MeasuredSpan) => number | undefined][] = [
  ['active_ms', 'ms', (s) => s.activeMs],
  ['response_p50_ms', 'ms', (s) => s.response?.p50Ms],
  ['response_p95_ms', 'ms', (s) => s.response?.p95Ms],
  ['frames_p95_ms', 'ms', (s) => s.framesP95Ms],
  ['frozen', 'count', (s) => s.frozen],
  ['memory_kb', 'kb', (s) => s.memoryKb],
];

/**
 * What a wrapped run keeps for the gate: a sample of each number each time a span came. A span closed for it gives none,
 * as its numbers are of a stretch cut short. They are the device's own readings wherever the span's ends were read: this
 * Mac only places the window, to within the span's `withinMs`.
 */
export function spanMetrics(spans: MeasuredSpan[]): Metric[] {
  const held = new Map<Kind, Metric>();
  for (const s of spans.filter((x) => !x.open))
    for (const [what, unit, read] of GATED) {
      const value = read(s);
      if (value === undefined) continue;
      const kind = wrapKind(s.id, what);
      const m = held.get(kind) ?? { kind, unit, samples: [] };
      m.samples.push(value);
      held.set(kind, m);
    }
  return [...held.values()];
}

/** `4.1 s` under a minute, `9m02s` past it. */
export const took = (ms: number) => {
  if (ms < 59_950) return `${(ms / 1_000).toFixed(1)} s`;
  const s = Math.round(ms / 1_000);
  return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`;
};

/**
 * The line an agent reads first: `tests exit 0; 14 spans; app active 2m10s of 9m02s (24 %); 0 crashes; slowest:
 * checkout.pay 4.1 s active`. `run`: the whole run as one span.
 */
export function measureLine(o: {
  exit: number;
  run: MeasuredSpan;
  spans: MeasuredSpan[];
  crashes: number;
}) {
  const { run } = o;
  const active =
    run.activeMs === undefined
      ? `app active: not seen here, ${String(run.absent.active)}`
      : `app active ${took(run.activeMs)} of ${took(run.ms)} (${run.ms ? Math.round((run.activeMs / run.ms) * 100) : 0} %)`;
  // a span closed at the run's end holds whatever came after it: no slowest of anything
  const slowest = o.spans
    .flatMap((s) => (s.activeMs === undefined || s.open ? [] : [{ id: s.id, ms: s.activeMs }]))
    .toSorted((a, b) => b.ms - a.ms)[0];
  return [
    `tests exit ${o.exit}`,
    `${o.spans.length} ${o.spans.length === 1 ? 'span' : 'spans'}`,
    active,
    `${o.crashes} ${o.crashes === 1 ? 'crash' : 'crashes'}`,
    ...(slowest && o.spans.length > 1 ? [`slowest: ${slowest.id} ${took(slowest.ms)} active`] : []),
  ].join('; ');
}

/** The page's rows of a wrapped run: its spans, and the stretches of the run the app was at work in. */
export function spanRows(
  spans: MeasuredSpan[],
  run: MeasuredSpan,
  w: Watched,
): { spans: TimelineRow<MarkedSpan>; busy: TimelineRow<Span> } {
  const working = inside(busy(w), { at: run.at, end: run.at + run.ms });
  return {
    spans: {
      marks: spans.map((s) => ({
        at: s.at,
        ms: s.ms,
        name: s.id,
        ...(s.activeMs !== undefined && { activeMs: s.activeMs }),
        ...(s.open && { open: true }),
      })),
    },
    busy: run.absent.active
      ? { marks: [], absent: run.absent.active }
      : { marks: working.map((b) => ({ at: b.at, ms: b.end - b.at })) },
  };
}
