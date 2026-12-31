/** A line's day before its time: `11-14 ` as logcat prints it, `2026-11-05 ` as a simulator's log does. */
const DAY = /^(\d{4}-\d\d-\d\d|\d\d-\d\d) (?=\d\d:\d\d:\d\d\.\d{3} )/;

/** What names a line's process once its day is gone, and the line without it. */
const PROCESS: { head: RegExp; named: (m: RegExpExecArray) => string; rest: string }[] = [
  // logcat -v threadtime: `22:59:52.313  4242  4250 E Tag: …`, its process and its thread
  {
    head: /^(\d\d:\d\d:\d\d\.\d{3}) +(\d+) +(?=\d+ [VDIWEFA] )/,
    named: (m) => `pid ${m[2] ?? ''}`,
    rest: '$1 ',
  },
  // a simulator's log: `04:46:59.959 Df App[1:2] …`, its process and its thread
  {
    head: /^(\d\d:\d\d:\d\d\.\d{3} \S+ +)(\S+?\[\d+):(\w+)\] /,
    named: (m) => `${m[2] ?? ''}]`,
    rest: '$1$3 ',
  },
];

/** What a line is told by: when it came, the process and thread that wrote it, its rank and tag, and its words. */
type Read = {
  day: string;
  time: string;
  process: string;
  thread: string;
  tag: string;
  words: string;
};

/** A line read by its head: logcat's, with its rank and tag; a simulator's or an iPhone's, whose tag is in brackets. */
function readLine(line: string): Read | undefined {
  const cat =
    /^(\d\d-\d\d) (\d\d:\d\d:\d\d\.\d{3}) +(\d+) +(\d+) ([VDIWEFA] .*?): (.*)$/s.exec(line) ??
    /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d\.\d{3}) (?=\S+ +(?:(\S+?\[\d+):(\w+)\] )?)(\S+) +(?:\S+?\[\d+:\w+\] )?(.*)$/s.exec(
      line,
    );
  if (!cat) return undefined;
  const [, day = '', time = '', process = '', thread = '', tag = '', words = ''] = cat;
  return { day, time, process, thread, tag, words };
}

/** A line of a stack trace, as Java, JavaScript, Dart, a native library and an Apple device write one. */
const FRAME =
  /^[ \t]*(?:flutter: )?(?:(?<=[ \t])at \S|at [\w$.<>]+\(|\.{3} \d+ (?:more|common)|(?:Caused by|Suppressed): |#\d+ +(?:pc|abs) |#\d+ .*\((?:package|dart|file|org-dartlang)|<asynchronous suspension>|\d+ +\S+ +0x[\da-f]+ |\*\*\* First throw call stack)/m;

/** What a line's words end at where its count is said: past this they would be cut with the count. */
const COUNTED_CHARS = 1_900;

/** One of a log's lines as it is shown: how many times it came, and which of the log's lines was the last of them. */
export type Shown = { text: string; times: number; last: number };

/** A line with how many times it came, and when the last did where that was another time: `… ×84, last 12:33:38.542`. */
function counted(line: string, times: number, first?: Read, last?: Read) {
  if (times === 1) return line;
  const end = line.indexOf('\n');
  const [head, rest] = end < 0 ? [line, ''] : [line.slice(0, end), line.slice(end)];
  const moment = (r: Read) => `${r.day === first?.day ? '' : `${r.day} `}${r.time}`;
  const when = first && last && moment(last) !== first.time ? `, last ${moment(last)}` : '';
  return `${head.slice(0, COUNTED_CHARS)} ×${times}${when}${rest}`;
}

/** A message and how often it says itself: what was written several times in one moment comes as one of as many lines. */
function writes(message: string) {
  const [line = '', ...more] = message.split('\n');
  return more.every((l) => l === line)
    ? { words: line, times: more.length + 1 }
    : { words: message, times: 1 };
}

/**
 * A log's lines, each that comes again from one process with the same rank, tag and words said once, where it came
 * first: an emulator's graphics library alone can write one line a hundred times. A stack trace is left as it is, and
 * so is the line it stands under, as one trace without the lines another has too says nothing. A line of no known
 * shape may be a part of what is above it, and is counted only where it follows itself.
 */
export function foldRepeats(lines: string[]): Shown[] {
  const reads = lines.map(readLine);
  const traced = new Set<number>();
  const above = new Map<string, number>();
  reads.forEach((r, i) => {
    if (!r) return;
    const writer = JSON.stringify([r.process, r.thread, r.tag]);
    if (FRAME.test(r.words)) {
      traced.add(i);
      const over = above.get(writer);
      if (over !== undefined) traced.add(over);
    }
    above.set(writer, i);
  });
  const groups = new Map<string, number[]>();
  let run = 0;
  lines.forEach((line, i) => {
    const r = reads[i];
    if (!r && lines[i - 1] !== line) run = i;
    const key = traced.has(i)
      ? i
      : r
        ? [r.process, r.tag, writes(r.words).words]
        : // a run is told from the next of the same line by where it began
          [run];
    const said = JSON.stringify(key);
    const group = groups.get(said);
    if (group) group.push(i);
    else groups.set(said, [i]);
  });
  return [...groups.values()].map((at) => {
    const [first = 0] = at;
    const last = at.at(-1) ?? first;
    const line = lines[first] ?? '';
    if (traced.has(first)) return { text: line, times: 1, last };
    const own = (i: number) => writes(reads[i]?.words ?? '').times;
    const times = at.reduce((n, i) => n + own(i), 0);
    return {
      text: counted(
        own(first) > 1 ? line.slice(0, line.indexOf('\n')) : line,
        times,
        reads[first],
        reads[last],
      ),
      times,
      last,
    };
  });
}

/** Fewer lines than this save nothing over the line that says what they left out. */
const MIN_LINES = 3;

/**
 * A log's lines without what each of them repeats, and that, to say once: the day, and then the process. Only what
 * every line has the same is left out, so a log that runs past midnight keeps its days, and one of two processes
 * keeps them. A message of several lines has its head on the first.
 */
export function sharedHead(lines: string[]): { lines: string[]; shared: string[] } {
  if (lines.length < MIN_LINES) return { lines, shared: [] };
  const same = (values: (string | undefined)[]) =>
    values[0] !== undefined && values.every((v) => v === values[0]) ? values[0] : undefined;
  const day = same(lines.map((l) => DAY.exec(l)?.[1]));
  if (!day) return { lines, shared: [] };
  const timed = lines.map((l) => l.replace(DAY, ''));
  for (const { head, named, rest } of PROCESS) {
    const process = same(
      timed.map((l) => {
        const m = head.exec(l);
        return m ? named(m) : undefined;
      }),
    );
    if (process) return { lines: timed.map((l) => l.replace(head, rest)), shared: [day, process] };
  }
  return { lines: timed, shared: [day] };
}
