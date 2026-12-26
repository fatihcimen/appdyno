import type { AuditResult } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import {
  evaluate,
  expandCriteria,
  countedCriteria,
  must,
  scanCounts,
  scanSummary,
} from '../../src/index.js';
import { CONTEXT, el, ELEMENTS, OBSERVED } from './screen.js';

const sc = (s: Parameters<typeof countedCriteria>[0]) => countedCriteria(s).map((c) => c.sc);

describe("the fixture's accessibility screen", () => {
  const { scan } = evaluate(OBSERVED, CONTEXT);
  const text = scanSummary(scan, { unit: 'dp', app: 'dev.appdyno.fixture' });

  it('says three failed, one for a person, and the 47 criteria it did not test', () => {
    expect(text[0]).toBe(
      'WCAG 2.2 AA, this screen: 3 failed, 1 for a person; 8 of 55 criteria tested, 47 not. Not a conformance result.',
    );
    // the same numbers by themselves, for a window that says them in its own words
    expect(scanCounts(scan)).toEqual({ failed: 3, person: 1, tested: 8, criteria: 55 });
    expect(scan.tested).toEqual([
      '1.1.1',
      '1.3.1',
      '1.4.3',
      '1.4.11',
      '2.4.6',
      '2.5.8',
      '3.3.2',
      '4.1.2',
    ]);
    // a11y-core §1.5's line, with 2.1 and 3.2 as `*`, since every criterion of each that WCAG 2.2 AA counts is in it
    expect(text.at(-1)).toBe(
      'not tested: 1.2.* 1.3.2-5 1.4.1-2,4-5,10,12-13 2.1.* 2.2.* 2.3.1 2.4.1-5,7,11 2.5.1-4,7 3.1.* 3.2.* 3.3.1,3-4,7-8 4.1.3',
    );
    expect(
      expandCriteria(text.at(-1)?.slice('not tested: '.length) ?? '', sc('wcag22-aa')),
    ).toEqual(scan.untested);
    expect(scan.untested).toHaveLength(47);
  });

  it('gives each WCAG finding a line, failed and certain first, and folds the rest into one', () => {
    const lines = text.slice(1, -1).map((l) => l.replace(/^([F?]) \w+ /, '$1 <id> '));
    expect(lines).toEqual([
      'F <id> 1.1.1,4.1.2 certain image control, no name id/a11y_icon',
      'F <id> 1.4.3 likely 1.6671:1 #C8C8C8 on #FFFFFF id/a11y_faint "Faint text"',
      'F <id> 1.4.11 likely icon 1.2961:1 #E2E2E2 on #FFFFFF id/a11y_faint_icon',
      '? <id> 2.4.6 needs-human 2 controls are read as "add" id/a11y_add_1',
      // the API to change, a line a rule, in the toolkit that drew them: views, by a class Compose did not flag
      'fix name: Android views android:contentDescription or setContentDescription',
      'fix text-contrast: Android views android:textColor or the theme colour',
      'fix nontext-contrast: Android views app:tint',
      'also: platform 1 (under 48 dp: id/a11y_small); best practice 2 (cut at the default size: id/a11y_cut id/a11y_ellipsized)',
    ]);
    // what is not listed is named where it is: the tool's data holds only what the lines do
    const two = (folder?: string) =>
      scanSummary(scan, { unit: 'dp', max: 2, ...(folder && { folder }) });
    expect(two()).toContain('(+2 more, not listed: dir keeps every one)');
    expect(two('/x/a11y-1')).toContain('(+2 more in /x/a11y-1/scan.json)');
  });

  it('counts each criterion by its rules: inapplicable where a rule found nothing to apply to', () => {
    const of = (c: string) => scan.criteria.find((x) => x.sc === c)?.outcome;
    expect(of('1.4.3')).toBe('failed');
    expect(of('2.4.6')).toBe('cantTell');
    expect(of('2.5.8')).toBe('passed');
    expect(of('1.3.1')).toBe('inapplicable');
    expect(of('1.4.4')).toBe('untested');
    // the sweep's rules wait for it, saying so
    const waits = scan.rules.find((r) => r.rule === 'clipped-at-200');
    expect(waits?.ran).toBe(false);
    expect(waits?.why).toContain('settings');
    // an audit stopped at its limit passes nothing it did not name
    const cut = evaluate({ ...OBSERVED, truncated: true }, CONTEXT).scan;
    expect(cut.criteria.find((x) => x.sc === '2.5.8')?.outcome).toBe('cantTell');
    expect(cut.rules.find((r) => r.rule === 'target-size')).toMatchObject({ passed: 0 });
  });

  it('never names a WCAG criterion of a platform or best-practice finding', () => {
    for (const f of scan.issues.filter((x) => x.class !== 'wcag')) expect(f.criteria).toEqual([]);
    expect(scan.issues.find((f) => f.rule === 'target-size')).toMatchObject({
      class: 'platform',
      advisory: ['2.5.5'],
      guidance: 'under 48 dp',
    });
  });
});

describe('a standard', () => {
  it('counts 55, 50, 38 and 86 criteria', () => {
    expect(
      [sc('wcag22-aa'), sc('wcag21-aa'), sc('wcag20-aa'), sc('wcag22-aaa')].map((l) => l.length),
    ).toEqual([55, 50, 38, 86]);
  });

  it('names AAA as advice under AA, and counts it under AAA', () => {
    const faint: AuditResult = {
      ...OBSERVED,
      issues: [
        {
          ...must(OBSERVED.issues[0], 'an issue'),
          measured: {
            kind: 'contrast',
            ratio: 5.2,
            fg: '#666666',
            bg: '#FFFFFF',
            colours: 'pixels',
          },
        },
      ],
    };
    expect(evaluate(faint, CONTEXT).scan.issues).toEqual([]);
    const aaa = evaluate(faint, { ...CONTEXT, standard: 'wcag22-aaa' }).scan;
    expect(aaa.issues).toMatchObject([{ class: 'wcag', criteria: ['1.4.6'], outcome: 'failed' }]);
    // a 24 dp target misses 2.5.5, which AAA counts
    const small = evaluate(
      { ...OBSERVED, issues: [must(OBSERVED.issues[2], 'an issue')] },
      { ...CONTEXT, standard: 'wcag22-aaa' },
    );
    expect(small.scan.issues).toMatchObject([{ class: 'wcag', criteria: ['2.5.5'] }]);
  });

  it("leaves a criterion of a later WCAG to the platform's guidance, or out", () => {
    const tiny: AuditResult = {
      ...OBSERVED,
      issues: [
        {
          type: 'hitRegion',
          rule: 'target-size',
          message: 'm',
          b: [40, 300, 52, 312],
          source: 'appdyno',
          measured: { kind: 'target', width: 12, height: 12, unit: 'dp', hit: 'view-bounds' },
        },
      ],
    };
    const els = [...ELEMENTS, el('android.widget.Button', [40, 300, 12, 12], { clickable: true })];
    expect(evaluate(tiny, { ...CONTEXT, elements: els }).scan.issues).toMatchObject([
      { class: 'wcag', criteria: ['2.5.8'] },
    ]);
    // 2.5.8 is WCAG 2.2's: under 2.1 the target is short of Android's 48 dp alone
    expect(
      evaluate(tiny, { ...CONTEXT, elements: els, standard: 'wcag21-aa' }).scan.issues,
    ).toMatchObject([{ class: 'platform', criteria: [], guidance: 'under 48 dp' }]);
    // 1.4.11 is WCAG 2.1's: under 2.0 there is no finding of it
    const icon = { ...OBSERVED, issues: [must(OBSERVED.issues[3], 'an issue')] };
    expect(evaluate(icon, { ...CONTEXT, standard: 'wcag20-aa' }).scan.issues).toEqual([]);
  });
});

describe('an observation', () => {
  it('asked for by kind runs only the rules of that kind', () => {
    const { scan } = evaluate(OBSERVED, { ...CONTEXT, types: ['contrast'] });
    expect(scan.tested).toEqual(['1.4.3']);
    expect(scan.rules.find((r) => r.rule === 'name')).toMatchObject({
      ran: false,
      why: 'not asked for',
    });
  });

  it('of a target measured with no place is judged by its size from 24, and is a person’s under it', () => {
    const of = (width: number) =>
      evaluate(
        {
          ...OBSERVED,
          issues: [
            {
              type: 'hitRegion',
              rule: 'target-size',
              message: 'm',
              element: { c: 'android.widget.Button', t: 'Go' },
              source: 'appdyno',
              measured: { kind: 'target', width, height: width, unit: 'dp', hit: 'view-bounds' },
            },
          ],
        },
        CONTEXT,
      ).scan.issues;
    expect(of(40)).toMatchObject([
      { outcome: 'failed', class: 'platform', criteria: [], message: '40×40 dp' },
    ]);
    // under 24 the spacing test needs where it is
    expect(of(20)).toMatchObject([
      { outcome: 'cantTell', class: 'wcag', criteria: ['2.5.8'], message: 'm', label: 'Go' },
    ]);
  });

  it('of a target with no place, no size and no element says it names no element once', () => {
    const issue = { type: 'hitRegion', rule: 'XCUIAccessibilityAuditType.hitRegion' } as const;
    const { scan } = evaluate(
      { ...OBSERVED, issues: [{ ...issue, message: 'Hit area is too small' }] },
      { ...CONTEXT, platform: 'ios', unit: 'pt' },
    );
    expect(scan.issues).toMatchObject([
      { rule: 'apple:hitRegion', message: 'Hit area is too small, no element' },
    ]);
  });

  it("of Apple's audit that a text of a sentence is a small target is a person's, as a text takes no tap", () => {
    const at = (c: string, b: [number, number, number, number], t: string) => ({
      type: 'hitRegion' as const,
      rule: 'XCUIAccessibilityAuditType.hitRegion',
      message: 'Hit area is too small',
      b,
      element: { c, t },
    });
    const { scan } = evaluate(
      {
        ...OBSERVED,
        issues: [
          at('Link', [66, 593, 83, 610], '[c]'),
          at('StaticText', [79, 595, 84, 614], '.'),
          at('StaticText', [18, 660, 143, 690], 'Capital city'),
        ],
      },
      {
        ...CONTEXT,
        platform: 'ios',
        unit: 'pt',
        elements: [
          { type: 'Other', rect: { x: 0, y: 0, width: 402, height: 874 } },
          el('Link', [66, 593, 17, 17], { clickable: true, text: '[c]' }),
          el('StaticText', [79, 595, 5, 19], { text: '.' }),
          el('StaticText', [18, 660, 125, 30], { text: 'Capital city' }),
          el('Link', [84, 593, 20, 17], { clickable: true, text: '[d]' }),
        ],
      },
    );
    expect(scan.issues.map((f) => [f.label, f.outcome, f.confidence, f.class])).toEqual([
      ['[c]', 'failed', 'likely', 'wcag'],
      ['.', 'cantTell', 'needs-human', 'wcag'],
      ['Capital city', 'cantTell', 'needs-human', 'platform'],
    ]);
  });

  it("of Apple's audit is that engine's, its contrast a person's and an element it names with no label failed", () => {
    const r: AuditResult = {
      engine: 'platform',
      truncated: false,
      elapsedMs: 900,
      issues: [
        {
          type: 'contrast',
          rule: 'XCUIAccessibilityAuditType.contrast',
          message: 'Contrast nearly passed',
          b: [40, 100, 440, 116],
          element: { c: 'StaticText', t: 'Faint text' },
        },
        {
          type: 'sufficientElementDescription',
          rule: 'XCUIAccessibilityAuditType.sufficientElementDescription',
          message: 'Element has no description',
          b: [40, 200, 100, 260],
          element: { c: 'Button' },
        },
        {
          type: 'elementDetection',
          rule: 'XCUIAccessibilityAuditType.elementDetection',
          message: 'Element may not be detected',
        },
      ],
    };
    const els = [
      ELEMENTS[0],
      el('StaticText', [40, 100, 400, 16], { text: 'Faint text' }),
      el('Button', [40, 200, 60, 60], { clickable: true, identifier: 'icon' }),
    ].filter((e) => !!e);
    const { scan } = evaluate(r, { ...CONTEXT, platform: 'ios', unit: 'pt', elements: els });
    expect(scan.issues.map((f) => [f.rule, f.outcome, f.confidence, f.source])).toEqual([
      ['apple:sufficientElementDescription', 'failed', 'likely', 'apple-audit'],
      ['apple:contrast', 'cantTell', 'needs-human', 'apple-audit'],
      ['apple:elementDetection', 'cantTell', 'needs-human', 'apple-audit'],
    ]);
    // an issue Apple gives no element for is kept, and says so
    expect(scan.issues[2]).toMatchObject({ message: 'Element may not be detected, no element' });
    expect(scan.issues[2]?.key).toBeUndefined();
    expect(scanSummary(scan, { unit: 'pt' })[1]).toMatch(
      /^F \w+ 4.1.2 likely Element has no description #icon$/,
    );
  });
});
