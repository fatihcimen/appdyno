#!/usr/bin/env node
// Writes packages/protocol/src/a11y-standards.ts from the standards map, a JSON file kept outside the repository.
//   node scripts/a11y-standards.mjs <standards-map.json>
//
// The map was made from the standards' own texts: WCAG 2.2, EN 301 549 V3.2.1 and V4.1.1, Section 508 E207.2. Change
// the map and run this again, never the table by hand: packages/protocol/test/a11y-standards.test.ts holds the table to
// the standards' own counts.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const from = process.argv[2];
if (!from) throw new Error('usage: node scripts/a11y-standards.mjs <standards-map.json>');
/** @typedef {Record<string, unknown>} Row */
/** @type {unknown} */
const read = JSON.parse(readFileSync(from, 'utf8'));
const map = /** @type {{ criteria: Row[]; beyond: Row[] }} */ (read);

/**
 * A value as this repository writes one: single quotes, and a key bare where it can be.
 * @param {unknown} v
 * @returns {string}
 */
function lit(v) {
  if (typeof v === 'string') return v.includes("'") ? JSON.stringify(v) : `'${v}'`;
  if (Array.isArray(v)) return `[${v.map(lit).join(', ')}]`;
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  const fields = Object.entries(v).map(
    ([k, x]) => `${/^[a-z]\w*$/i.test(k) ? k : `'${k}'`}: ${lit(x)}`,
  );
  return `{ ${fields.join(', ')} }`;
}

/**
 * 4.1.1's note ends with what a reporting template advises: not a standard's words, so it stays out.
 * @param {Row} c
 */
function noteOf(c) {
  const parts = String(c.nativeNote).split('; ');
  if (c.sc !== '4.1.1') return c.nativeNote;
  if (parts.length !== 3) throw new Error(`4.1.1's note has changed: ${parts.join('; ')}`);
  return parts.slice(0, 2).join('; ');
}

/** A criterion's fields in the order its type gives them: no country's own list is counted, so the map's column for one stays out. */
const FIELDS = [
  'sc',
  'name',
  'level',
  'since',
  'removed',
  'in',
  'native',
  'nativeNote',
  'en301549',
  'section508',
  'adaTitleII',
  'automatable',
  'checks',
];
const criteria = map.criteria.map((c) =>
  Object.fromEntries(
    FIELDS.filter((f) => c[f] !== undefined).map((f) => [f, f === 'nativeNote' ? noteOf(c) : c[f]]),
  ),
);

/** @param {Row[]} list */
const rows = (list) => list.map((r) => `  ${lit(r)},`).join('\n');

const text = `// Written by scripts/a11y-standards.mjs from the standards map: run it again, and change nothing here by hand.

/** A rule that feeds a criterion, and where it stands: in the shipped code, in this release's core or one of its lanes, or later. */
export type RuleRef = { rule: string; status: 'shipped' | 'core' | 'lane-2' | 'lane-6' | 'later' };

/** How far a tool can go: \`auto\` decides a failure with evidence (a pass still needs a person), \`partial\` decides some. */
export type Automatable = 'auto' | 'partial' | 'manual' | 'n/a';

/** One WCAG success criterion, and where each standard built on WCAG holds it. */
export type CriterionRow = {
  sc: string;
  name: string;
  level: 'A' | 'AA' | 'AAA';
  /** The WCAG version that added it. */
  since: '2.0' | '2.1' | '2.2';
  removed?: '2.2';
  in: { '2.0': boolean; '2.1': boolean; '2.2': boolean };
  /** How WCAG2ICT reads it for an app: \`not-addressed\` is every AAA criterion, as it covers A and AA alone. */
  native:
    | 'applies'
    | 'modified'
    | 'set-of-software'
    | 'usually-inapplicable'
    | 'obsolete'
    | 'not-addressed';
  nativeNote?: string;
  /** The chapter 11 clause in V3.2.1 and in V4.1.1: \`void\` is numbered and empty, null is not in that version. */
  en301549: { v321: string | null; v411: string | null; note?: string };
  /** \`E207.2\`: required through WCAG 2.0 A and AA. \`exempt\`: its exception for software that is not web. */
  section508: 'E207.2' | 'exempt' | null;
  /** In WCAG 2.1 Level A or AA. */
  adaTitleII: boolean;
  automatable: Automatable;
  checks: readonly RuleRef[];
};

/** A clause that is no success criterion and that a finding can cite. */
export type BeyondRow = {
  id: string;
  name: string;
  /** What each version of EN 301 549 says of it: \`shall\`, \`should\`, or the clauses it holds. */
  v321: string;
  v411: string;
  /** Section 508's neighbour, with its scope where that is not an app's. */
  section508: string | null;
  automatable: Automatable;
  checks: readonly RuleRef[];
  note?: string;
};

// prettier-ignore
export const CRITERIA = [
${rows(criteria)}
] as const satisfies readonly CriterionRow[];

// prettier-ignore
export const BEYOND = [
${rows(map.beyond)}
] as const satisfies readonly BeyondRow[];
`;

writeFileSync(join(import.meta.dirname, '../packages/protocol/src/a11y-standards.ts'), text);
