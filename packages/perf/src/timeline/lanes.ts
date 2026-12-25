import { esc } from '@appdyno/core';
import { withDigits } from '../dashboard/format.js';
import { chip } from '../dashboard/marks.js';
import type { MarkedSpan, RequestSpan, Span, Timeline, TimelineRow } from './model.js';

/** A plot's own units: it stretches to the page, and what is drawn in it does not care how wide that is. */
const WIDTH = 1000;
const HEIGHT = 44;
/** A frame this long reaches the top of its lane: above it a frame is a frame that stopped the screen. */
const TALLEST_FRAME_MS = 100;
const MIN_MARK = 1.5;

const tenth = (n: number) => Math.round(n * 10) / 10;

type Plot = { x: (at: number) => number; w: (ms: number) => number };

const plotOf = (t: Timeline): Plot => {
  const k = WIDTH / Math.max(t.to - t.from, 1);
  return { x: (at) => tenth((at - t.from) * k), w: (ms) => Math.max(tenth(ms * k), MIN_MARK) };
};

const svg = (label: string, body: string) =>
  `<svg class="plot" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" role="img" aria-label="${esc(label)}">${body}</svg>`;

const span = (p: Plot, m: Span, cls: string, y = 8, h = HEIGHT - 16, title?: string) =>
  `<rect class="${cls}" x="${p.x(m.at)}" y="${y}" width="${p.w(m.ms)}" height="${h}">${title ? `<title>${esc(title)}</title>` : ''}</rect>`;

/** A polyline of a row of readings. */
const line = <T extends { at: number }>(
  p: Plot,
  marks: T[],
  value: (m: T) => number,
  cls: string,
) => {
  const top = Math.max(...marks.map(value), 1);
  const points = marks.map(
    (m) => `${p.x(m.at)},${tenth(HEIGHT - 4 - (value(m) / top) * (HEIGHT - 8))}`,
  );
  return `<polyline class="${cls}" points="${points.join(' ')}"/>`;
};

/** Thousands of frames as one path, and the late ones on their own, so that a long run stays a small file. */
function frames(t: Timeline, p: Plot) {
  const height = (ms: number) => tenth(Math.min(ms / TALLEST_FRAME_MS, 1) * (HEIGHT - 4));
  const onTime = t.frames.marks.filter((f) => !f.late);
  const path = onTime.map((f) => `M${p.x(f.at)} ${HEIGHT}v-${height(f.ms)}`).join('');
  const late = t.frames.marks
    .filter((f) => f.late)
    .map((f) => {
      const h = Math.max(height(f.ms), 6);
      return span(p, f, 'late', HEIGHT - h, h, `${f.ms} ms, late`);
    });
  return `<path class="frame" d="${path}"/>${late.join('')}`;
}

/** A lane: its name, and the plot or why it has none. */
function lane<T>(name: string, row: TimelineRow<T>, plot: () => string, info?: string) {
  const body = row.absent
    ? `<div class="absent">${chip('no', row.absent)}</div>`
    : row.marks.length === 0
      ? `<div class="absent">${chip('no', row.note ?? 'nothing in this stretch')}</div>`
      : svg(name, plot());
  const note = !row.absent && row.marks.length > 0 && row.note ? ` title="${esc(row.note)}"` : '';
  return `<div class="lane"${note}><div class="name">${esc(name)}${info ? `<span class="m">${esc(info)}</span>` : ''}</div><div class="track">${body}</div></div>`;
}

const seconds = (ms: number) => `${withDigits(ms / 1_000, 1)} s`;

const spanTitle = (m: MarkedSpan) =>
  `${m.name}: ${seconds(m.ms)}${m.activeMs === undefined ? '' : `, the app at work ${seconds(m.activeMs)} of it`}${m.open ? ', closed for it: it had no end of its own' : ''}`;

/** A wrapped run's spans, a few rows deep as they nest, and the stretches its app was at work. */
function spanLanes(t: Timeline, p: Plot) {
  const { spans, busy, crashes } = t;
  return [
    ...(crashes
      ? [
          lane('Crashes', crashes, () =>
            crashes.marks.map((m) => span(p, m, 'late', 4, HEIGHT - 8, m.name)).join(''),
          ),
        ]
      : []),
    ...(spans
      ? [
          lane('Spans', spans, () =>
            spans.marks
              .map((m, i) =>
                span(p, m, m.open ? 'tick' : 'step', 4 + (i % 3) * 12, 10, spanTitle(m)),
              )
              .join(''),
          ),
        ]
      : []),
    ...(busy
      ? [
          lane(
            'App at work',
            busy,
            () => busy.marks.map((m) => span(p, m, 'touch')).join(''),
            'the rest: waiting',
          ),
        ]
      : []),
  ];
}

/** What began a request: a step, by its call or after it, as time tells it; the app's own timer; or nothing known. */
function beganBy(t: Timeline, r: RequestSpan) {
  if (r.every) return `, ${r.every}, by no step`;
  const step = r.step === undefined ? undefined : t.steps.marks[r.step];
  if (r.step === undefined || !step) return '';
  return `, ${r.at > step.at + step.ms ? 'after' : 'by'} step ${r.step + 1}: ${step.name}`;
}

/** A request as its mark is titled: its id, what it asked, how it ended, and what began it. */
const requestTitle = (t: Timeline, r: RequestSpan) =>
  `${r.id === undefined ? '' : `${r.id} `}${r.name}${r.status ? ` ${r.status}` : ''}${beganBy(t, r)}`;

/** Requests in the rows of a lane, four deep, as they overlap: `row` says which. */
const requestMarks = (
  t: Timeline,
  p: Plot,
  marks: RequestSpan[],
  cls: string,
  row = (_: RequestSpan, i: number) => i,
) =>
  marks
    .map((r, i) =>
      span(
        p,
        { at: r.at, ms: r.ms ?? 0 },
        r.failed ? 'late' : cls,
        4 + (row(r, i) % 4) * 9,
        7,
        requestTitle(t, r),
      ),
    )
    .join('');

/** Every row of the page, on one scale. Click anywhere on a plot to go to that moment. */
export function lanes(t: Timeline) {
  const p = plotOf(t);
  const log = t.logs.marks;
  const [timed, asked] = [true, false].map((on) =>
    t.network.marks.filter((r) => (r.every !== undefined) === on),
  ) as [RequestSpan[], RequestSpan[]];
  const polled = [...new Set(timed.map((r) => r.name))];
  const spoken = log.flatMap(({ at, level }) => (level ? [{ at, level }] : []));
  return [
    ...spanLanes(t, p),
    lane('Touches', t.touches, () => t.touches.marks.map((m) => span(p, m, 'touch')).join('')),
    lane('Steps', t.steps, () =>
      [
        ...t.steps.marks.map((m) => span(p, m, m.ok ? 'step' : 'late', 8, HEIGHT - 16, m.name)),
        // each request on the row of the step whose action began it, where it began
        ...t.network.marks.flatMap((r) =>
          r.step === undefined
            ? []
            : [span(p, { at: r.at, ms: 0 }, r.failed ? 'late' : 'tick', 1, 6, requestTitle(t, r))],
        ),
      ].join(''),
    ),
    lane('Frames', t.frames, () => frames(t, p), 'height: its length, to 100 ms'),
    lane('Stalls', t.stalls, () => t.stalls.marks.map((m) => span(p, m, 'late')).join('')),
    lane('Requests', { ...t.network, marks: asked }, () => requestMarks(t, p, asked, 'step')),
    ...(timed.length > 0
      ? [
          lane(
            'Background',
            { marks: timed },
            // each address on a row of its own, which shows its beat
            () => requestMarks(t, p, timed, 'timed', (r) => polled.indexOf(r.name)),
            'on a timer',
          ),
        ]
      : []),
    lane(
      'Traffic',
      t.traffic,
      () => line(p, t.traffic.marks, (m) => m.inKbps + m.outKbps, 'line'),
      'in and out',
    ),
    lane('Log', t.logs, () =>
      [
        ...log
          .filter((l) => !l.level)
          .map((l) => span(p, { at: l.at, ms: 0 }, 'tick', 12, HEIGHT - 24)),
        ...spoken.map((l) => span(p, { at: l.at, ms: 0 }, l.level, 4, HEIGHT - 8)),
      ].join(''),
    ),
    lane('Memory', t.memory, () => line(p, t.memory.marks, (m) => m.mb, 'line')),
  ].join('');
}
