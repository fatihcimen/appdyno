import { describe, expect, it } from 'vitest';
import { differing, fastest, LONG, QUICK_MS } from '@appdyno/testing/one-pass.js';
import { headerOf } from '../src/body-set.js';
import { fillApp, placeholdersIn } from '../src/format.js';

const PLACEHOLDER = /\$\$\{|\$\{([^}]*)\}/g;

// each against the pattern it took the place of, and on a long text that pattern took seconds on
describe('what reads a flow in one pass', () => {
  it('finds each placeholder and each escape of one', () => {
    const was = (s: string) =>
      [...s.matchAll(PLACEHOLDER)].map((m) => ({ at: m.index, whole: m[0], name: m[1] }));
    const pieces = ['$', '${', '$${', '}', 'A', '{', 'x'];
    expect(differing(pieces, was, (s) => [...placeholdersIn(s)])).toEqual([]);
    const values: Record<string, string> = { A: 'one', x: 'two' };
    const fill = (s: string) =>
      s.replace(PLACEHOLDER, (m, name: string | undefined) =>
        name === undefined ? '${' : (values[name] ?? m),
      );
    expect(differing(pieces, fill, (s) => fillApp(s, values))).toEqual([]);
    expect(fastest(() => [...placeholdersIn('${{|'.repeat(LONG / 4))])).toBeLessThan(QUICK_MS);
  });

  it("reads a rule's header as its name and its value", () => {
    const was = (s: string) => {
      const m = /^([!#$%&'*+.^_`|~\w-]+):\s*(.*)$/.exec(s);
      return m ? [m[1], m[2]] : undefined;
    };
    const pieces = ['X-A', '!', ':', ' ', '\t', 'v', '\r', '\u2028', '\n', 'w x'];
    expect(differing(pieces, was, headerOf)).toEqual([]);
    expect(fastest(() => headerOf(`!:${' '.repeat(LONG)}\n!`))).toBeLessThan(QUICK_MS);
  });
});
