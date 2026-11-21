import { run, type TraceDigest } from '@appdyno/core';
import { xcodeEnv } from './simctl.js';

/** A run of `xctrace` past `export`: its standard output, or a refusal, as an Xcode before 27's says "Unknown command". */
export type Xctrace = (args: string[]) => Promise<string>;

const xctrace: Xctrace = async (args) =>
  (
    await run('xcrun', ['xctrace', ...args], {
      env: xcodeEnv(),
      maxBuffer: 64 * 1024 * 1024,
      timeout: 120_000,
    })
  ).stdout;

/** A Markdown table's cells, each trimmed, a tab inside one a space. */
const cells = (row: string) =>
  row
    .split('|')
    .slice(1, -1)
    .map((c) => c.replace(/\t/g, ' ').trim());

/**
 * The functions that ran by their own time, heaviest first: Xcode 27's call tree inverted, every thread in one, and a
 * system library's time charged to the frame that called it, so that what is left is mostly the app's own.
 */
export function profileDigest(markdown: string, tracePath: string, limit: number): TraceDigest {
  const tree = markdown
    .split('\n')
    .filter((l) => l.startsWith('|'))
    .map(cells);
  // a name the linker merged, `<deduplicated_symbol>`, is told by its heaviest caller, the row under it
  const rows = tree.flatMap((c, i) =>
    c[1] === '2'
      ? [
          [
            // its weight with its unit, without the share the tool writes in this Mac's own number format
            (c[2] ?? '').split(/\s+%/)[0] ?? '',
            c[4]?.startsWith('<') && tree[i + 1]?.[1] === '3'
              ? `${c[4]} in ${tree[i + 1]?.[4] ?? ''}`
              : (c[4] ?? ''),
          ],
        ]
      : [],
  );
  return {
    tracePath,
    source: 'xctrace show, Time Profiler: the functions by their own time',
    columns: ['own time', 'function'],
    rows: rows.slice(0, limit).map(([t = '', f = '']) => [t, f.slice(0, 200)]),
    dropped: Math.max(0, rows.length - limit),
  };
}

/**
 * Each hang Xcode 27's triage reports, longest first: when, how long, its main thread's CPU, and the frame it was in. The
 * triage itself keeps to the limit asked of it.
 */
export function triageDigest(text: string, tracePath: string): TraceDigest {
  const [summary = '', ...hangs] = text.split(/^=+Hang #\d+=+$/m);
  const all = Number(/^\* All \*\s+(\d+)\s/m.exec(summary)?.[1] ?? hangs.length);
  const rows = hangs.map((h) => {
    // the deepest frame on the heaviest path that has a name: `<deduplicated_symbol>` is the linker's, not a frame's
    const heaviest = h
      .split('\n')
      .filter((l) => l.startsWith('|*|'))
      .map(cells)
      .filter((c) => !c[4]?.startsWith('<'))
      .at(-1);
    return [
      /^Start Time: (.+)$/m.exec(h)?.[1] ?? '',
      /^Duration: (.+)$/m.exec(h)?.[1] ?? '',
      /^\* All \*\s+(\S+)/m.exec(h)?.[1] ?? '',
      (heaviest?.[4] ?? 'none sampled: it waited').slice(0, 200),
    ];
  });
  return {
    tracePath,
    source: 'xctrace triage, hangs',
    columns: ['start', 'duration', 'main thread CPU', 'heaviest frame'],
    rows,
    dropped: Math.max(0, all - rows.length),
  };
}

/**
 * A table read by Xcode 27's own readers, where they are shorter than its rows: the Time Profiler's as the functions by
 * their own time, the hangs by Xcode's triage of each. None for another table, or where this Xcode has no such reader
 * (26's `xctrace` says "Unknown command name") or it fails: the table is then exported as before.
 */
export async function shownTable(
  tracePath: string,
  table: string,
  limit: number,
  read: Xctrace = xctrace,
): Promise<TraceDigest | undefined> {
  try {
    if (table === 'time-profile') {
      const md = await read([
        'show',
        tracePath,
        '--track',
        'Time Profiler',
        '--calltree',
        'Profile',
        ...['invert-calltree', 'no-separate-by-thread', 'flatten-system-libraries'].flatMap((f) => [
          '--function',
          f,
        ]),
        '--format',
        'markdown',
        '--hide-node-ids',
      ]);
      const digest = profileDigest(md, tracePath, limit);
      return digest.rows.length > 0 ? digest : undefined;
    }
    if (table === 'potential-hangs') {
      const text = await read([
        'triage',
        tracePath,
        '--style',
        'hangs',
        '--format',
        'markdown',
        '--limit',
        String(limit),
      ]);
      // a trace with no hang says "No Data", where the exported table says it has none with its columns
      const digest = triageDigest(text, tracePath);
      return digest.rows.length > 0 ? digest : undefined;
    }
  } catch {
    return undefined;
  }
  return undefined;
}
