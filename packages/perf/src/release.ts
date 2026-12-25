import { blocks, type BaselineMetric, type BudgetResult, type Comparison } from './compare.js';
import type { Noise } from './record.js';

/** Whether `--min-samples` was given a number a pass can be asked for: a slip would leave a release's gate open. */
export const isSampleCount = (word: string) => /^[1-9]\d*$/.test(word);

/** The longest of a run's starts is one number with all of them behind it, which its median's samples count. */
const enough = (kind: string, n: number, least: number) =>
  n >= least || kind.startsWith('launch.worst_');

const samplesOf = (n: number) => `${n} ${n === 1 ? 'sample' : 'samples'}`;

/** What a pass was measured by and what it is to have, for both reasons at once: one cured would leave the other. */
const lacks = (loud: Noise[], few: string | false, asked: string) => [
  ...(loud.length > 0 ? [`measured with ${loud.join(', ')}`] : []),
  ...(few ? [`with ${few}`] : []),
  `where a pass is to have ${[...(few ? [asked] : []), ...(loud.length > 0 ? ['a quiet machine'] : [])].join(' and ')}`,
];

/**
 * A comparison as a gate for a release reads it, one that asks a pass for `least` samples on each side and for a quiet
 * machine: a change under the floor passes by its size alone, and one start on a busy Mac reads the same as five on a
 * quiet one. What the gate calls or cannot decide by its own rules is left as it was, and so is a number new to the
 * baseline, which has nothing to be held to. `cured`: measuring this run again could let it pass.
 */
export function heldToRelease(
  c: Comparison,
  noise: Noise[],
  base: BaselineMetric | undefined,
  least: number,
): Comparison {
  if (c.verdict !== 'ok' && c.verdict !== 'improvement') return c;
  const kept = (base?.runs ?? []).flatMap((r) => blocks(r.noise));
  const loud = [...new Set([...blocks(noise), ...kept])];
  const based = enough(c.kind, c.n.baseline, least);
  const few = !based || !enough(c.kind, c.n.current, least);
  if (loud.length === 0 && !few) return c;
  const under = c.verdict === 'ok' && Math.abs(c.shift ?? 0) <= (c.floor ?? 0);
  return {
    ...c,
    verdict: loud.length > 0 ? 'noisy' : 'few-samples',
    note: [
      ...(under ? ['under the floor'] : []),
      ...lacks(
        loud,
        few && `${samplesOf(c.n.current)} against ${c.n.baseline}`,
        `${least} on each side`,
      ),
    ].join(', '),
    ...(based && kept.length === 0 && { cured: true }),
  };
}

/** A budget as the same gate reads it: one that is kept to says so of enough samples, taken on a quiet machine. */
export function budgetHeldToRelease(
  b: BudgetResult,
  { samples, noise }: { samples: number[]; noise: Noise[] },
  least: number,
): BudgetResult {
  const loud = blocks(noise);
  const few = !enough(b.kind, samples.length, least);
  if (!b.ok || (loud.length === 0 && !few)) return b;
  const why = lacks(loud, few && samplesOf(samples.length), String(least)).join(', ');
  return { ...b, open: { status: loud.length > 0 ? 'noisy' : 'few-samples', why } };
}
