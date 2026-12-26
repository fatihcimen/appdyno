import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { shownTable } from '../src/trace-show.js';

const fixture = (f: string) => readFileSync(join(import.meta.dirname, 'fixtures', f), 'utf8');
const TRACE = '/tmp/traces/time-profiler-1.trace';

/**
 * Xcode 27.2's own readers of a simulator's Time Profiler trace of the fixture, recorded while its stall screen stalled
 * 500 ms twice asleep and twice at work: the call tree inverted with every thread in one, and the triage of its hangs.
 */
const SHOWN = fixture('xctrace-show-profile.txt');
const TRIAGE = fixture('xctrace-triage-hangs.txt');

/** `xctrace` as each Xcode answers: 27.2's readers, or 26.5's, which has none ("Unknown command name", exit 37). */
const xctrace = (has: boolean) => {
  const asked: string[][] = [];
  const read = (args: string[]) => {
    asked.push(args);
    if (!has) return Promise.reject(new Error("Unknown command name: 'show'"));
    return Promise.resolve(args[0] === 'show' ? SHOWN : TRIAGE);
  };
  return { read, asked };
};

describe("Xcode 27's own readers of a kept trace", () => {
  it('give the Time Profiler as the functions by their own time, heaviest first, as few as asked', async () => {
    const { read, asked } = xctrace(true);
    const digest = await shownTable(TRACE, 'time-profile', 5, read);
    expect(digest).toEqual({
      tracePath: TRACE,
      source: 'xctrace show, Time Profiler: the functions by their own time',
      columns: ['own time', 'function'],
      rows: [
        ['939.00 ms', '<deduplicated_symbol> in busyMainThread()'],
        ['332.00 ms', 'start_wqthread'],
        ['185.00 ms', 'static App.main()'],
        // the tool pads a share under 10 % with a narrow space of this Mac's number format
        ['34.00 ms', 'thread_start'],
        ['20.00 ms', 'busyMainThread()'],
      ],
      dropped: 8,
    });
    expect(asked[0]).toEqual([
      'show',
      TRACE,
      '--track',
      'Time Profiler',
      '--calltree',
      'Profile',
      '--function',
      'invert-calltree',
      '--function',
      'no-separate-by-thread',
      '--function',
      'flatten-system-libraries',
      '--format',
      'markdown',
      '--hide-node-ids',
    ]);
  });

  it("give each hang by Xcode's triage: when, how long, its main thread's CPU and the app's frame it was in", async () => {
    const { read, asked } = xctrace(true);
    const digest = await shownTable(TRACE, 'potential-hangs', 3, read);
    expect(digest?.columns).toEqual(['start', 'duration', 'main thread CPU', 'heaviest frame']);
    expect(digest?.rows).toEqual([
      ['00:07.018.917', '510.23 ms', '97.7%', 'busyMainThread()'],
      ['00:05.690.218', '509.12 ms', '1.6%', 'none sampled: it waited'],
      ['00:08.291.406', '504.47 ms', '1.0%', 'none sampled: it waited'],
    ]);
    // four in the trace, three asked for
    expect(digest?.dropped).toBe(1);
    expect(asked[0]).toEqual([
      'triage',
      TRACE,
      '--style',
      'hangs',
      '--format',
      'markdown',
      '--limit',
      '3',
    ]);
  });

  it('leave a table they do not read, and an Xcode with no such reader, to the export as before', async () => {
    expect(await shownTable(TRACE, 'thread-info', 3, xctrace(true).read)).toBeUndefined();
    expect(await shownTable(TRACE, 'time-profile', 3, xctrace(false).read)).toBeUndefined();
    expect(await shownTable(TRACE, 'potential-hangs', 3, xctrace(false).read)).toBeUndefined();
    // a trace with no hang: its triage says "No Data", and the export says so with its columns
    const none = (args: string[]) =>
      Promise.resolve(args[0] === 'triage' ? (TRIAGE.split('Hangs By Duration')[0] ?? '') : '');
    expect(await shownTable(TRACE, 'potential-hangs', 3, none)).toBeUndefined();
  });
});
