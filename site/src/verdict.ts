import type { Words } from './i18n/en.ts';

/** What a run can be at, or come to: said in a glyph and a word, never in colour alone. */
export type State = Exclude<keyof Words['verdict'], 'label'>;

/** What a finished job comes to: every state but the two before an end. */
export const ENDS = [
  'passed',
  'crash',
  'expected',
  'regression',
  'inconclusive',
  'unsupported',
] as const satisfies readonly State[];
