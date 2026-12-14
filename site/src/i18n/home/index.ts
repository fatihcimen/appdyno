import type { Lang } from '../../site.ts';
import { en, type HomeWords } from './en.ts';
import { tr } from './tr.ts';

export type { HomeWords };
/** The home page's words in each language. */
export const home: Record<Lang, HomeWords> = { en, tr };
