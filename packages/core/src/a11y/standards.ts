import { CRITERIA, type CriterionRow, type Standard } from '@appdyno/protocol';

/** Each standard by its WCAG version and whether it counts Level AAA. */
const OF: Record<Standard, { version: '2.0' | '2.1' | '2.2'; aaa: boolean; name: string }> = {
  'wcag22-aa': { version: '2.2', aaa: false, name: 'WCAG 2.2 AA' },
  'wcag21-aa': { version: '2.1', aaa: false, name: 'WCAG 2.1 AA' },
  'wcag20-aa': { version: '2.0', aaa: false, name: 'WCAG 2.0 AA' },
  'wcag22-aaa': { version: '2.2', aaa: true, name: 'WCAG 2.2 AAA' },
};

export const DEFAULT_STANDARD: Standard = 'wcag22-aa';

/** How a person reads the standard's name: `WCAG 2.2 AA`. */
export const standardName = (s: Standard) => OF[s].name;

/** The success criteria a standard counts, in WCAG's order: 55 for WCAG 2.2 AA, 50, 38, and 86 with AAA. */
export function countedCriteria(s: Standard): readonly CriterionRow[] {
  const { version, aaa } = OF[s];
  return CRITERIA.filter((c) => c.in[version] && (aaa || c.level !== 'AAA'));
}

/** A criterion's row, by its number. */
export const criterionRow = (sc: string): CriterionRow | undefined =>
  CRITERIA.find((c) => c.sc === sc);

/** Whether a criterion is Level AAA: one a standard of AA never counts, and a finding names it only as advice. */
export const isAAA = (sc: string) => criterionRow(sc)?.level === 'AAA';
