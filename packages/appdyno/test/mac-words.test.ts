import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const viewer = join(import.meta.dirname, '../../../mac/Viewer');

/** A row of the Mac app's words tables: its English, as written in the source, then its Turkish. */
const ROW = /\{\s*"((?:[^"\\]|\\.)*)"\s*,\s*"((?:[^"\\]|\\.)*)"\s*\}/g;

/**
 * What a person reads in the Mac app is never what an agent or a terminal is given (WR6): no tool's id, no command
 * line's flag, no process id, and none of the words the glossary in docs/reference/mirror.md retired for a person's:
 * probe, runner, Let Go, Held, Put Back, Read Again, Check Again, Measure Around. Every word a window shows is a row
 * here, as `words.test.ts` holds it, so a row is where one comes back.
 */
const RULES = {
  snake: /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/,
  flag: /(?:^|[\s(`])--[a-z]/,
  banned:
    /\b(?:probes?|runners?|let go|put back|puts back|read again|check again|measure around|held|pid)\b/i,
};

type Rule = keyof typeof RULES;

/**
 * A row a rule finds that is a person's word all the same, by its whole English: held as a frame holds the screen or a
 * load holds high, not as a tool holds a device.
 */
const ALLOWED: Record<Rule, readonly string[]> = {
  snake: [],
  flag: [],
  banned: [
    'Frames that held the screen for 700 ms or longer.',
    'How much of one core the app used in the last second. Under 60% is good; held over 90% it slows the app and drains the battery.',
  ],
};

/** Each row's English, once, from every words table. */
function english(): string[] {
  const rows = readdirSync(viewer)
    .filter((f) => /^Words.*\.m$/.test(f))
    .flatMap((f) =>
      [...readFileSync(join(viewer, f), 'utf8').matchAll(ROW)].map((m) => m[1] ?? ''),
    );
  return [...new Set(rows)].sort();
}

describe("the Mac app's words", () => {
  const rows = english();

  it('are read from every table', () => {
    expect(rows.length).toBeGreaterThan(1500);
  });

  for (const rule of Object.keys(RULES) as Rule[])
    it(`hold no ${rule} word but those allowed by name, and allow none no row needs`, () => {
      const found = rows.filter((r) => RULES[rule].test(r));
      expect(found.filter((r) => !ALLOWED[rule].includes(r))).toEqual([]);
      expect(ALLOWED[rule].filter((r) => !found.includes(r))).toEqual([]);
    });

  it('find what they forbid: a retired word in any case, a process id, a flag and a tool id', () => {
    expect(RULES.banned.test('Capturing by the probe since 10:02')).toBe(true);
    expect(RULES.banned.test('Put Back Settings')).toBe(true);
    expect(RULES.banned.test('Held by pid 4121')).toBe(true);
    expect(RULES.banned.test('Build Runner')).toBe(true);
    expect(RULES.banned.test('Holds the device')).toBe(false);
    expect(RULES.flag.test('Run it, or use --share.')).toBe(true);
    expect(RULES.snake.test('Boot it with the manage_simulator tool.')).toBe(true);
  });
});
