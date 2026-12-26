import type { Lang } from '../../site.ts';
import { en, type PlaygroundWords } from './en.ts';
import { tr } from './tr.ts';

export type { PlaygroundWords };
/** The playground's words in each language. */
export const playground: Record<Lang, PlaygroundWords> = { en, tr };
