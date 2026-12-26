import type { Lang } from '../../site.ts';
import { en, type BenchWords } from './en.ts';
import { tr } from './tr.ts';

export type { BenchWords };
/** The benchmarks page's words in each language. */
export const bench: Record<Lang, BenchWords> = { en, tr };
