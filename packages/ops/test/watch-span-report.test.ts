import {
  addToBaseline,
  isKind,
  keyName,
  outcomeOf,
  reasonsOf,
  recordsOf,
  reportKey,
  type Baseline,
  type PerfRecord,
} from '@appdyno/perf';
import { describe, expect, it } from 'vitest';
import type { MeasuredSpan, Watched } from '../src/watch/active.js';
import { measureLine, spanMetrics, spanRows, took } from '../src/watch/span-report.js';

const T = 1_795_000_000_000;

const measured = (
  id: string,
  activeMs: number,
  over: Partial<MeasuredSpan> = {},
): MeasuredSpan => ({
  id,
  at: T,
  ms: 9_000,
  withinMs: 1,
  by: 'log',
  activeMs,
  waitingMs: 9_000 - activeMs,
  framesP95Ms: 18,
  frozen: 0,
  memoryKb: 150 * 1024,
  absent: { response: 'no input reached the app in this span' },
  ...over,
});

const KEY = {
  app: 'dev.app',
  scenario: 'checkout-suite',
  deviceClass: 'ios-virtual-iPhone_17_Pro-26',
};

/** A wrapped run kept, as a measure keeps one: a span that came five times, each its own sample. */
const keptRun = (name: string, active: number[], minute = 0) =>
  recordsOf(
    {
      run: name,
      app: KEY.app,
      scenario: KEY.scenario,
      source: 'measure',
      raw: '',
      device: { serial: 'S', platform: 'ios', model: 'iPhone 17 Pro', os: '26.5', virtual: true },
      build: 'release',
      load: { host: [2, 2, 2], hostCpus: 14 },
      tool: 'measure',
      at: `2026-11-17T20:${String(minute).padStart(2, '0')}:00.000Z`,
    },
    spanMetrics(active.map((ms) => measured('checkout.pay', ms))),
  );

const baseline = [
  [400, 410, 395, 405, 398],
  [402, 396, 408, 401, 399],
  [399, 404, 397, 403, 400],
].reduce<Baseline | undefined>(
  (b, active, i) => addToBaseline(KEY, b, keptRun(`base-${i}`, active, i)),
  undefined,
);

const judge = (run: PerfRecord[]) => reportKey(KEY, [run], baseline, []);

describe("a span's numbers for the gate", () => {
  it("are the app's own time and what its screen did, never its wall time nor its waiting", () => {
    const kinds = spanMetrics([measured('checkout.pay', 1_200)]).map((m) => m.kind);
    expect(kinds).toEqual([
      'wrap.checkout.pay.active_ms',
      'wrap.checkout.pay.frames_p95_ms',
      'wrap.checkout.pay.frozen',
      'wrap.checkout.pay.memory_kb',
    ]);
    for (const kind of kinds) {
      expect(isKind(kind)).toBe(true);
      // a kind is kept under its own name: a key would otherwise read two spans as one
      expect(keyName(kind)).toBe(kind);
    }
  });

  it('are a sample each time a span came, and none of a span closed for it', () => {
    const [active] = spanMetrics([
      measured('a', 100),
      measured('a', 120),
      measured('a', 9_000, { open: 'no end was written: closed at the end of the run' }),
    ]);
    expect(active).toEqual({ kind: 'wrap.a.active_ms', unit: 'ms', samples: [100, 120] });
    expect(spanMetrics([measured('b', 5, { open: 'cut short' })])).toEqual([]);
  });

  it('come to exactly one outcome, and the gate names the span it judged', () => {
    const same = judge(keptRun('same', [401, 399, 404, 396, 400]));
    const slower = judge(keptRun('slower', [640, 655, 630, 648, 660]));
    const once = judge(keptRun('once', [650]));
    expect([same, slower, once].map(outcomeOf)).toEqual(['pass', 'regression', 'inconclusive']);
    expect(reasonsOf([slower])[0]).toMatch(
      /^regression wrap\.checkout\.pay\.active_ms in dev\.app checkout-suite/,
    );
    // one go of a span the runner ran once is no sample to call a change on
    expect(reasonsOf([once])[0]).toMatch(
      /^few-samples wrap\.checkout\.pay\.active_ms .*1 against 15 samples/,
    );
  });
});

describe('the line an agent reads first', () => {
  it("says the command's exit, the spans, the app's share of the run, the crashes and the slowest span", () => {
    const line = measureLine({
      exit: 0,
      run: measured('run', 130_000, { ms: 542_000 }),
      spans: [
        measured('cart.open', 900),
        measured('checkout.pay', 4_100),
        measured('login', 2_000),
      ],
      crashes: 0,
    });
    expect(line).toBe(
      'tests exit 0; 3 spans; app active 2m10s of 9m02s (24 %); 0 crashes; slowest: checkout.pay 4.1 s active',
    );
  });

  it("says where the app's time was not seen, and names no slowest of one span", () => {
    const { activeMs: _a, waitingMs: _w, ...unseen } = measured('run', 0);
    const line = measureLine({
      exit: 1,
      run: { ...unseen, absent: { active: 'no frames (no source) and no CPU reading (none)' } },
      spans: [{ ...unseen, absent: {} }],
      crashes: 1,
    });
    expect(line).toBe(
      'tests exit 1; 1 span; app active: not seen here, no frames (no source) and no CPU reading (none); 1 crash',
    );
  });

  it('names no span closed at the end of the run as the slowest: it holds what came after it', () => {
    const line = measureLine({
      exit: 0,
      run: measured('run', 20_000, { ms: 60_000 }),
      spans: [measured('cart.open', 900), measured('left.open', 19_000, { open: 'no end' })],
      crashes: 0,
    });
    expect(line).toMatch(/; slowest: cart\.open 0\.9 s active$/);
  });

  it('gives a time in seconds under a minute and in minutes past it', () => {
    expect([took(4_100), took(59_949), took(59_950), took(542_000)]).toEqual([
      '4.1 s',
      '59.9 s',
      '1m00s',
      '9m02s',
    ]);
  });
});

describe("the page's rows of a wrapped run", () => {
  const w: Watched = {
    frames: {
      frames: [
        { at: T + 100, ms: 16 },
        { at: T + 116, ms: 16 },
      ],
    },
    samples: [],
    offsetMs: 0,
  };

  it('are its spans by name, and the stretches the app was at work in, within the run', () => {
    const rows = spanRows(
      [measured('checkout.pay', 32), measured('x', 0, { open: 'cut short' })],
      measured('run', 32, { ms: 120 }),
      w,
    );
    expect(rows.spans.marks).toEqual([
      { at: T, ms: 9_000, name: 'checkout.pay', activeMs: 32 },
      { at: T, ms: 9_000, name: 'x', activeMs: 0, open: true },
    ]);
    expect(rows.busy).toEqual({ marks: [{ at: T + 100, ms: 20 }] });
  });

  it("say why the app's work is not drawn where it was not seen", () => {
    const run = measured('run', 0, {
      absent: { active: 'no frames (none) and no CPU reading (none)' },
    });
    expect(spanRows([], run, w).busy).toEqual({
      marks: [],
      absent: 'no frames (none) and no CPU reading (none)',
    });
  });
});
