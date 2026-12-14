import type { Lang } from '../../site.ts';
import { en, type MacWords } from './en.ts';
import { tr } from './tr.ts';

export type { MacWords };
/** The Mac app page's words in each language. */
export const mac: Record<Lang, MacWords> = { en, tr };
