import type { Rect } from '../screen/elements.js';
import type { Judged } from './judged.js';

/** WCAG 2.5.8 AA: 24 by 24 CSS px, read as pt (iOS) or dp (Android) by WCAG2ICT. */
export const TARGET_MIN = 24;
/** WCAG 2.5.5 AAA: 44 by 44. */
export const TARGET_ENHANCED = 44;
/** The platform's own guidance: Apple's 44 pt, Android's 48 dp. */
const PLATFORM = { pt: 44, dp: 48 } as const;
const INLINE = 'inline';
/** What 2.5.8 leaves to a person, and what the tool cannot see. */
const OPEN = ['equivalent control', INLINE, 'size set by the platform', 'essential'];

export type SizeUnit = 'pt' | 'dp';
type Point = { x: number; y: number };

const middle = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
/** From a point to the nearest point of a rect; 0 inside it. */
const toRect = (p: Point, r: Rect) =>
  Math.hypot(
    Math.max(r.x - p.x, 0, p.x - (r.x + r.width)),
    Math.max(r.y - p.y, 0, p.y - (r.y + r.height)),
  );

/**
 * WCAG 2.5.8's spacing test, as EN 301 549 V4.1.1 Table 11.13 draws it: a 24 circle on the middle of an undersized
 * target meets another target where that target is under 12 from the middle, or another undersized target's circle where
 * the two middles are under 24 apart.
 */
export function spacingMeets(me: Rect, others: readonly Rect[]) {
  const c = middle(me);
  return others.some((r) => {
    if (toRect(c, r) < TARGET_MIN / 2) return true;
    const small = Math.min(r.width, r.height) < TARGET_MIN;
    const o = middle(r);
    return small && Math.hypot(c.x - o.x, c.y - o.y) < TARGET_MIN;
  });
}

/** Truncated toward the failing side, never rounded up past a threshold: 23.999 is 23.99. */
export const cutDown = (n: number, places: number) => Math.floor(n * 10 ** places) / 10 ** places;

/**
 * A target's three bands, from its rect in pt or dp: under 24, 2.5.8 failed unless the spacing test clears it; under the
 * platform's own size, that platform's guidance; under 44, 2.5.5 as advice. `slack`: how far the size may be from the
 * one given, as a frame given in whole points is; a size that close to 24 is a person's to measure. `others`: the other
 * targets, in the same unit. `reported`: the platform's audit named it, so one at its size or over is a hit area that
 * differs from the frame.
 */
export function judgeTarget(
  me: Rect,
  o: { unit: SizeUnit; others: readonly Rect[]; slack?: number; reported?: boolean },
): Judged | 'passed' {
  const slack = o.slack ?? 0;
  const least = Math.min(me.width, me.height);
  const platform = PLATFORM[o.unit];
  const measured = `${cutDown(me.width, 2)}×${cutDown(me.height, 2)} ${o.unit}`;
  const advisory = least < TARGET_ENHANCED + slack ? ['2.5.5'] : [];
  // Android's own checks round to whole dp before comparing, and on its own bar this tool agrees with them
  const underPlatform = o.unit === 'dp' ? Math.round(least) < platform : least < platform;
  const guidance = `under ${platform} ${o.unit}`;
  // short of the platform's size alone: no WCAG criterion is failed
  const short: Judged = {
    outcome: 'failed',
    confidence: 'likely',
    class: 'platform',
    criteria: [],
    advisory,
    guidance,
    message: measured,
  };
  if (least < TARGET_MIN + slack) {
    const meets = spacingMeets(me, o.others);
    const exceptions = {
      checked: [`spacing: ${meets ? 'meets another target' : 'clear'}`],
      open: OPEN,
    };
    if (meets && least < TARGET_MIN - slack)
      return {
        outcome: 'failed',
        confidence: 'likely',
        criteria: ['2.5.8'],
        advisory,
        guidance,
        message: measured,
        exceptions,
      };
    if (meets)
      return {
        outcome: 'cantTell',
        confidence: 'needs-human',
        criteria: ['2.5.8'],
        advisory,
        guidance,
        message: `${measured}, as whole ${o.unit}`,
        exceptions,
      };
    // clear of every circle: 2.5.8's spacing exception holds, and the platform's size is still not met
    return { ...short, exceptions };
  }
  if (underPlatform) return short;
  if (!o.reported) return 'passed';
  return {
    outcome: 'cantTell',
    confidence: 'needs-human',
    class: 'platform',
    criteria: [],
    guidance: 'hit area other than the frame',
    message: `${measured}, and the platform's audit says its hit area is too small`,
  };
}

/** A small target that the tree shows to be a link in a sentence, whose line sets its size: a person's, no failure. */
export function ofSentence(out: Judged): Judged {
  const what = 'a link in a sentence';
  return {
    ...out,
    outcome: 'cantTell',
    confidence: 'needs-human',
    message: `${out.message}, ${what}`,
    exceptions: {
      checked: [...(out.exceptions?.checked ?? []), `${INLINE}: ${what}`],
      open: (out.exceptions?.open ?? OPEN).filter((x) => x !== INLINE),
    },
  };
}
