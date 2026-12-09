import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const viewer = join(import.meta.dirname, '../../../mac/Viewer');

/** A row of the Mac app's words tables: its English, as written in the source, then its Turkish. */
const ROW = /\{\s*"((?:[^"\\]|\\.)*)"\s*,\s*"((?:[^"\\]|\\.)*)"\s*\}/g;

/**
 * What a person reads in the Mac app is never what an agent or a terminal is given (WR6): no tool's id, no command
 * line's flag, and none of the words 1.6's glossary replaces with a person's.
 */
const RULES = {
  snake: /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/,
  flag: /(?:^|[\s(`])--[a-z]/,
  banned: /\b(?:probe|runner|Let Go|Put Back|Read Again|Check Again|Measure Around|Held)\b/,
};

type Rule = keyof typeof RULES;

/** Each row's English, once, from every words table. */
function english(): string[] {
  const rows = readdirSync(viewer)
    .filter((f) => /^Words.*\.m$/.test(f))
    .flatMap((f) =>
      [...readFileSync(join(viewer, f), 'utf8').matchAll(ROW)].map((m) => m[1] ?? ''),
    );
  return [...new Set(rows)].sort();
}

/** What broke each rule before 1.6's words step: a row leaves its list as it is fixed, and none joins it. */
const known = JSON.parse(
  readFileSync(join(import.meta.dirname, 'mac-words-known.json'), 'utf8'),
) as Record<Rule, string[]>;

describe("the Mac app's words", () => {
  const rows = english();

  it('are read from every table', () => {
    expect(rows.length).toBeGreaterThan(1500);
  });

  for (const rule of Object.keys(RULES) as Rule[])
    it(`hold no ${rule} word but those known before 1.6, and the list keeps none fixed`, () => {
      const found = rows.filter((r) => RULES[rule].test(r));
      expect(found.filter((r) => !known[rule].includes(r))).toEqual([]);
      expect(known[rule].filter((r) => !found.includes(r))).toEqual([]);
    });
});
