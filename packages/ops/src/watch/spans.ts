import type { ClockReading, LogsAnswer } from '@appdyno/core';

/** A line of a command's output, with when this Mac read it, on the Mac's clock. */
export type ReadLine = { at: number; text: string };

/** Where a span's ends were read, in the order they are trusted: the app's log is on the device's own clock. */
export type SpanSource = 'log' | 'stdout' | 'xctest' | 'instrumentation' | 'run';

/**
 * A named stretch of a run, on the device's clock. `withinMs`: how far either end can be from the truth. `open`: why it
 * has no end of its own and where it was given one: its numbers are of a stretch cut short.
 */
export type RunSpan = {
  id: string;
  at: number;
  ms: number;
  withinMs: number;
  by: SpanSource;
  open?: string;
};

/** A step's id: lowercase words joined by dots, as `checkout.submit`. */
export const SPAN_ID = /^[a-z0-9_]+(\.[a-z0-9_]+)*$/;

/** Any name in that form: `MarkedTests.ListTests.test_Open_2Times` is `markedtests.listtests.test_open_2times`. */
export const spanId = (name: string) => {
  const id = name
    .toLowerCase()
    .replace(/[^a-z0-9_.]+/g, '_')
    // a run of dots and underscores with a dot in it is one dot
    .replace(/[._]+/g, (run) => (run.includes('.') ? '.' : run));
  // and none at either end, found from each end: a pattern for the last would try each of a long run in the middle
  let [from, to] = [0, id.length];
  while (from < to && '._'.includes(id.charAt(from))) from++;
  while (to > from && '._'.includes(id.charAt(to - 1))) to--;
  return id.slice(from, to);
};

/** What a test or the app writes, to its log or its output: `APPDYNO_MARK checkout.pay begin`. */
const MARK = /\bAPPDYNO_MARK (\S+) (begin|end)\b/;
/** XCTest's own lines, as `xcodebuild test` prints them. */
const XCTEST_BEGIN = /^Test Case '-\[(\S+) (\S+)\]' started\.$/;
const XCTEST_END = /^Test Case '-\[(\S+) (\S+)\]' \w+ \((\d+(?:\.\d+)?) seconds\)\.$/;
/**
 * `am instrument -r`: the keys of a status, then its code: 1 as a test begins; 0, -1 to -4 as it passed, erred, failed,
 * was ignored or assumed wrongly. 2, a test still under way, is neither.
 */
const INSTRUMENTATION_KEY = /^INSTRUMENTATION_STATUS: (class|test)=(.*)$/;
const INSTRUMENTATION_CODE = /^INSTRUMENTATION_STATUS_CODE: (1|0|-[1-4])$/;
/** A runner saying its test process stopped: a test it began then has no end of its own. */
const STOPPED =
  /^(Restarting after unexpected exit, crash, or test timeout|INSTRUMENTATION_RESULT: shortMsg=|INSTRUMENTATION_CODE: )/;

/** A log line's time is printed to the ms. */
const PRINTED_MS = 1;

/** One end of a span. `ms`: the runner's own count of the test's length, printed with its end. */
type Edge = { id: string; at: number; begin: boolean; ms?: number };

const NO_END = 'no end was written: closed at the end of the run';
const STOPPED_SAYS = 'its test process stopped first, by a crash or a time-out: closed there';

/**
 * The spans of one source's ends: each end closes the newest begin of its id, and a begin no end closes is closed at
 * `stops` (the runner's own word that its process ended) or at the run's end, and says so.
 */
function pair(edges: Edge[], by: SpanSource, withinMs: number, to: number, stops: number[] = []) {
  const opened = new Map<string, Edge[]>();
  const spans: RunSpan[] = [];
  for (const e of edges) {
    const open = opened.get(e.id) ?? [];
    if (e.begin) opened.set(e.id, [...open, e]);
    // an end with no begin is a stretch that began before anything was read: nothing says where
    const begin = e.begin ? undefined : open.pop();
    if (!begin) continue;
    const ms = e.ms ?? e.at - begin.at;
    // where the runner printed its own count, the reads of the two lines are off by at least what they disagree by
    const off = e.ms === undefined ? 0 : Math.abs(e.at - begin.at - e.ms);
    spans.push({ id: e.id, at: e.at - ms, ms, withinMs: withinMs + Math.round(off), by });
  }
  for (const begin of [...opened.values()].flat()) {
    const stop = stops.find((at) => at >= begin.at);
    spans.push({
      id: begin.id,
      at: begin.at,
      ms: (stop ?? to) - begin.at,
      withinMs,
      by,
      open: stop === undefined ? NO_END : STOPPED_SAYS,
    });
  }
  return spans;
}

const markOf = (text: string, at: number): Edge[] => {
  const [, id, edge] = MARK.exec(text) ?? [];
  return id && spanId(id) ? [{ id: spanId(id), at, begin: edge === 'begin' }] : [];
};

/** The cases a runner printed, as XCTest and `am instrument -r` print them: no other runner's output is read. */
function cases(lines: { at: number; text: string }[]) {
  const xctest: Edge[] = [];
  const instrumentation: Edge[] = [];
  const stops: number[] = [];
  const keys = new Map<string, string>();
  for (const { at, text } of lines) {
    const line = text.trimEnd();
    const begun = XCTEST_BEGIN.exec(line);
    const ended = XCTEST_END.exec(line);
    const xc = begun ?? ended;
    if (xc) {
      const ms = ended?.[3] === undefined ? undefined : Number(ended[3]) * 1000;
      xctest.push({
        id: spanId(xc.slice(1, 3).join('.')),
        at,
        begin: !!begun,
        ...(ms !== undefined && { ms }),
      });
    }
    const key = INSTRUMENTATION_KEY.exec(line);
    if (key?.[1] && key[2] !== undefined) keys.set(key[1], key[2]);
    const code = INSTRUMENTATION_CODE.exec(line)?.[1];
    const test = keys.get('test');
    if (code !== undefined && test !== undefined) {
      const id = spanId(`${keys.get('class') ?? ''}.${test}`);
      if (id) instrumentation.push({ id, at, begin: code === '1' });
    }
    if (code !== undefined) keys.clear();
    if (STOPPED.test(line)) stops.push(at);
  }
  return { xctest, instrumentation, stops };
}

export type SpansFrom = {
  /** The run, on the device's clock. */
  from: number;
  to: number;
  /** The one span's name where nothing marks the run. */
  name: string;
  /** The app's log, with each line's time: its marks are on the device's clock. */
  log?: LogsAnswer;
  /** The command's output as read: its marks and the cases a runner printed are on this Mac's. */
  output?: ReadLine[];
  /** The device's clock against this Mac's, which puts what was read here on the device's. */
  clock: ClockReading;
};

/**
 * The run's spans, from what marks it, in the order trusted: marks in the app's log, then marks in the command's output
 * (a mark that is in both is the log's), then the cases a runner printed. With none, the run is one span.
 */
export function spansOf(o: SpansFrom): RunSpan[] {
  const log = (o.log?.lines ?? []).flatMap((text, i) => {
    const at = o.log?.marks?.[i]?.at;
    return at === undefined ? [] : markOf(text, at);
  });
  const output = (o.output ?? []).map((l) => ({ at: l.at + o.clock.offsetMs, text: l.text }));
  const read = cases(output);
  const host = o.clock.boundMs;
  const logged = pair(log, 'log', PRINTED_MS, o.to);
  const inLog = new Set(logged.map((s) => s.id));
  const spans = [
    ...logged,
    ...pair(
      output.flatMap((l) => markOf(l.text, l.at)),
      'stdout',
      host,
      o.to,
    ).filter((s) => !inLog.has(s.id)),
    ...pair(read.xctest, 'xctest', host, o.to, read.stops),
    ...pair(read.instrumentation, 'instrumentation', host, o.to, read.stops),
  ].sort((a, b) => a.at - b.at);
  return spans.length
    ? spans
    : [{ id: spanId(o.name) || 'run', at: o.from, ms: o.to - o.from, withinMs: 0, by: 'run' }];
}
