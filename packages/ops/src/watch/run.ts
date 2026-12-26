import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { osName, type CrashReport, type Device } from '@appdyno/core';
import {
  deviceClass,
  gateOutcome,
  latestRuns,
  loadBaseline,
  loadBudgets,
  outcomeLine,
  reasonsOf,
  reportKey,
  writeTimeline,
  type DeviceInfo,
  type Outcome,
} from '@appdyno/perf';
import type { ServerContext } from '../context.js';
import { keepRun, WRAPPED_SOURCE } from '../perf/keep-run.js';
import { redactLog } from '../policy.js';
import { assemble } from '../timeline/gather.js';
import { measureSpans, type MeasuredSpan, type Watched } from './active.js';
import { crashTime, watchPassively, type PassiveRun } from './passive.js';
import { measureLine, spanMetrics, spanRows } from './span-report.js';
import { spansOf, type ReadLine } from './spans.js';

/** Where a run's spans are read: the app's log, the command's output, both, or neither (the run is one span). */
export const MARKS = ['both', 'log', 'stdout', 'off'] as const;
export type Marks = (typeof MARKS)[number];

/** What a crash is shown with: the log just before it. */
const LINES_BEFORE = 50;
/** What the page's log row holds of a long run, as a timeline's does. */
const PAGE_LOG_LINES = 2_000;

export type MeasureAsked = {
  app: string;
  /** Where its files go. */
  dir: string;
  /** What its numbers are kept under for the gate; none keeps none. */
  scenario?: string;
  marks: Marks;
};

export type MeasureEnd = {
  /** What ran, and its exit code: none where a person ran it elsewhere. */
  command?: string[];
  exit?: number;
  /** The command's output as read, for marks and the cases a runner printed. */
  output?: ReadLine[];
  /** Judge what was kept against its baseline and budgets. */
  gate?: boolean;
};

export type MeasureDone = {
  /** The line read first. */
  line: string;
  dir: string;
  files: string[];
  /** Where it was gated: what the gate came to, and why. */
  gate?: { outcome: Outcome; line: string; reasons: string[] };
};

export type RunningMeasure = { app: string; stop(end?: MeasureEnd): Promise<MeasureDone> };

type Crash = CrashReport & { atMs?: number };

const inSpan = (at: number | undefined, s: { at: number; ms: number }) =>
  at !== undefined && at >= s.at && at <= s.at + s.ms;

/**
 * The span a crash fell in: one that holds it, else the nearest whose ends, as far as they are known (`withinMs`), may.
 * A case that ends by a crash is seen to end after it, by this Mac's clock: under load its end read 1.5 ms before the
 * crash, at a 35.5 ms bound, and the crash was the run's.
 */
function spanOfCrash<S extends { at: number; ms: number; withinMs: number }>(
  at: number | undefined,
  spans: S[],
): S | undefined {
  if (at === undefined) return undefined;
  const off = (s: S) => Math.max(s.at - at, at - s.at - s.ms, 0);
  return (
    spans.find((s) => inSpan(at, s)) ??
    spans.filter((s) => off(s) <= s.withinMs).sort((a, b) => off(a) - off(b))[0]
  );
}

/** What of the run was not seen, each once with its reason: never written as a zero. */
function notSeen(run: PassiveRun, whole: MeasuredSpan) {
  return [
    ...Object.entries(whole.absent).map(([what, why]) => `${what}: ${why}`),
    ...(run.log.note ? [`log: ${run.log.note}`] : []),
    ...(run.noCrashes ? [`crashes: ${run.noCrashes}`] : []),
  ];
}

/** The device as it named itself, for the record a gate keys by. */
const infoOf = (device: Device, run: PassiveRun): DeviceInfo => ({
  serial: device.serial,
  platform: device.platform,
  model: run.about.model,
  os: run.about.osVersion,
  virtual: device.virtual,
});

const NOTHING_JUDGED = {
  outcome: 'inconclusive' as const,
  line: 'INCONCLUSIVE: no span came to a number, so the gate judged nothing',
  reasons: ['no span came to a number: none had an end of its own, or none had a reading in it'],
};

/** The gate over what this run kept: its key's newest run against its baseline and budgets. */
async function gateOf(
  ctx: ServerContext,
  key: { app: string; scenario: string; deviceClass: string },
) {
  const reports = [
    reportKey(
      key,
      await latestRuns(ctx.measurementsDir, key, 1),
      await loadBaseline(ctx.perfDir, key),
      await loadBudgets(ctx.perfDir),
      ctx.options.minSamples,
    ),
  ];
  return { outcome: gateOutcome(reports), line: outcomeLine(reports), reasons: reasonsOf(reports) };
}

/** The verdict's first line: a failed command first, then the gate, as a run's verdict reads. */
const verdictOf = (end: MeasureEnd, gate: MeasureDone['gate']) =>
  end.exit !== undefined && end.exit !== 0
    ? [`FAIL: the command exited ${end.exit}`]
    : gate
      ? [gate.line]
      : end.exit === 0
        ? ['PASS']
        : [];

/**
 * Watches `app` on `device` with nothing of this tool's on it, until stopped. The stop reads the run's spans, puts each
 * number, crash and error in the span it fell in, and writes `measure.json`, the page and `verdict.txt` in `dir`; with a
 * scenario it keeps the spans' numbers for the gate.
 */
export async function startMeasure(
  ctx: ServerContext,
  device: Device,
  o: MeasureAsked,
): Promise<RunningMeasure> {
  await mkdir(o.dir, { recursive: true });
  const watching = await watchPassively(device, o.app);
  const clean = (text: string) => redactLog(ctx.policy, text);
  return {
    app: o.app,
    stop: async (end = {}) => {
      const run = await watching.stop();
      const { first } = run.clocks;
      const spans = spansOf({
        from: run.from,
        to: run.to,
        name: o.scenario ?? 'run',
        ...(o.marks === 'log' || o.marks === 'both' ? { log: run.log } : {}),
        ...((o.marks === 'stdout' || o.marks === 'both') && end.output && { output: end.output }),
        clock: first,
      });
      const watched: Watched = {
        frames: run.frames,
        samples: run.samples,
        offsetMs: first.offsetMs,
      };
      const measured = measureSpans(spans, watched);
      const [whole] = measureSpans(
        [{ id: 'run', at: run.from, ms: run.to - run.from, withinMs: 0, by: 'run' }],
        watched,
      );
      if (!whole) throw new Error('a run measures as one span');
      // a report's stamp is the device's own clock, as the spans are: an emulator 193 ms ahead put a crash past the case
      // it ended
      const crashes: Crash[] = run.crashes.map((c) => {
        const atMs = crashTime(c.at);
        return atMs === undefined ? c : { ...c, atMs };
      });
      const files: string[] = [];
      const copied = await Promise.all(
        crashes.map(async (c, i) => {
          if (!c.file) return undefined;
          const to = join(o.dir, 'crashes', `${i + 1}-${basename(c.file)}`);
          await mkdir(join(o.dir, 'crashes'), { recursive: true });
          return copyFile(c.file, to).then(
            () => to,
            () => undefined,
          );
        }),
      );
      const logged = run.log.lines.map((text, i) => ({ text, mark: run.log.marks?.[i] }));
      const crashOf = (c: Crash, i: number) => ({
        at: c.at,
        reason: clean(c.reason),
        ...(c.detail && { detail: clean(c.detail) }),
        ...(copied[i] && { file: copied[i] }),
        logBefore: logged
          .filter((l) => c.atMs !== undefined && l.mark && l.mark.at <= c.atMs)
          .slice(-LINES_BEFORE)
          .map((l) => clean(l.text)),
      });
      const errorsIn = (s: { at: number; ms: number }) =>
        logged.filter((l) => l.mark?.level === 'error' && inSpan(l.mark.at, s)).length;
      const kept = crashes.map((c, i) => ({ c, shown: crashOf(c, i) }));
      const record = {
        app: o.app,
        device: infoOf(device, run),
        // a word of it may be a token: kept as a log line is
        ...(end.command && { command: end.command.map(clean) }),
        ...(end.exit !== undefined && { exit: end.exit }),
        from: new Date(run.from - first.offsetMs).toISOString(),
        to: new Date(run.to - first.offsetMs).toISOString(),
        clock: first,
        run: whole,
        spans: measured.map((s) => ({
          ...s,
          errors: errorsIn(s),
          crashes: kept.filter((k) => spanOfCrash(k.c.atMs, measured) === s).map((k) => k.shown),
        })),
        // a crash between spans is the run's
        crashes: kept.filter((k) => !spanOfCrash(k.c.atMs, measured)).map((k) => k.shown),
        notSeen: notSeen(run, whole),
      };
      const json = join(o.dir, 'measure.json');
      await writeFile(json, `${JSON.stringify(record, null, 2)}\n`);
      files.push(json);

      const t = assemble({
        title: `${o.app} on ${run.about.model}, ${osName(device.platform, run.about.osVersion)}`,
        written: new Date().toISOString(),
        from: run.from,
        to: run.to,
        clocks: run.clocks,
        frames: run.frames,
        samples: run.samples,
        noVideo: 'a measure takes none',
        logs: {
          ...run.log,
          lines: run.log.lines.slice(-PAGE_LOG_LINES),
          ...(run.log.marks && { marks: run.log.marks.slice(-PAGE_LOG_LINES) }),
        },
        requests: { entries: [], why: 'a measure lists no requests' },
        steps: [],
        clean,
      });
      const page = await writeTimeline(
        {
          ...t,
          ...spanRows(measured, whole, watched),
          crashes: {
            marks: crashes.flatMap((c) =>
              c.atMs === undefined ? [] : [{ at: c.atMs, ms: 0, name: clean(c.reason) }],
            ),
          },
        },
        o.dir,
        undefined,
        'index.html',
      );
      files.push(page.file);

      const summary = measureLine({
        exit: end.exit ?? 0,
        run: whole,
        spans: measured,
        crashes: crashes.length,
      });
      // tests run elsewhere have no exit code here to say
      const line = end.exit === undefined ? summary.replace(/^tests exit 0; /, '') : summary;
      let gate: MeasureDone['gate'];
      const said: string[] = [];
      if (o.scenario && (end.exit ?? 0) === 0) {
        const metrics = spanMetrics(measured);
        const info = infoOf(device, run);
        if (metrics.length) {
          const noise = await keepRun(
            ctx,
            { device, timeline: undefined, flight: undefined },
            {
              app: o.app,
              scenario: o.scenario,
              source: WRAPPED_SOURCE,
              raw: json,
              metrics,
              device: info,
              // what the gate checks its history by: a span by its name, wherever it came
              steps: [...new Set(measured.map((s) => s.id))].map((key) => ({
                key,
                action: 'span',
                whole: false,
              })),
            },
          );
          said.push(`kept as ${o.scenario}${noise.length ? `, noise: ${noise.join(', ')}` : ''}`);
          if (end.gate)
            gate = await gateOf(ctx, {
              app: o.app,
              scenario: o.scenario,
              deviceClass: deviceClass(info),
            });
        } else {
          said.push('nothing kept: no span came to a number');
          // a gate with nothing to judge is no pass
          if (end.gate) gate = NOTHING_JUDGED;
        }
      } else if (o.scenario) said.push(`nothing kept: the command exited ${String(end.exit)}`);
      const verdict = join(o.dir, 'verdict.txt');
      await writeFile(
        verdict,
        `${[...verdictOf(end, gate), line, ...said, ...record.notSeen].join('\n')}\n`,
      );
      files.push(verdict);
      return { line: [line, ...said].join('; '), dir: o.dir, files, ...(gate && { gate }) };
    },
  };
}
