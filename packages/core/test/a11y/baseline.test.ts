import { describe, expect, it } from 'vitest';
import {
  A11yBaseline,
  baselineLine,
  baselineNote,
  baselineText,
  EMPTY_BASELINE,
  evaluate,
  must,
  parseBaseline,
  scanSummary,
  utcDay,
  withBaseline,
  type EvaluateContext,
} from '../../src/index.js';
import { CONTEXT, ELEMENTS, OBSERVED } from './screen.js';

const TODAY = '2026-11-30';
const scanOf = (ctx: Partial<EvaluateContext> = {}, observed = OBSERVED) =>
  evaluate(observed, { ...CONTEXT, ...ctx });
const written = (b = EMPTY_BASELINE, e = scanOf()) => {
  const out = withBaseline(e.scan, e.record, b, { file: 'b.json', today: TODAY, write: true });
  return { ...out, base: out.written ?? EMPTY_BASELINE };
};
const against = (b: A11yBaseline, e = scanOf()) =>
  withBaseline(e.scan, e.record, b, { file: 'b.json', today: TODAY }).scan;
const by = (rule: string) => scanOf().scan.issues.find((f) => f.rule === rule)?.id ?? '';

describe('an accessibility baseline file', () => {
  it('holds each finding by id, rule, criteria and anchor, sorted, and the same bytes when written again', () => {
    const { base, scan } = written();
    expect(base.findings).toHaveLength(OBSERVED.issues.length);
    expect(base.findings.find((f) => f.rule === 'text-contrast')).toEqual({
      id: by('text-contrast'),
      platform: 'android',
      app: 'dev.appdyno.fixture',
      standard: 'wcag22-aa',
      rule: 'text-contrast',
      criteria: ['1.4.3'],
      anchor: '#a11y_faint',
    });
    const text = baselineText(base);
    // in any order it is written in one
    expect(baselineText({ ...base, findings: base.findings.toReversed() })).toBe(text);
    expect(baselineText(parseBaseline(text))).toBe(text);
    // written again from the same screen, nothing changes
    expect(baselineText(written(base).base)).toBe(text);
    const rules = parseBaseline(text).findings.map((f) => f.rule);
    expect(rules).toEqual(rules.toSorted());
    expect(scan.baseline).toMatchObject({ new: [], known: 7, waived: 0, fixed: [] });
    expect(scan.baseline?.written?.added).toHaveLength(7);
    expect(text.startsWith('{\n  "version": 1,\n  "findings": [\n    {\n      "id": ')).toBe(true);
  });

  it('writes nothing a person typed or the device is: no words, values, place, serial or model', () => {
    const typed = 'ayse.yilmaz@example.com';
    const elements = ELEMENTS.map((e, i) =>
      i === 1
        ? { ...e, text: 'Ayşe Yılmaz', label: typed }
        : i === 5
          ? { ...e, text: '+90 555 123 45 67', placeholder: 'Kadıköy' }
          : e,
    );
    const observed = {
      ...OBSERVED,
      issues: OBSERVED.issues.map((x, i) =>
        i === 0 ? { ...x, element: { c: x.element?.c ?? '', t: 'Ayşe Yılmaz', d: typed } } : x,
      ),
    };
    const e = scanOf(
      {
        elements,
        device: { serial: 'R5CT31ABCDE', os: '16', model: 'SM-S921B', virtual: false },
      },
      observed,
    );
    // the scan holds them, as the answer and scan.json show what was on the screen
    expect(JSON.stringify(e.scan)).toContain('Ayşe Yılmaz');
    const text = baselineText(written(EMPTY_BASELINE, e).base);
    for (const word of [
      'Ayşe',
      typed,
      '555',
      'Kadıköy',
      'R5CT31ABCDE',
      'SM-S921B',
      '1.6671',
      '#C8C8C8',
      'Faint',
      'Add',
      'rect',
      'message',
      'label',
      '2026-11-29',
    ])
      expect(text, word).not.toContain(word);
    const fields = new Set(parseBaseline(text).findings.flatMap((f) => Object.keys(f)));
    expect([...fields].sort()).toEqual(
      ['anchor', 'app', 'criteria', 'id', 'platform', 'rule', 'standard'].sort(),
    );
  });

  it("hides the secrets an element's identifier was built from, as a label's, and matches it so hidden", () => {
    const email = 'ayse.yilmaz@example.com';
    const token = 'tok_9f8e7d6c5b4a3210';
    // as an answer hides a session's secrets
    const clean = (s: string) => [email, token].reduce((t, x) => t.split(x).join('•••'), s);
    const elements = ELEMENTS.map((e) =>
      e.identifier?.endsWith('/a11y_faint')
        ? { ...e, identifier: `dev.appdyno.fixture:id/row_${email}_${token}` }
        : e,
    );
    const e = scanOf({ elements });
    const write = (b = EMPTY_BASELINE) =>
      withBaseline(e.scan, e.record, b, { file: 'b.json', today: TODAY, write: true, clean });
    const base = must(write().written, 'the file written');
    const text = baselineText(base);
    expect(text).not.toContain(email);
    expect(text).not.toContain(token);
    expect(base.findings.find((f) => f.rule === 'text-contrast')?.anchor).toBe('#row_•••_•••');
    // the next scan of the same screen finds it known, and writes no byte of it again
    const again = withBaseline(e.scan, e.record, base, { file: 'b.json', today: TODAY, clean });
    expect(again.scan.baseline).toMatchObject({ new: [], known: 7, fixed: [] });
    expect(baselineText(must(write(base).written, 'the file written again'))).toBe(text);
  });

  it('refuses a field it does not know, a date that is none, a waiver with no reason or target, a newer version', () => {
    const file = (o: object) => JSON.stringify({ version: 1, ...o });
    expect(parseBaseline(file({}))).toEqual(EMPTY_BASELINE);
    const refused = (text: string) => expect(() => parseBaseline(text)).toThrow();
    refused(file({ notes: 'x' }));
    refused(file({ waivers: [{ rule: 'text-contrast', reason: 'brand', expiry: '2027-01-01' }] }));
    refused(file({ waivers: [{ rule: 'text-contrast', reason: 'brand', expires: '31.03.2027' }] }));
    refused(file({ waivers: [{ rule: 'text-contrast', reason: '  ' }] }));
    refused(file({ waivers: [{ anchor: '#promo', reason: 'brand' }] }));
    refused(file({ waivers: [{ id: 'k3', reason: 'too short to be an id' }] }));
    refused(
      file({ findings: [{ ...written().base.findings[0], label: 'Faint text' }] as object[] }),
    );
    refused(JSON.stringify({ version: 2 }));
    refused('{ "version": 1, ');
  });
});

describe('a scan against the baseline', () => {
  it('counts a finding not in it as new, first, and lists only the new ones in the answer', () => {
    const { base } = written(
      EMPTY_BASELINE,
      scanOf({}, { ...OBSERVED, issues: OBSERVED.issues.slice(1) }),
    );
    const scan = against(base);
    expect(scan.baseline).toMatchObject({ new: [by('text-contrast')], known: 6, waived: 0 });
    expect(scan.issues[0]).toMatchObject({ rule: 'text-contrast', baseline: 'new' });
    expect(scan.issues.slice(1).every((f) => f.baseline === 'known')).toBe(true);
    const text = scanSummary(scan, { unit: 'dp', rewrite: 'accessibility_baseline' });
    expect(text[0]).toContain('3 failed, 1 for a person');
    expect(text[1]).toBe('against b.json: new 1; known 6; waived 0');
    // what to change for the new one alone, as the known ones' lines are not listed
    expect(text.slice(2, -1)).toEqual([
      expect.stringMatching(/^F \w+ 1\.4\.3 likely 1\.6671:1/) as string,
      'fix text-contrast: Android views android:textColor or the theme colour',
    ]);
  });

  it('calls one fixed whose element is still there and whose rule ran, and says nothing of one whose element is gone', () => {
    const { base } = written();
    const fixed = OBSERVED.issues.filter((x) => x.rule !== 'text-contrast');
    expect(against(base, scanOf({}, { ...OBSERVED, issues: fixed })).baseline).toMatchObject({
      new: [],
      known: 6,
      fixed: [by('text-contrast')],
    });
    // the faint text is not on this screen at all: the file holds many screens
    const elsewhere = scanOf(
      { elements: ELEMENTS.filter((_, i) => i !== 1) },
      { ...OBSERVED, issues: fixed },
    );
    expect(against(base, elsewhere).baseline?.fixed).toEqual([]);
    // a scan the device cut short calls nothing fixed
    const cut = scanOf({}, { ...OBSERVED, issues: fixed, truncated: true });
    expect(against(base, cut).baseline?.fixed).toEqual([]);
    expect(
      baselineLine(
        must(against(base, scanOf({}, { ...OBSERVED, issues: fixed })).baseline, 'a baseline'),
        '--update-baselines',
      ),
    ).toBe(
      `against b.json: new 0; known 6; waived 0; fixed ${by('text-contrast')}, in it and gone now: --update-baselines takes them out`,
    );
  });

  it("compares only with its own platform, app and standard, and a write keeps the others'", () => {
    const { base } = written();
    const ios = scanOf({ platform: 'ios' });
    expect(against(base, ios).baseline).toMatchObject({ known: 0, fixed: [] });
    expect(against(base, scanOf({ standard: 'wcag21-aa' })).baseline?.known).toBe(0);
    expect(against(base, scanOf({ app: { id: 'org.other' } })).baseline?.known).toBe(0);
    const both = written(base, ios).base;
    expect(both.findings).toHaveLength(14);
    expect(against(both).baseline).toMatchObject({ new: [], known: 7 });
    // the iOS one fixed on iOS leaves Android's as it was
    const fixed = scanOf({ platform: 'ios' }, { ...OBSERVED, issues: OBSERVED.issues.slice(1) });
    const after = written(both, fixed);
    expect(after.scan.baseline?.written).toEqual({ added: [], removed: [expect.any(String)] });
    expect(after.base.findings.filter((f) => f.platform === 'android')).toHaveLength(7);
    expect(after.base.findings.filter((f) => f.platform === 'ios')).toHaveLength(6);
  });
});

describe('a waiver', () => {
  const base = (...waivers: A11yBaseline['waivers']) => ({ ...EMPTY_BASELINE, waivers });

  it('lets a finding through by its id, or by its rule and an anchor with *, until the day it names', () => {
    const contrast = by('text-contrast');
    expect(against(base({ id: contrast, reason: 'brand colour' })).baseline).toMatchObject({
      new: expect.not.arrayContaining([contrast]) as string[],
      waived: 1,
    });
    const glob = against(
      base({ rule: 'text-*', anchor: '#a11y_*', reason: 'the clip is a design' }),
    );
    expect(glob.baseline?.waived).toBe(3);
    expect(
      glob.issues
        .filter((f) => f.baseline === 'waived')
        .map((f) => f.rule)
        .sort(),
    ).toEqual(['text-clipped', 'text-clipped', 'text-contrast']);
    // the day it names counts, in UTC
    expect(against(base({ id: contrast, reason: 'r', expires: TODAY })).baseline?.waived).toBe(1);
    expect(utcDay(new Date('2026-11-30T23:30:00-05:00'))).toBe('2026-12-01');
  });

  it('counts for nothing once it ran out, and says so', () => {
    const contrast = by('text-contrast');
    const old = base({ rule: 'text-contrast', reason: 'brand colour', expires: '2026-11-29' });
    const scan = against(old);
    expect(scan.baseline).toMatchObject({ waived: 0, expired: ['text-contrast (2026-11-29)'] });
    expect(scan.baseline?.new).toContain(contrast);
    const line = baselineLine(must(scan.baseline, 'a baseline'), 'x');
    expect(line).toContain('waivers run out: text-contrast (2026-11-29)');
    // by itself, what the file asks to be looked at; a file that asks for nothing has no note
    const note = baselineNote(must(scan.baseline, 'a baseline'), 'x');
    expect(note).toBe('waivers run out: text-contrast (2026-11-29)');
    expect(line.endsWith(`; ${note}`)).toBe(true);
    expect(baselineNote({ ...must(scan.baseline, 'a baseline'), expired: [] }, 'x')).toBe('');
  });

  it('keeps what it lets through out of the findings a write puts in, so its end makes them new', () => {
    const contrast = by('text-contrast');
    const live = base({
      id: contrast,
      reason: 'brand colour',
      expires: '2026-12-31',
      by: 'design',
    });
    const { base: kept, scan } = written(live);
    expect(kept.findings.map((f) => f.id)).not.toContain(contrast);
    expect(kept.waivers).toEqual(live.waivers);
    expect(scan.baseline).toMatchObject({ known: 6, waived: 1 });
    const later = withBaseline(scanOf().scan, scanOf().record, kept, {
      file: 'b.json',
      today: '2027-01-01',
    }).scan;
    expect(later.baseline).toMatchObject({
      new: [contrast],
      expired: [`${contrast} (2026-12-31)`],
    });
    // a finding in the file a waiver now covers comes out of it on the next write
    const { base: all } = written();
    const again = written({ ...all, waivers: live.waivers });
    expect(again.scan.baseline?.written).toEqual({ added: [], removed: [contrast] });
    expect(baselineText(again.base)).toContain('"by": "design"');
  });
});
