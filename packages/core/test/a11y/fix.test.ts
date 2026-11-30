import type { ElementKey, Origin } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { A11Y_RULES, FIXES, fixOf, NO_FIX, type Toolkit } from '../../src/index.js';

const TOOLKITS: Toolkit[] = [
  'SwiftUI',
  'UIKit',
  'Compose',
  'Android views',
  'React Native',
  'Flutter',
];
const id = (value: string): ElementKey => ({ kind: 'id', value });
/** 1.5's rules of the 200 % and locale reruns, whose lane merges after this one: once it has, the list goes. */
const SWEEP_LANE = ['lost-at-200', 'overlap-at-200', 'layout-not-mirrored', 'clipped-long-text'];
const by = (framework: Origin['framework'], how: Origin['by'] = 'class'): Origin => ({
  framework,
  by: how,
});

describe('the fix table', () => {
  it('has a row for every rule, or says why not, and a cell for every toolkit in each row', () => {
    for (const rule of A11Y_RULES) {
      const row = FIXES[rule.id];
      expect(row ?? NO_FIX[rule.id], rule.id).toBeDefined();
      if (row)
        for (const t of TOOLKITS)
          expect(row[t].trim().length, `${rule.id} ${t}`).toBeGreaterThan(0);
    }
    // no row for a rule this release does not have, and none left both with a row and a reason
    const ids = new Set(A11Y_RULES.map((r) => r.id));
    expect(Object.keys(FIXES).filter((r) => !ids.has(r) && !SWEEP_LANE.includes(r))).toEqual([]);
    expect(Object.keys(NO_FIX).filter((r) => FIXES[r] ?? !ids.has(r))).toEqual([]);
  });

  it('names APIs, never words to say: no cell holds a quoted phrase', () => {
    // an opening quote after a space, a bracket or an equals sign; an apostrophe inside a word is none
    for (const [rule, row] of Object.entries(FIXES))
      for (const t of TOOLKITS)
        expect(row[t], `${rule} ${t}`).not.toMatch(/(^|[\s(=:])["'][A-Za-z][^"']*["']/);
  });

  it("looks up each rule's cell in the toolkit that drew the element", () => {
    const cell = (rule: string, t: Toolkit) => fixOf(rule, by(t), undefined, ['SwiftUI', 'UIKit']);
    for (const [rule, row] of Object.entries(FIXES))
      for (const t of TOOLKITS)
        expect(cell(rule, t), `${rule} ${t}`).toEqual({ api: row[t], framework: t });
    expect(cell('name', 'React Native')?.api).toBe('accessibilityLabel');
    expect(cell('apple:trait', 'React Native')?.api).toMatch(
      /^accessibilityRole, and accessibilityState/,
    );
    expect(cell('target-size', 'React Native')?.api).toMatch(/^minWidth and minHeight .*hitSlop/);
    expect(cell('name', 'Flutter')?.api).toMatch(/^Semantics\(label:\)/);
    expect(cell('apple:elementDetection', 'Flutter')?.api).toMatch(
      /MergeSemantics, ExcludeSemantics/,
    );
    expect(cell('name', 'Compose')?.api).toMatch(/contentDescription/);
    expect(cell('layout-not-mirrored', 'Flutter')?.api).toMatch(/^EdgeInsetsDirectional/);
    expect(cell('layout-not-mirrored', 'React Native')?.api).toMatch(/I18nManager/);
    expect(cell('layout-not-mirrored', 'Android views')?.api).toMatch(/supportsRtl/);
    expect(FIXES['clipped-long-text']).toBe(FIXES['text-clipped']);
    // Apple's audit's rules share the row of the rule beside them
    expect(FIXES['apple:hitRegion']).toBe(FIXES['target-size']);
    expect(FIXES['apple:sufficientElementDescription']).toBe(FIXES.name);
  });

  it("says the key in each toolkit's words", () => {
    const grep = (t: Toolkit) => fixOf('name', by(t), id('pay'), ['SwiftUI', 'UIKit'])?.grep;
    expect(TOOLKITS.map(grep)).toEqual([
      '.accessibilityIdentifier("pay")',
      'accessibilityIdentifier = "pay"',
      'testTag("pay")',
      '@+id/pay or R.id.pay',
      'testID="pay"',
      "Semantics(identifier: 'pay') or Key('pay')",
    ]);
    // a Compose test tag reads the same as its key of kind testTag
    expect(
      fixOf('name', by('Compose', 'semantics-id'), { kind: 'testTag', value: 'pay' }, [
        'Android views',
        'Compose',
      ])?.grep,
    ).toBe('testTag("pay")');
  });

  it('gives both toolkits, each named, where the origin is unknown', () => {
    expect(fixOf('name', by('unknown', 'none'), id('pay'), ['SwiftUI', 'UIKit'])).toEqual({
      api: 'SwiftUI .accessibilityLabel(_:)',
      framework: 'unknown',
      alt: 'UIKit accessibilityLabel',
      grep: '.accessibilityIdentifier("pay") or accessibilityIdentifier = "pay"',
    });
    expect(
      fixOf('name', by('unknown', 'none'), id('pay'), ['React Native', 'Flutter']),
    ).toMatchObject({
      api: 'React Native accessibilityLabel',
      alt: expect.stringMatching(/^Flutter Semantics\(label:\)/) as unknown,
      grep: `testID="pay" or Semantics(identifier: 'pay') or Key('pay')`,
    });
  });

  it("gives no fix for a web view's element, a rule with no row, and no grep for a key of words", () => {
    expect(fixOf('name', by('web view'), id('pay'), ['SwiftUI', 'UIKit'])).toBeUndefined();
    expect(fixOf('duplicate-name', by('UIKit'), id('pay'), ['SwiftUI', 'UIKit'])).toBeUndefined();
    const words = fixOf('name', by('UIKit'), { kind: 'label', value: 'Pay now' }, [
      'SwiftUI',
      'UIKit',
    ]);
    expect(words).toEqual({ api: 'accessibilityLabel', framework: 'UIKit' });
    // the element's words are never what a fix says
    expect(JSON.stringify(words)).not.toContain('Pay now');
  });
});
