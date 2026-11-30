import { A11yFinding, Standard, type A11yScan } from '@appdyno/protocol';
import { z } from 'zod';

/** What is kept of an app's last scan on a device, to say what changed since: ids, anchors, rules, never words. */
export const LastScan = z.object({
  at: z.string(),
  standard: Standard,
  /** The rules that ran, by id, at their version. */
  rules: z.record(z.string(), z.number()),
  /** Every element's anchor: what was on the screen. */
  anchors: z.array(z.string()),
  /** The settings it ran under besides the screen as it was, as `setting=value`. */
  variants: z.array(z.string()),
  findings: z.array(
    z.object({
      id: z.string(),
      rule: z.string(),
      anchor: z.string(),
      outcome: A11yFinding.shape.outcome,
      /** `setting=value`; absent for the screen as it was. */
      variant: z.string().optional(),
    }),
  ),
});
export type LastScan = z.infer<typeof LastScan>;
type Kept = LastScan['findings'][number];
export type Compared = NonNullable<A11yScan['compared']>;

// an id is 6 characters only while another of its scan shares its first 4: like with like by those, its rule and anchor
const keyOf = (f: Pick<Kept, 'id' | 'rule' | 'anchor' | 'variant'>) =>
  `${f.id.slice(0, 4)} ${f.rule} ${f.anchor} ${f.variant ?? ''}`;

/**
 * This scan against the last of the same app, like with like: the same standard, a rule at the same version, and a
 * finding under a setting only against a last scan that had that setting. Fewer than half of the last scan's anchors
 * here: another screen, and no verdicts. `fixed` needs the element here and its rule run; one not here is `gone`.
 */
export function compareScans(now: LastScan, last: LastScan | undefined) {
  if (last?.standard !== now.standard) return undefined;
  const here = new Set(now.anchors);
  const common = last.anchors.filter((a) => here.has(a)).length;
  if (common * 2 < last.anchors.length)
    return {
      compared: { at: last.at, otherScreen: true } as Compared,
      verdicts: new Map<string, never>(),
    };
  const like = (f: Kept) =>
    now.rules[f.rule] !== undefined &&
    now.rules[f.rule] === last.rules[f.rule] &&
    (f.variant === undefined ||
      (now.variants.includes(f.variant) && last.variants.includes(f.variant)));
  const nowLike = now.findings.filter(like);
  const lastLike = last.findings.filter(like);
  const lastKeys = new Set(lastLike.map(keyOf));
  const nowKeys = new Set(nowLike.map(keyOf));
  const verdicts = new Map(
    nowLike.map((f) => [keyOf(f), lastKeys.has(keyOf(f)) ? 'stillFailing' : 'new'] as const),
  );
  const ids = (fs: Kept[]) => [...new Set(fs.map((f) => f.id))];
  const missing = lastLike.filter((f) => !nowKeys.has(keyOf(f)));
  const compared: Compared = {
    at: last.at,
    fixed: ids(missing.filter((f) => here.has(f.anchor))),
    stillFailing: ids(nowLike.filter((f) => lastKeys.has(keyOf(f)))),
    new: ids(nowLike.filter((f) => !lastKeys.has(keyOf(f)))),
    gone: ids(missing.filter((f) => !here.has(f.anchor))),
  };
  return { compared, verdicts };
}

/** A verdict on one finding of this scan, by its id, rule, anchor and setting. */
export const verdictKey = keyOf;
