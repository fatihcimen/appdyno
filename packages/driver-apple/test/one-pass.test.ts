import { describe, expect, it } from 'vitest';
import { differing, fastest, LONG, QUICK_MS } from '@appdyno/testing/one-pass.js';
import { exeOf, topRow } from '../src/perf-parse.js';
import { tagIn } from '../src/trace-tags.js';

const spaces = ' '.repeat(LONG);

// each against the pattern it took the place of, and on a long text that pattern took seconds on
describe('what reads a profile in one pass', () => {
  it('reads a row of the top of stack, with its image or without', () => {
    const was = (s: string) => {
      const m = /^\s+(.+?)\s+\(in [^)]+\)\s+(\d+)\s*$/.exec(s) ?? /^\s+(\S.*?)\s+(\d+)\s*$/.exec(s);
      return m ? { symbol: m[1], count: m[2] } : undefined;
    };
    const pieces = [' ', '\t', '\r', 'a', '1', '23', '(in ', '(', ')', 'in ', '(in x)', '\u2028'];
    expect(differing(pieces, was, topRow)).toEqual([]);
    const rows = [
      ' ',
      '  ',
      '\t',
      '\u2028',
      '(in x) 3',
      ' (in y)',
      'a',
      ')',
      '(in ',
      ' 1',
      '(in z)',
    ];
    expect(differing(rows, was, topRow)).toEqual([]);
    expect(topRow('    -[Foo bar] (in Foo)  (in App)  12  ')).toEqual({
      symbol: '-[Foo bar] (in Foo)',
      count: '12',
    });
    // a row that is its image alone: the first pattern took a space before it for its symbol
    expect(topRow('   (in App) 5')).toEqual({ symbol: ' ', count: '5' });
    for (const long of [` !${spaces}`, ` ${'  '.repeat(LONG / 2)}x`, ` a${spaces}!`])
      expect(fastest(() => topRow(long))).toBeLessThan(QUICK_MS);
    expect(fastest(() => topRow(` a (in ${'( (in '.repeat(LONG / 6)}`))).toBeLessThan(QUICK_MS);
  });

  it('names the program a sample report is of', () => {
    const was = (s: string) => /^Path:\s+(.+)$/m.exec(s)?.[1]?.trim().split('/').pop();
    const pieces = ['Path:', ' ', '\n', '\r', '/', 'a', 'b/c', '\t'];
    // where only spaces follow the last `Path:`, the old pattern took one of them for its name, an empty one
    expect(
      differing(
        pieces,
        (s) => was(s) || undefined,
        (s) => exeOf(s) || undefined,
      ),
    ).toEqual([]);
    expect(fastest(() => exeOf(`Path: ${'  '.repeat(LONG / 2)}`))).toBeLessThan(QUICK_MS);
  });

  it("reads a sample's tags as their patterns did", () => {
    const old = {
      t: /<sample-time (?:id="(\d+)"[^>]*>(\d+)|ref="(\d+)")/,
      thread: /<thread (?:id="(\d+)"[^>]*><tid [^>]*>(\d+)|ref="(\d+)")/,
    };
    const pieces = ['<sample-time ', '<thread ', 'id="1"', 'ref="2"', ' x', '>', '3', '<tid ', '"'];
    const both = (s: string) => [tagIn(s, 'sample-time'), tagIn(s, 'thread', 'tid')];
    const was = (s: string) =>
      [old.t.exec(s), old.thread.exec(s)].map((m) => (m ? [...m] : undefined));
    expect(differing(pieces, was, (s) => both(s).map((m) => (m ? [...m] : undefined)))).toEqual([]);
    const open = '<sample-time id="0"'.repeat(LONG / 19);
    expect(fastest(() => tagIn(open, 'sample-time'))).toBeLessThan(QUICK_MS);
    const threads = `${'<thread id="0"'.repeat(LONG / 14)}><tid x>`;
    expect(fastest(() => tagIn(threads, 'thread', 'tid'))).toBeLessThan(QUICK_MS);
  });
});
