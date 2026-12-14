import type { Lang } from '../../site.ts';
import { en, type StartWords } from './en.ts';
import { tr } from './tr.ts';

export type { StartWords };
/** The getting-started page's words in each language. */
export const start: Record<Lang, StartWords> = { en, tr };
