import { LINE_END, type LaunchReading, must, type ProfileEntry } from '@appdyno/core';

/** The app's first and last counts of `nettop -L`: what it has before the first are not the window's. */
export function parseNettop(csv: string): { rxBytes: number; txBytes: number } {
  const samples = csv
    .split(/^,bytes_in,bytes_out,\s*$/m)
    .slice(1)
    .map((s) => /^.+\.\d+,(\d+),(\d+),/m.exec(s));
  const count = (m: RegExpExecArray | null | undefined, i: 1 | 2) => Number(m?.[i] ?? 0);
  const first = samples[0];
  const last = samples.findLast((s) => s);
  return {
    rxBytes: count(last, 1) - count(first, 1),
    txBytes: count(last, 2) - count(first, 2),
  };
}

/** A simulator app's memory: its physical footprint as the Mac's memory tool counts it. */
export type IosMemory = { footprintKb: number; peakKb?: number };

export type IosCpu = { percent: number; windowMs: number; cpuMs: number };

export type IosHeap = { file: string; bytes: number; leaks?: number; leakedBytes?: number };

/** "Process 4242: 3 leaks for 192 total leaked bytes." */
export function parseLeaks(out: string): { leaks?: number; leakedBytes?: number } {
  const m = /:\s+(\d+) leaks? for (\d+) total leaked bytes/.exec(out);
  return m ? { leaks: Number(m[1]), leakedBytes: Number(m[2]) } : {};
}

export type IosLaunch = LaunchReading & {
  repeats: number;
  samplesMs: number[];
  medianMs: number;
};

/** "Physical footprint:  52.3M" (and the peak) from the memory tool's summary. */
export function parseFootprint(out: string): IosMemory | undefined {
  const size = (s: string) => {
    const m = /^([\d.]+)\s*([KMG])?/i.exec(s.trim());
    if (!m) return undefined;
    const k = { K: 1, M: 1024, G: 1024 * 1024 }[(m[2] ?? 'K').toUpperCase() as 'K' | 'M' | 'G'];
    return Math.round(Number(m[1]) * k);
  };
  // the memory tool ("Footprint: 52 MB") or the region map ("Physical footprint: 52.3M")
  const now =
    /\bFootprint:\s+([\d.]+\s*[KMG]?)/.exec(out)?.[1] ??
    /^Physical footprint:\s+(\S+)/m.exec(out)?.[1];
  const peak = /^Physical footprint \(peak\):\s+(\S+)/m.exec(out)?.[1];
  const kb = now ? size(now) : undefined;
  if (kb === undefined) return undefined;
  const p = peak ? size(peak) : undefined;
  return { footprintKb: kb, ...(p !== undefined && { peakKb: p }) };
}

/** `ps -o time=` (cumulative CPU, [[hh:]mm:]ss.cc) in ms. */
export function parseCpuTime(s: string): number {
  const parts = s.trim().split(':').map(Number);
  let secs = 0;
  for (const p of parts) secs = secs * 60 + p;
  return Math.round(secs * 1000);
}

/** Kernel waits: where idle threads sit, never where the app spends its time. */
const IDLE =
  /^(mach_msg2?_trap|mach_msg_overwrite|__workq_kernreturn|__psynch_cvwait|__semwait_signal|kevent\w*|__ulock_wait2?|__sigsuspend|__select|poll|__psynch_mutexwait|semaphore_wait_trap|__wait4|read|__recvfrom)$/;

const SPACE = /\s/;
const DIGIT = /\d/;

/**
 * A row of the top of stack, `  symbol  (in Image)  12` or `  symbol  12`: its symbol, the spaces around it kept, and
 * its count. As `^\s+(.+?)\s+\(in [^)]+\)\s+(\d+)\s*$`, then `^\s+(\S.*?)\s+(\d+)\s*$`, take it, in one pass of the
 * line, as those patterns are not on a long line of spaces.
 */
export function topRow(line: string): { symbol: string; count: string } | undefined {
  const g = line.length - line.trimStart().length;
  const t = line.trimEnd().length;
  let r = t;
  while (r > g && DIGIT.test(line.charAt(r - 1))) r--;
  let q = r;
  while (q > 0 && SPACE.test(line.charAt(q - 1))) q--;
  // spaces first, and last a word of digits alone, after spaces, with words before it
  if (g === 0 || r === t || q === r || q <= g) return undefined;
  const count = line.slice(r, t);
  const symbol = inImage(line, g, q) ?? line.slice(g, q);
  return LINE_END.test(symbol) ? undefined : { symbol, count };
}

/**
 * The symbol of a row whose count follows `(in Image)`: up to the spaces before the first `(in ` from which no `)`
 * comes before the one that closes it. Where none past the row's first word is, and the image opens the row, the first
 * pattern took one of the row's spaces for its symbol, the last that ends no line and is not the first or the last.
 */
function inImage(line: string, g: number, q: number) {
  const close = q - 1;
  if (line.charAt(close) !== ')') return undefined;
  const from = line.lastIndexOf(')', close - 1) - 3;
  for (
    let a = line.indexOf('(in ', Math.max(g + 1, from));
    a >= 0 && a <= close - 5;
    a = line.indexOf('(in ', a + 1)
  ) {
    if (!SPACE.test(line.charAt(a - 1))) continue;
    let w = a - 1;
    while (SPACE.test(line.charAt(w - 1))) w--;
    const symbol = line.slice(g, w);
    if (!LINE_END.test(symbol)) return symbol;
    break;
  }
  if (g < from || g > close - 5 || !line.startsWith('(in ', g)) return undefined;
  for (let s = g - 2; s >= 1; s--) if (!LINE_END.test(line.charAt(s))) return line.charAt(s);
  return undefined;
}

/** The "Sort by top of stack" section of a sample report: the busiest functions, idle waits left out. */
export function parseSampleTop(
  report: string,
  limit = 10,
): { samples: number; top: ProfileEntry[] } {
  const start = report.indexOf('Sort by top of stack');
  if (start < 0) return { samples: 0, top: [] };
  const rows: { symbol: string; samples: number }[] = [];
  for (const line of report.slice(start).split('\n').slice(1)) {
    const m = topRow(line);
    if (!m) {
      if (rows.length > 0 && line.trim() === '') break;
      continue;
    }
    rows.push({ symbol: m.symbol.trim(), samples: Number(m.count) });
  }
  const busy = rows.filter((r) => !IDLE.test(r.symbol));
  const total = busy.reduce((a, r) => a + r.samples, 0);
  return {
    samples: total,
    top: busy
      .sort((a, b) => b.samples - a.samples)
      .slice(0, limit)
      .map((r) => ({
        symbol: r.symbol,
        samples: r.samples,
        percent: total ? Math.round((r.samples / total) * 1000) / 10 : 0,
      })),
  };
}

/**
 * A thunk the Swift compiler made between a block's caller and its closure, as a build by Xcode 27.2 has for a block
 * given to a queue: it is on every sample its closure is on, and names nothing a reader wrote.
 */
export const compilerThunk = (symbol: string) => symbol.startsWith('thunk for @');

/**
 * The file name of the program a sample report is of, from its `Path:` line; undefined or empty where it names none.
 * From the line's first word: a pattern that let the spaces before it be taken either way is slow on many of them.
 */
export const exeOf = (report: string) =>
  /^Path:\s+(\S.*)$/m.exec(report)?.[1]?.trim().split('/').pop();

/**
 * The app's own functions by busy inclusive samples: the call graph's count at the function minus what
 * its callees spent waiting idle. Where the app's time goes even when a debug build spends it in
 * runtime helpers; idle threads (a main thread waiting for events) do not count.
 */
export function parseSampleApp(report: string, limit = 10): ProfileEntry[] {
  const exe = exeOf(report);
  const start = report.indexOf('Call graph:');
  if (!exe || start < 0) return [];
  const own = new Set([exe, `${exe}.debug.dylib`]);
  const end = report.indexOf('Total number in stack');
  type N = { depth: number; count: number; symbol: string; image: string; kids: N[] };
  const roots: N[] = [];
  const stack: N[] = [];
  for (const line of report
    .slice(start, end < 0 ? undefined : end)
    .split('\n')
    .slice(1)) {
    const m = /^([\s+!:|]*?)(\d+)\s+(.+?)(?:\s+\(in ([^)]+)\))?(?:\s+\+\s+\d+.*)?$/.exec(line);
    if (!m) continue;
    const node: N = {
      depth: must(m[1], 'an indent').length,
      count: Number(m[2]),
      symbol: must(m[3], 'a symbol').trim(),
      image: m[4] ?? '',
      kids: [],
    };
    // a depth is never below 0
    while ((stack.at(-1)?.depth ?? -1) >= node.depth) stack.pop();
    (stack.at(-1)?.kids ?? roots).push(node);
    stack.push(node);
  }
  const busyOf = new Map<N, number>();
  const busy = (n: N): number => {
    const kids = n.kids.reduce((a, k) => a + k.count, 0);
    const self = Math.max(0, n.count - kids);
    const v = (IDLE.test(n.symbol) ? 0 : self) + n.kids.reduce((a, k) => a + busy(k), 0);
    busyOf.set(n, v);
    return v;
  };
  const total = roots.reduce((a, r) => a + busy(r), 0);
  const counts = new Map<string, number>();
  for (const [n, v] of busyOf)
    if (own.has(n.image) && !compilerThunk(n.symbol))
      counts.set(n.symbol, Math.max(counts.get(n.symbol) ?? 0, v));
  return [...counts]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([symbol, samples]) => ({
      symbol,
      samples,
      percent: total ? Math.round((samples / total) * 1000) / 10 : 0,
    }));
}
