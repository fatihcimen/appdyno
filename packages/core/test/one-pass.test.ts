import { describe, expect, it } from 'vitest';
import { differing, fastest, LONG, QUICK_MS } from '@appdyno/testing/one-pass.js';
import { restOfLine } from '../src/line-parts.js';
import { STATE_ONLY } from '../src/screen/folded.js';
import { unhashed } from '../src/view-lines.js';

// each against the pattern it took the place of, and on a long text that pattern took seconds on
describe('what reads a text in one pass', () => {
  it("reads a toggle's cell as its state and nothing more", () => {
    const was = (s: string) => /^\s*\d*\s*$/.test(s);
    expect(differing([' ', '\t', '\n', '1', '23', 'a'], was, (s) => STATE_ONLY.test(s))).toEqual(
      [],
    );
    expect(fastest(() => STATE_ONLY.test(`${' '.repeat(LONG)}x`))).toBeLessThan(QUICK_MS);
  });

  it('names a type private to its file by its own name', () => {
    const was = (s: string) => s.replace(/\((\S+) in _[0-9A-F]{32}\)/g, '$1');
    const hash = ` in _${'A1'.repeat(16)})`;
    expect(differing(['(', ')', 'a', '.', ' ', '\t', hash, ' in _'], was, unhashed)).toEqual([]);
    expect(unhashed(`SwiftUI.(Label${hash}.(Row${hash}`)).toBe('SwiftUI.Label.Row');
    expect(fastest(() => unhashed(`(${'(!'.repeat(LONG / 2)}`))).toBeLessThan(QUICK_MS);
  });

  it("takes the words of a line's end as `\\s+(.+?)\\s*$` did", () => {
    const was = (s: string) => /^x\s+(.+?)\s*$/.exec(`x${s}`)?.[1];
    const now = (s: string) => restOfLine(`x${s}`, 1);
    expect(differing([' ', '\t', '\r', '\u2028', 'a', 'b c'], was, now)).toEqual([]);
    expect(fastest(() => restOfLine(`x ${' '.repeat(LONG)}\ry`, 1))).toBeLessThan(QUICK_MS);
  });
});
