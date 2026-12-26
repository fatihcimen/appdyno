import { isDeepStrictEqual } from 'node:util';

/**
 * For a pattern rewritten to run in one pass: random texts made of these pieces, the same ones on every run, on which
 * the old pattern and what took its place must give the same answers.
 */
export function texts(pieces: readonly string[], count = 4000, most = 14): string[] {
  let seed = 0x2545f491;
  const next = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 2 ** 32;
  };
  return Array.from({ length: count }, () =>
    Array.from(
      { length: Math.floor(next() * (most + 1)) },
      () => pieces[Math.floor(next() * pieces.length)] ?? '',
    ).join(''),
  );
}

/** The texts on which `now` answers other than `was` did: none, for a rewrite that changed no answer. */
export const differing = <T>(
  pieces: readonly string[],
  was: (s: string) => T,
  now: (s: string) => T,
) => texts(pieces).filter((s) => !isDeepStrictEqual(was(s), now(s)));

/** The fewest milliseconds of three runs of `f`: what a pause of a busy machine adds to one does not count. */
export const fastest = (f: () => unknown) =>
  Math.min(
    ...[0, 1, 2].map(() => {
      const from = performance.now();
      f();
      return performance.now() - from;
    }),
  );

/** A text this long took the old patterns seconds, a time per character at every character. */
export const LONG = 50_000;
/** What one pass of it may take, on a busy machine. */
export const QUICK_MS = 50;
