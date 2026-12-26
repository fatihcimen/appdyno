import type { Lang } from '../../site.ts';
import { en, type ChangesWords } from './en.ts';
import { tr } from './tr.ts';

export type { ChangesWords };
/** The changelog page's words in each language. */
export const changes: Record<Lang, ChangesWords> = { en, tr };
