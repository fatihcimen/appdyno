import { describe, expect, it } from 'vitest';
import { differing, fastest, LONG, QUICK_MS } from '@appdyno/testing/one-pass.js';
import { typedValue } from '../src/data-prefs.js';
import { rerunWords } from '../src/flow/test-record.js';
import { controlId, screenId } from '../src/power-ids.js';
import { spanId } from '../src/watch/spans.js';

// each against the pattern it took the place of, and on a long text that pattern took seconds on
describe('what reads an id or a line in one pass', () => {
  it('takes a number for a float as it did', () => {
    const was = (s: string) => /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s);
    const fits = (s: string) => {
      try {
        typedValue('n', s, 'float', false);
        return true;
      } catch {
        return false;
      }
    };
    expect(differing(['-', '0', '12', '.', 'e', 'E', '+', 'x'], was, fits)).toEqual([]);
    expect(fastest(() => fits(`0${'00'.repeat(LONG / 2)}x`))).toBeLessThan(QUICK_MS);
  });

  it('gives back the words of a line it wrote, quoted as it wrote them', () => {
    const QUOTED = /(?:([\w@%+=:,./-]+)|'((?:[^']|'\\'')*)')(?: |$)/y;
    const was = (line: string) => {
      const words: string[] = [];
      QUOTED.lastIndex = 0;
      while (QUOTED.lastIndex < line.length) {
        const word = QUOTED.exec(line);
        if (!word) return undefined;
        words.push(word[1] ?? (word[2] ?? '').replaceAll(`'\\''`, `'`));
      }
      return words;
    };
    const pieces = ['a', '%', ' ', "'", `'\\''`, '\\', 'b c', '"', '&'];
    expect(differing(pieces, was, rerunWords)).toEqual([]);
    expect(fastest(() => rerunWords(`${'%'.repeat(LONG)}"`))).toBeLessThan(QUICK_MS);
    expect(fastest(() => rerunWords(`'${`'\\''&`.repeat(LONG / 5)}`))).toBeLessThan(QUICK_MS);
  });

  it('knows a power control and a power screen by their ids', () => {
    const control =
      /:id\/(pm_lite|(\w+_)?(power_?(off|menu|button)|shut_?down|reboot|restart|emergency|sos)(_\w+)?)$/;
    const screen = /:id\/\w*(global_?actions|main_?clear|master_?clear)\w*$/;
    const pieces = [':id/', 'a', '_', 'sos', 'power', 'off', 'power_off', 'pm_lite', 'reboot', '!'];
    expect(differing(pieces, (s) => control.test(s), controlId)).toEqual([]);
    const words = [':id/', 'a', '_', 'main', 'clear', 'mainclear', 'global_actions', '!'];
    expect(differing(words, (s) => screen.test(s), screenId)).toEqual([]);
    expect(fastest(() => controlId(`:id/sos_${'0_sos_'.repeat(LONG / 6)}!`))).toBeLessThan(
      QUICK_MS,
    );
    expect(fastest(() => screenId(`:id/mainclear${'mainclear'.repeat(LONG / 9)}!`))).toBeLessThan(
      QUICK_MS,
    );
  });

  it("names a step's span as it did", () => {
    const was = (name: string) =>
      name
        .toLowerCase()
        .replace(/[^a-z0-9_.]+/g, '_')
        .replace(/_*\.[._]*/g, '.')
        .replace(/^[._]+|[._]+$/g, '');
    expect(differing(['a', 'B', '_', '.', ' ', '-', '2'], was, spanId)).toEqual([]);
    expect(fastest(() => spanId(`${'_'.repeat(LONG)}x`))).toBeLessThan(QUICK_MS);
    expect(fastest(() => spanId(`a${'_'.repeat(LONG)}x`))).toBeLessThan(QUICK_MS);
  });
});
