import { Reading, type A11yMeasured, type Observed } from '@appdyno/protocol';
import { linear, luminance, type Rgb } from './colour.js';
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
/**
 * The measure in words, with what keeps it from the whole truth: a background of many colours, thin strokes, a second
 * ink beside the main one.
 */
const words = (m: Seen) =>
  m.bgRange
    ? `${said(m)}, ${cutDown(m.bgRange[0], 4)} to ${cutDown(m.bgRange[1], 4)}:1 over its background`
    : m.lowerBound
      ? `at least ${said(m)}, its strokes thinner than their colour`
      : m.other
        ? `${said(m)}, beside its main ink at ${cutDown(m.other.ratio, 4)}:1 ${m.other.fg}`
        : said(m);

/**
 * A contrast finding's words as a person reads them in the Mac app: each ratio to one place, rounded as a person
 * rounds 6.3988 to 6.4 but never up onto a threshold it falls short of, as WCAG asks of 4.499; what it needs, and a
 * background's range said in words; what follows the measure in `message` as it was. None where `message` does not
 * hold the measure's words. The tool's own answer keeps its four places.
 */
export function contrastShown(message: string, m: Measure) {
  const thresholds = [LARGE_NEED, SMALL_NEED, ENHANCED.small];
  const place = (n: number) => {
    const near = Math.round(n * 10) / 10;
    return thresholds.some((t) => n < t && near >= t) ? cutDown(n, 1) : near;
  };
  const ratio = (n: number) => `${place(n)}:1`;
  const head = `${ratio(m.ratio)} ${m.fg} on ${m.bg}, needs ${m.need}:1`;
  const shown = m.bgRange
    ? `${head}; ${ratio(m.bgRange[0])} to ${ratio(m.bgRange[1])} over what is behind it`
    : m.lowerBound
      ? `at least ${head}, its strokes thinner than their colour`
      : m.other
        ? `${head}, beside its main ink at ${ratio(m.other.ratio)} ${m.other.fg}`
        : head;
  return message.includes(words(m)) ? message.replace(words(m), shown) : undefined;
}

/**
 * The ratios the truth lies between: against the worst and best background seen, up from a thin stroke's, and from a
 * second ink's to the main one's (a caret, an emoji or a link may be no part of the text).
 */
const rangeOf = (m: Seen): [number, number] => {
  const [lo, hi] = m.bgRange ?? [m.ratio, m.other?.ratio ?? m.ratio];
  return [lo, m.lowerBound ? Infinity : hi];
};

/** Declared colours the picture was seen to agree with: what the app set is what is drawn. */
const certain = (m: Seen) => (m.colours === 'declared' && m.pixels ? 'certain' : 'likely');

const yOf = (hex: string) =>
  luminance([1, 3, 5].map((at) => linear(parseInt(hex.slice(at, at + 2), 16) / 255)) as Rgb);

/**
 * Why what was measured is not the colours a person sees, where it is not: a profile this tool does not read, or
 * declared colours the picture disagrees with, its background more than 0.01 apart in luminance, its ratio over 5 %
 * above the declared one or 15 % under it (antialiasing only lowers a measured ratio), or on the other side of a
 * threshold from it, as `need` and 3:1 are.
 */
function doubtOf(m: Seen, need: number) {
  if (m.profile === 'unknown') return "the picture's colour profile is not one appdyno reads";
  const p = m.pixels;
  if (m.colours === 'pixels' || !p) return undefined;
  const across = [LARGE_NEED, need].some((t) => p.ratio < t !== m.ratio < t);
  if (
    across ||
    p.ratio > m.ratio * 1.05 ||
    p.ratio < m.ratio * 0.85 ||
    Math.abs(yOf(p.bg) - yOf(m.bg)) > 0.01
  )
    return 'the colours on the screen are not the declared ones: a scrim or an overlay?';
  return undefined;
}

/** Whether the text is large: true or false where known, undefined in the band where only its weight would tell. */
function largeOf(size: number | undefined, sizing: Measure['textSize']) {
  if (sizing === 'bounded') return false;
  if (size === undefined) return undefined;
  if (size < LARGE_BOLD) return false;
  return size >= LARGE ? true : undefined;
}

/** The platforms' own readings, by the wire's names: every one but WCAG2ICT's. */
const PLATFORM_READINGS = Reading.shape.name.exclude(['wcag2ict']).options;

/** Apple's and Android's own readings of 18 pt or dp up to 18.662, where WCAG2ICT still calls it small. */
const platformReadings = (ratio: number): Reading[] => [
  { name: 'wcag2ict', largeText: false, need: SMALL_NEED, outcome: 'failed' },
  ...PLATFORM_READINGS.map((name) => ({
    name,
    largeText: true,
    need: LARGE_NEED,
    outcome: ratio < LARGE_NEED ? ('failed' as const) : ('passed' as const),
  })),
];

/**
 * A text's contrast against WCAG 1.4.3, and 1.4.6 as advice. `height`: the text's frame in pt or dp, which bounds its
 * size where none is declared (a line is at least as tall as its font). Under 3:1 fails at any size; between 3 and 4.5
 * the size decides, and where it is not known the finding is a person's. A background of more than one colour fails
 * where even its best does, and is a person's where only its worst does; so is a thin stroke's, whose truth is higher.
 * `hint`: the words are a field's hint, whose contrast under 4.5:1 is for a person to weigh.
 */
export function judgeTextContrast(
  m: Seen | undefined,
  height?: number,
  hint = false,
): Judged | 'passed' {
  if (!m)
    return {
      outcome: 'cantTell',
      confidence: 'needs-human',
      message: 'contrast reported with no ratio',
    };
  const textSize =
    m.textSize ??
    (m.textPt !== undefined
      ? 'declared'
      : height !== undefined && height < LARGE_BOLD
        ? 'bounded'
        : 'unknown');
  const large = largeOf(m.textPt, textSize);
  const [lo, hi] = rangeOf(m);
  // the need where the size tells it; in the band, under 3 fails as large text would
  const known = m.need ?? (large === undefined ? undefined : large ? LARGE_NEED : SMALL_NEED);
  const need = known ?? (lo < LARGE_NEED ? LARGE_NEED : SMALL_NEED);
  const enhanced = large ? ENHANCED.large : ENHANCED.small;
  const measured: Measure = { ...m, need, textSize };
  const advisory = lo < enhanced ? ['1.4.6'] : [];
  const base = { message: words(m), measured, exceptions: { checked: [], open: OPEN } };
  const person = (why?: string, criteria = ['1.4.3']): Judged => ({
    ...base,
    outcome: 'cantTell',
    confidence: 'needs-human',
    criteria,
    ...(criteria.includes('1.4.3') && { advisory }),
    ...(why && { message: `${words(m)}, ${why}` }),
  });
  const doubt = doubtOf(m, need);
  if (doubt) return person(doubt);
  if (hint && lo < SMALL_NEED) return person("a field's hint");
  const fails = (ratio: number) => ratio < LARGE_NEED || (known !== undefined && ratio < known);
  if (fails(hi)) {
    const band = m.textPt !== undefined && m.textPt >= 18 && m.textPt < LARGE_BOLD;
    // bounded under 18.662: at 18 pt or more, or bold, the platforms' own checks take it as large
    const note = textSize === 'bounded' && hi >= LARGE_NEED;
    return {
      ...base,
      ...(note && { message: `${words(m)}; the platforms' own checks pass it at 18 pt, or bold` }),
      outcome: 'failed',
      // in the band only WCAG2ICT's reading fails it, and a frame's bound is no size: neither is certain
      confidence: (band || note) && hi >= LARGE_NEED ? 'likely' : certain(m),
      criteria: ['1.4.3'],
      advisory,
      ...(band && { readings: platformReadings(hi) }),
    };
  }
  if (fails(lo))
    return person(m.other && 'a second colour beside the text: a link, an icon or a caret?');
  // in the band from 18.662 to 23.994 only the weight is not known
  const unknown = m.textPt === undefined ? 'text size not known' : 'its weight not known';
  if (known === undefined && lo < SMALL_NEED) return person(unknown);
  // 1.4.3 is met here; 1.4.6 alone counts only where the standard is of AAA, and from 4.5 the size decides it
  if (advisory.length && large === undefined && lo >= ENHANCED.large)
    return person(unknown, advisory);
  if (advisory.length && hi < enhanced)
    return {
      ...base,
      outcome: 'failed',
      confidence: certain(m),
      criteria: advisory,
    };
  if (advisory.length) return person(undefined, advisory);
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
  const [lo, hi] = rangeOf(m);
  const doubt = doubtOf(m, LARGE_NEED);
  if (lo >= LARGE_NEED && !doubt) return 'passed';
  const measured: Measure = { ...m, need: LARGE_NEED, textSize: 'unknown' };
  if (doubt || hi >= LARGE_NEED)
    return {
      outcome: 'cantTell',
      confidence: 'needs-human',
      message: `icon ${words(m)}${doubt ? `, ${doubt}` : ''}`,
      measured,
    };
  return {
    outcome: 'failed',
    confidence: certain(m),
    message: `icon ${words(m)}`,
    measured,
  };
}
