import type { A11yMeasured, Observed, Reading } from '@appdyno/protocol';
import type { Judged } from './judged.js';
import { cutDown } from './targets.js';

type Seen = Extract<Observed, { kind: 'contrast' }>;
type Measure = Extract<A11yMeasured, { kind: 'contrast' }>;

/** Large text by WCAG2ICT, in pt or dp: 18 pt, and 14 pt bold, at 1.333 CSS px a point. */
export const LARGE = 18 * 1.333;
export const LARGE_BOLD = 14 * 1.333;
/** WCAG 1.4.3 and 1.4.11, and 1.4.6 at AAA. */
const SMALL_NEED = 4.5;
const LARGE_NEED = 3;
const ENHANCED = { small: 7, large: 4.5 };
/** What 1.4.3 exempts and the pixels cannot tell: a person's. */
const OPEN = ['logotype', 'incidental'];

const said = (m: Pick<Seen, 'ratio' | 'fg' | 'bg'>) =>
  `${cutDown(m.ratio, 4)}:1 ${m.fg} on ${m.bg}`;

/** Whether the text is large: true or false where known, undefined in the band where only its weight would tell. */
function largeOf(size: number | undefined, sizing: Measure['textSize']) {
  if (sizing === 'bounded') return false;
  if (size === undefined) return undefined;
  if (size < LARGE_BOLD) return false;
  return size >= LARGE ? true : undefined;
}

/** Apple's and Android's own readings of 18 pt or dp up to 18.662, where WCAG2ICT still calls it small. */
const platformReadings = (ratio: number): Reading[] => [
  { name: 'wcag2ict', largeText: false, need: SMALL_NEED, outcome: 'failed' },
  ...(['apple-hig', 'android-checks'] as const).map((name) => ({
    name,
    largeText: true,
    need: LARGE_NEED,
    outcome: ratio < LARGE_NEED ? ('failed' as const) : ('passed' as const),
  })),
];

/**
 * A text's contrast against WCAG 1.4.3, and 1.4.6 as advice. `height`: the text's frame in pt or dp, which bounds its
 * size where none is declared (a line is at least as tall as its font). Under 3:1 fails at any size; between 3 and 4.5
 * the size decides, and where it is not known the finding is a person's.
 */
export function judgeTextContrast(m: Seen | undefined, height?: number): Judged | 'passed' {
  if (!m)
    return {
      outcome: 'cantTell',
      confidence: 'needs-human',
      message: 'contrast reported with no ratio',
    };
  // shortcut: a frame bounds the size only at the default text size or larger, which the scan does not read yet; lane B's reader does
  const textSize =
    m.textSize ??
    (m.textPt !== undefined
      ? 'declared'
      : height !== undefined && height < LARGE_BOLD
        ? 'bounded'
        : 'unknown');
  const large = largeOf(m.textPt, textSize);
  // the need where the size tells it; in the band, under 3 fails as large text would
  const known = m.need ?? (large === undefined ? undefined : large ? LARGE_NEED : SMALL_NEED);
  const need = known ?? (m.ratio < LARGE_NEED ? LARGE_NEED : SMALL_NEED);
  const enhanced = large ? ENHANCED.large : ENHANCED.small;
  const measured: Measure = { ...m, need, textSize };
  const advisory = m.ratio < enhanced ? ['1.4.6'] : [];
  const base = { message: said(m), measured, exceptions: { checked: [], open: OPEN } };
  const failing = m.ratio < LARGE_NEED || (known !== undefined && m.ratio < known);
  if (failing) {
    const confidence = m.colours === 'declared' ? 'certain' : 'likely';
    const band = m.textPt !== undefined && m.textPt >= 18 && m.textPt < LARGE_BOLD;
    return {
      ...base,
      outcome: 'failed',
      confidence,
      criteria: ['1.4.3'],
      advisory,
      ...(band && { readings: platformReadings(m.ratio) }),
    };
  }
  if (known === undefined && m.ratio < SMALL_NEED)
    return {
      ...base,
      outcome: 'cantTell',
      confidence: 'needs-human',
      criteria: ['1.4.3'],
      advisory,
      message: `${said(m)}, text size not known`,
    };
  // 1.4.3 is met here; 1.4.6 alone counts only where the standard is of AAA, and from 4.5 the size decides it
  if (advisory.length && large === undefined && m.ratio >= ENHANCED.large)
    return {
      ...base,
      outcome: 'cantTell',
      confidence: 'needs-human',
      criteria: advisory,
      message: `${said(m)}, text size not known`,
    };
  if (advisory.length)
    return {
      ...base,
      outcome: 'failed',
      confidence: m.colours === 'declared' ? 'certain' : 'likely',
      criteria: advisory,
    };
  return 'passed';
}

/** What is not text against what is around it: WCAG 1.4.11's 3:1. */
export function judgeNonTextContrast(m: Seen | undefined): Judged | 'passed' {
  if (!m)
    return {
      outcome: 'cantTell',
      confidence: 'needs-human',
      message: 'contrast reported with no ratio',
    };
  if (m.ratio >= LARGE_NEED) return 'passed';
  return {
    outcome: 'failed',
    confidence: m.colours === 'declared' ? 'certain' : 'likely',
    message: `icon ${said(m)}`,
    measured: { ...m, need: LARGE_NEED, textSize: 'unknown' },
  };
}
