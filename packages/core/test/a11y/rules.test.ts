import { CRITERIA } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import {
  A11Y_RULES,
  compressCriteria,
  countedCriteria,
  cutDown,
  evaluate,
  expandCriteria,
  judgeTarget,
  judgeTextContrast,
  scanSummary,
  spacingMeets,
} from '../../src/index.js';
import { CONTEXT, OBSERVED } from './screen.js';

const box = (x: number, y: number, width: number, height = width) => ({ x, y, width, height });
const grey = (ratio: number, more = {}) =>
  ({ kind: 'contrast', ratio, fg: '#777777', bg: '#FFFFFF', colours: 'pixels', ...more }) as const;

describe('a target', () => {
  it('under 24 fails 2.5.8 where its circle meets another, and is the platform’s alone where it is clear', () => {
    const me = box(0, 0, 20);
    // two 24 circles meet where their middles are under 24 apart: 23 are, 25 are not
    expect(spacingMeets(me, [box(23, 0, 20)])).toBe(true);
    expect(spacingMeets(me, [box(25, 0, 20)])).toBe(false);
    expect(spacingMeets(me, [box(40, 0, 20)])).toBe(false);
    // a large target 11 from the middle is inside the circle
    expect(spacingMeets(me, [box(21, -50, 100)])).toBe(true);
    expect(judgeTarget(me, { unit: 'dp', others: [box(23, 0, 20)] })).toMatchObject({
      outcome: 'failed',
      confidence: 'likely',
      criteria: ['2.5.8'],
      advisory: ['2.5.5'],
    });
    expect(judgeTarget(me, { unit: 'dp', others: [] })).toMatchObject({
      class: 'platform',
      criteria: [],
      exceptions: { checked: ['spacing: clear'] },
    });
  });

  it("from 24 is short of the platform's own size, Apple's 44 pt or Android's 48 dp, and over it no finding", () => {
    expect(judgeTarget(box(0, 0, 30), { unit: 'pt', others: [] })).toMatchObject({
      class: 'platform',
      guidance: 'under 44 pt',
    });
    expect(judgeTarget(box(0, 0, 46), { unit: 'pt', others: [] })).toBe('passed');
    expect(judgeTarget(box(0, 0, 46), { unit: 'dp', others: [] })).toMatchObject({
      guidance: 'under 48 dp',
      criteria: [],
    });
    // Android's bar is its checks' own, rounded: 47.6 dp is 48
    expect(judgeTarget(box(0, 0, 47.6), { unit: 'dp', others: [] })).toBe('passed');
    // a frame in whole points just at 24 may be under it: a person's where its circle meets another, never passed
    expect(
      judgeTarget(box(0, 0, 24), { unit: 'pt', others: [box(25, 0, 20)], slack: 1 }),
    ).toMatchObject({
      outcome: 'cantTell',
      criteria: ['2.5.8'],
    });
    // and where a large one is 18 from its middle, clear: the platform's alone
    expect(
      judgeTarget(box(0, 0, 24), { unit: 'pt', others: [box(10, 30, 30)], slack: 1 }),
    ).toMatchObject({
      outcome: 'failed',
      class: 'platform',
      criteria: [],
      exceptions: { checked: ['spacing: clear'] },
    });
    // a platform's audit that names a target its own size or over: its hit area is not the frame
    expect(judgeTarget(box(0, 0, 50), { unit: 'pt', others: [], reported: true })).toMatchObject({
      outcome: 'cantTell',
      class: 'platform',
    });
  });

  it('is said truncated toward failing: 23.999 is 23.99, never 24', () => {
    expect(cutDown(23.999, 2)).toBe(23.99);
    expect(
      (judgeTarget(box(0, 0, 23.999), { unit: 'dp', others: [] }) as { message: string }).message,
    ).toBe('23.99×23.99 dp');
  });
});

describe("a text's contrast", () => {
  it('under 4.5 fails where the frame bounds the size, and prints the value cut toward failing', () => {
    expect(judgeTextContrast(grey(4.49995), 16)).toMatchObject({
      outcome: 'failed',
      confidence: 'likely',
      message: "4.4999:1 #777777 on #FFFFFF; the platforms' own checks pass it at 18 pt, or bold",
    });
    expect(judgeTextContrast(grey(4.54222), 16)).toMatchObject({ criteria: ['1.4.6'] });
  });

  it('between 3 and 4.5 with no size known is a person’s, and under 3 fails at any size', () => {
    expect(judgeTextContrast(grey(3.5), 30)).toMatchObject({
      outcome: 'cantTell',
      confidence: 'needs-human',
    });
    // from 4.5 1.4.3 is met, and 1.4.6 is a person's too where the size is not known: large text meets it at 4.5
    expect(judgeTextContrast(grey(5), 30)).toMatchObject({
      outcome: 'cantTell',
      criteria: ['1.4.6'],
    });
    expect(judgeTextContrast(grey(5), 16)).toMatchObject({
      outcome: 'failed',
      criteria: ['1.4.6'],
    });
    expect(judgeTextContrast(grey(2.99535), 30)).toMatchObject({
      outcome: 'failed',
      measured: { need: 3 },
    });
    expect(judgeTextContrast(grey(3.5), 17)).toMatchObject({
      outcome: 'failed',
      measured: { textSize: 'bounded', need: 4.5 },
    });
  });

  it('by a declared size: large from 23.994, and 18 to 18.662 small with the platforms’ readings beside', () => {
    expect(judgeTextContrast(grey(3.5, { textPt: 24 }))).toMatchObject({ criteria: ['1.4.6'] });
    expect(judgeTextContrast(grey(3.5, { textPt: 20 }))).toMatchObject({ outcome: 'cantTell' });
    expect(judgeTextContrast(grey(3.5, { textPt: 18 }))).toMatchObject({
      outcome: 'failed',
      readings: [
        { name: 'wcag2ict', outcome: 'failed' },
        { name: 'apple-hig', outcome: 'passed' },
        { name: 'android-checks', outcome: 'passed' },
      ],
    });
    // declared colours the picture agrees with are what the app set: certain; unseen, only likely
    const declared = { colours: 'declared', pixels: { ratio: 1.95, bg: '#FFFFFF' } } as const;
    expect(judgeTextContrast(grey(2, declared), 16)).toMatchObject({ confidence: 'certain' });
    expect(judgeTextContrast(grey(2, { colours: 'declared' }), 16)).toMatchObject({
      confidence: 'likely',
    });
  });
});

describe('the untested list', () => {
  const aa = countedCriteria('wcag22-aa').map((c) => c.sc);

  it('is written by guideline and runs, and read back whole', () => {
    expect(compressCriteria(['1.4.1', '1.4.2', '1.4.4', '1.4.10', '1.4.12', '1.4.13'], aa)).toBe(
      '1.4.1-2,4,10,12-13',
    );
    expect(compressCriteria(['2.2.1', '2.2.2', '2.3.1'], aa)).toBe('2.2.* 2.3.1');
    expect(expandCriteria(compressCriteria(aa, aa), aa)).toEqual(aa);
    expect(compressCriteria(aa, aa)).toHaveLength(compressCriteria(aa, aa).length);
  });
});

describe('the rule table', () => {
  it('has every rule the standards map gives this release, and maps each to criteria the map holds', () => {
    const mapped = CRITERIA.flatMap((c) =>
      c.checks.filter((k) => k.status === 'shipped' || k.status === 'core').map((k) => k.rule),
    );
    const ids = A11Y_RULES.map((r) => r.id);
    expect([...new Set(mapped)].filter((r) => !ids.includes(r))).toEqual([]);
    for (const r of A11Y_RULES) {
      if (r.class !== 'wcag') expect(r.criteria, r.id).toEqual([]);
      for (const sc of r.criteria)
        expect(
          CRITERIA.find((c) => c.sc === sc)?.checks.map((k) => k.rule),
          `${r.id} ${sc}`,
        ).toContain(r.id);
    }
  });
});

describe('the words of a scan', () => {
  const BANNED =
    /complian|conformant|\bconforms?\b|\bpass(es|ed)?\b|fully accessible|accessible app|certif|uyumlu|uygundur|erişilebilirdir/i;

  it('never say a screen passes or conforms, whatever was found', () => {
    const scans = [
      evaluate(OBSERVED, CONTEXT).scan,
      evaluate({ ...OBSERVED, issues: [] }, CONTEXT).scan,
      evaluate(OBSERVED, { ...CONTEXT, standard: 'wcag22-aaa' }).scan,
      evaluate(OBSERVED, {
        ...CONTEXT,
        standard: 'wcag20-aa',
        last: evaluate(OBSERVED, CONTEXT).record,
      }).scan,
    ];
    for (const scan of scans) {
      const words = [
        ...scanSummary(scan, { unit: 'dp', app: 'a', folder: '/tmp/a11y' }).map((l) =>
          l.replace('Not a conformance result.', ''),
        ),
        ...scan.issues.flatMap((f) => [
          f.message,
          f.guidance ?? '',
          ...(f.exceptions?.checked ?? []),
          ...(f.exceptions?.open ?? []),
        ]),
        ...scan.rules.map((r) => r.why ?? ''),
      ];
      for (const w of words) expect(w).not.toMatch(BANNED);
    }
    expect(
      scanSummary(evaluate({ ...OBSERVED, issues: [] }, CONTEXT).scan, { unit: 'dp' })[0],
    ).toContain(': 0 failed, 0 for a person;');
  });
});
