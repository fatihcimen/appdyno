import type { AuditIssue, SweepVariant } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import {
  a11yOfRun,
  evaluate,
  must,
  runAuditOf,
  scanSummary,
  sweepLine,
  sweepScan,
  baselineText,
  EMPTY_BASELINE,
  FIXES,
  parseBaseline,
  variantFindings,
  withBaseline,
  type A11yBaseline,
  type OriginEvidence,
  type Swept,
  type UiElement,
  type VariantSwept,
} from '../../src/index.js';
import { CONTEXT, el } from './screen.js';

const id = (name: string) => `dev.appdyno.fixture:id/${name}`;
const text = (name: string, r: [number, number, number, number], t = name, more = {}) =>
  el('android.widget.TextView', r, { identifier: id(name), text: t, ...more });
const button = (name: string, r: [number, number, number, number]) =>
  el('android.widget.Button', r, { identifier: id(name), text: name, clickable: true });
const ROOT: UiElement = {
  type: 'android.widget.FrameLayout',
  rect: { x: 0, y: 0, width: 1080, height: 2400 },
};
const clip = (e: UiElement, chars = 20, hidden = 6): AuditIssue => {
  const r = e.rect ?? { x: 0, y: 0, width: 0, height: 0 };
  return {
    b: [r.x, r.y, r.x + r.width, r.y + r.height],
    element: { c: e.type, ...(e.identifier && { id: e.identifier }), ...(e.text && { t: e.text }) },
    source: 'appdyno',
    type: 'textClipped',
    rule: 'text-clipped',
    message: `${String(hidden)} of ${String(chars)} characters are not shown`,
    measured: { kind: 'clip', chars, hidden },
  };
};
const contrast = (e: UiElement): AuditIssue => ({
  ...clip(e),
  type: 'contrast',
  rule: 'text-contrast',
  message: 'text contrast',
  measured: { kind: 'contrast', ratio: 2.1, fg: '#AAAAAA', bg: '#FFFFFF', colours: 'pixels' },
});

const swept = (
  elements: UiElement[],
  issues: AuditIssue[] = [],
  variant?: SweepVariant,
  window = { w: 1080, h: 2400 },
): Swept => ({
  ...evaluate(
    { engine: 'rules', truncated: false, elapsedMs: 1, issues },
    { ...CONTEXT, elements, ...(variant && { variant }) },
  ),
  elements,
  window,
});
const under = (
  setting: SweepVariant['setting'],
  value: string,
  elements: UiElement[],
  issues: AuditIssue[] = [],
  more: Partial<VariantSwept> = {},
): VariantSwept => ({
  ...swept(elements, issues, { setting, value }),
  variant: { setting, value },
  ...more,
});
const CTX = { platform: 'android' as const, app: 'dev.appdyno.fixture', clean: (s: string) => s };
const rulesOf = (r: { scan: { issues: { rule: string }[] } }) => r.scan.issues.map((f) => f.rule);

describe('text at 200 %', () => {
  const title = text('title', [40, 100, 400, 40], 'A title');
  const body = text('body', [40, 200, 400, 40], 'Body text');
  const cut = text('cut', [40, 300, 200, 40], 'Cut at the default');

  it('fails a text cut only at the larger size, certain where characters were counted, and repeats no default cut', () => {
    const base = swept([ROOT, title, body, cut], [clip(cut)]);
    const big = [ROOT, { ...title, rect: { x: 40, y: 100, width: 400, height: 80 } }, body, cut];
    const v = under('text', '2.0', big, [clip(must(big[1], 'the title')), clip(cut)]);
    const { scan } = sweepScan(base, [v], CTX);
    const at200 = scan.issues.filter((f) => f.rule === 'clipped-at-200');
    expect(at200).toHaveLength(1);
    expect(at200[0]).toMatchObject({
      outcome: 'failed',
      confidence: 'certain',
      criteria: ['1.4.4'],
      variant: { setting: 'text', value: '2.0' },
      message: 'cut at 2.0: 6 of 20 characters are not shown',
    });
    expect(at200[0]?.id).toMatch(/^[0-9a-z]{4,6}$/);
    // 1.4.4 is tested by the setting, and failed
    expect(scan.criteria.find((c) => c.sc === '1.4.4')?.outcome).toBe('failed');
    expect(scan.tested).toContain('1.4.4');
  });

  it('asks a person of a text whose frame did not grow, and of none whose frame did', () => {
    const base = swept([ROOT, title, body]);
    const big = [ROOT, { ...title, rect: { x: 40, y: 100, width: 400, height: 80 } }, body];
    const { scan } = sweepScan(base, [under('text', '2.0', big)], CTX);
    const kept = scan.issues.filter((f) => f.rule === 'text-not-resized');
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({
      outcome: 'cantTell',
      confidence: 'needs-human',
      label: 'Body text',
      measured: { kind: 'resize', grown: 1, size: '2.0' },
    });
    expect(scan.rules.find((r) => r.rule === 'text-not-resized')).toMatchObject({
      ran: true,
      targets: 2,
      passed: 1,
      cantTell: 1,
    });
  });

  it('fails a control gone with nothing to scroll, and asks a person where a list may hold it', () => {
    const go = button('go', [40, 400, 200, 60]);
    const base = swept([ROOT, title, go]);
    const lost = sweepScan(base, [under('text', '2.0', [ROOT, title])], CTX).scan.issues.find(
      (f) => f.rule === 'lost-at-200',
    );
    expect(lost).toMatchObject({
      outcome: 'failed',
      confidence: 'likely',
      message: 'control gone at 2.0, with nothing on the screen to scroll',
    });
    const list = el('android.widget.ScrollView', [0, 0, 1080, 2400], { scrollable: true });
    const listed = sweepScan(
      base,
      [under('text', '2.0', [ROOT, list, title])],
      CTX,
    ).scan.issues.find((f) => f.rule === 'lost-at-200');
    expect(listed).toMatchObject({ outcome: 'cantTell', confidence: 'needs-human' });
  });

  it('fails two texts that meet only at the larger size, once for the pair', () => {
    const base = swept([ROOT, title, body]);
    const big = [
      ROOT,
      { ...title, rect: { x: 40, y: 100, width: 400, height: 130 } },
      { ...body, rect: { x: 40, y: 200, width: 400, height: 80 } },
    ];
    const over = sweepScan(base, [under('text', '2.0', big)], CTX).scan.issues.filter(
      (f) => f.rule === 'overlap-at-200',
    );
    expect(over).toHaveLength(1);
    expect(over[0]).toMatchObject({
      outcome: 'failed',
      confidence: 'likely',
      message: 'overlaps body at 2.0',
      criteria: ['1.4.4'],
    });
  });
});

describe('the other settings', () => {
  const faint = text('faint', [40, 100, 400, 40], 'Faint text');
  const body = text('body', [800, 200, 200, 40], 'Body');
  const side = button('side', [40, 300, 200, 60]);

  it('notes a contrast finding gone with increase_contrast, and judges 1.4.3 at the default setting still', () => {
    const base = swept([ROOT, faint], [contrast(faint)]);
    const { scan } = sweepScan(base, [under('contrast', 'on', [ROOT, faint])], CTX);
    const f = scan.issues.find((x) => x.rule === 'text-contrast');
    expect(f?.message).toContain(
      'not found with increase_contrast on, and 1.4.3 is judged at the default setting',
    );
    expect(f?.outcome).toBe('failed');
  });

  it('keeps a finding only a setting shows, under it, and drops the ones the screen had as it was', () => {
    const base = swept([ROOT, faint, body]);
    const dark = under('dark', 'on', [ROOT, faint, body], [contrast(faint)]);
    const { scan } = sweepScan(base, [dark], CTX);
    expect(scan.issues.find((x) => x.rule === 'text-contrast')).toMatchObject({
      variant: { setting: 'dark', value: 'on' },
    });
    const both = sweepScan(swept([ROOT, faint, body], [contrast(faint)]), [dark], CTX).scan;
    expect(both.issues.filter((x) => x.rule === 'text-contrast')).toHaveLength(1);
  });

  it('asks a person where a setting changed no pixel of the app, and counts a pass where it did', () => {
    const base = swept([ROOT, faint]);
    const same = sweepScan(
      base,
      [under('bold', 'on', [ROOT, faint], [], { changed: 0.0002 })],
      CTX,
    );
    expect(same.scan.issues.find((f) => f.rule === 'bold-pref-ignored')).toMatchObject({
      outcome: 'cantTell',
      class: 'bestPractice',
      criteria: [],
      measured: { kind: 'setting', setting: 'bold', changed: 0.0002 },
    });
    const moved = sweepScan(base, [under('bold', 'on', [ROOT, faint], [], { changed: 0.2 })], CTX);
    expect(rulesOf(moved)).not.toContain('bold-pref-ignored');
    expect(moved.scan.rules.find((r) => r.rule === 'bold-pref-ignored')).toMatchObject({
      ran: true,
      passed: 1,
    });
    // no pictures to compare: the rule waits, as without the sweep
    const none = sweepScan(base, [under('bold', 'on', [ROOT, faint])], CTX);
    expect(none.scan.rules.find((r) => r.rule === 'bold-pref-ignored')?.ran).toBe(false);
  });

  it('asks a person of an app laid out for portrait with the device turned', () => {
    const base = swept([ROOT, faint]);
    const tall = under('landscape', 'landscape_left', [ROOT, faint], [], {
      window: { w: 1080, h: 2400 },
    });
    expect(rulesOf(sweepScan(base, [tall], CTX))).toContain('orientation-locked');
    expect(sweepScan(base, [tall], CTX).scan.criteria.find((c) => c.sc === '1.3.4')?.outcome).toBe(
      'cantTell',
    );
    const wide = { ...tall, window: { w: 2400, h: 1080 } };
    expect(rulesOf(sweepScan(base, [wide], CTX))).not.toContain('orientation-locked');
  });

  it('in right to left, asks a person where elements off the middle kept their side', () => {
    const base = swept([ROOT, side, body, faint]);
    const found = variantFindings(base, under('rtl', 'ar-XB', [ROOT, side, body, faint]), CTX);
    expect(found.map((f) => f.rule)).toEqual(['layout-not-mirrored']);
    expect(found[0]).toMatchObject({ class: 'bestPractice', variant: { setting: 'rtl' } });
    const mirrored = [
      ROOT,
      { ...side, rect: { x: 840, y: 300, width: 200, height: 60 } },
      { ...body, rect: { x: 80, y: 200, width: 200, height: 40 } },
      faint,
    ];
    expect(variantFindings(base, under('rtl', 'ar-XB', mirrored), CTX)).toEqual([]);
  });

  it('in long pseudo-text, fails a text cut there and not as it was, and keeps nothing else', () => {
    const base = swept([ROOT, faint, body]);
    const found = variantFindings(
      base,
      under('long', 'en-XA', [ROOT, faint, body], [clip(body), contrast(faint)]),
      CTX,
    );
    expect(found.map((f) => f.rule)).toEqual(['clipped-long-text']);
    expect(found[0]).toMatchObject({ outcome: 'failed', confidence: 'certain', criteria: [] });
  });
});

describe('a sweep as one scan', () => {
  const title = text('title', [40, 100, 400, 40], 'A title');
  const go = button('go', [40, 400, 200, 60]);
  const base = () => swept([ROOT, title, go]);
  const v = () => under('text', '2.0', [ROOT, title]);

  it('is compared with the last as one: a sweep again finds its findings still failing', () => {
    const first = sweepScan(base(), [v()], CTX);
    expect(first.scan.issues.every((f) => f.verdict === undefined)).toBe(true);
    const again = sweepScan(base(), [v()], { ...CTX, last: first.record });
    const lost = again.scan.issues.find((f) => f.rule === 'lost-at-200');
    expect(lost?.verdict).toBe('stillFailing');
    expect(again.scan.compared).toBeDefined();
    expect(first.record.variants).toEqual(['text=2.0']);
  });

  it('says each setting as it ended, and what could not be put back', () => {
    const { scan } = sweepScan(base(), [v()], CTX);
    scan.sweep = {
      ran: [
        { setting: 'text', value: '2.0', outcome: 'checked' },
        { setting: 'bold', value: 'on', outcome: 'not-set', why: 'bold_text is on already' },
        { setting: 'dark', value: 'on', outcome: 'screen-changed' },
      ],
      restored: ['text_size: default'],
      notRestored: [],
    };
    expect(sweepLine(scan)).toEqual([
      'settings: text 2.0 checked; bold on not set (bold_text is on already); dark on not checked, the screen changed; all put back',
    ]);
    expect(scanSummary(scan, { unit: 'dp' })).toContain(sweepLine(scan)[0]);
    scan.sweep.notRestored = ['text_size (was default): it reads 2.0'];
    expect(sweepLine(scan)[0]).toContain(
      'could not put back text_size (was default): it reads 2.0: appdyno set-device restore',
    );
  });
});

describe("a run's audits", () => {
  it('lists each finding once by id and setting, with the screens it was on, and counts the WCAG ones', () => {
    const title = text('title', [40, 100, 400, 40], 'A title');
    const go = button('go', [40, 400, 200, 60]);
    const { scan } = sweepScan(
      swept([ROOT, title, go]),
      [under('text', '2.0', [ROOT, title])],
      CTX,
    );
    const audits = [
      runAuditOf(scan, { line: 3, screen: 'aaaa', ms: 10 }),
      runAuditOf(scan, { line: 7, after: 6, screen: 'bbbb', ms: 12 }),
      runAuditOf(scan, { line: 9, screen: 'aaaa', ms: 9 }),
    ];
    const run = a11yOfRun(audits);
    const lost = run.findings.find((f) => f.rule === 'lost-at-200');
    expect(lost).toMatchObject({ screens: 2, at: ['3', '7', '9'], variant: { setting: 'text' } });
    expect(run.findings.filter((f) => f.rule === 'lost-at-200')).toHaveLength(1);
    expect(run.screens).toBe(2);
    expect(run.verdict).toMatch(
      /^accessibility: 1 failed \(0 certain\), \d+ for a person, over 2 screens; WCAG 2\.2 AA; not a conformance result$/,
    );
    // what a record keeps of a finding: no rect, no element
    expect(Object.keys(audits[0]?.issues[0] ?? {})).not.toContain('rect');
    expect(audits[1]).toMatchObject({ after: 6, standard: 'wcag22-aa' });
  });

  it("matches a setting's finding with a baseline by its setting, and keeps each state and the run's counts", () => {
    const title = text('title', [40, 100, 400, 40], 'A title');
    const go = button('go', [40, 400, 200, 60]);
    const { scan, record } = sweepScan(
      swept([ROOT, title, go]),
      [under('text', '2.0', [ROOT, title])],
      CTX,
    );
    const lost = must(
      record.findings.find((f) => f.rule === 'lost-at-200'),
      'the lost finding',
    );
    const knowing = (variant?: string): A11yBaseline => ({
      version: 1,
      findings: [
        {
          id: lost.id,
          platform: scan.platform,
          app: scan.app?.id ?? '',
          standard: scan.standard,
          rule: lost.rule,
          criteria: ['1.4.4'],
          anchor: lost.anchor,
          ...(variant && { variant }),
        },
      ],
      waivers: [],
    });
    const against = (b: A11yBaseline) =>
      withBaseline(scan, record, b, { file: 'b.json', today: '2026-11-30' }).scan;
    const stateOf = (s: ReturnType<typeof against>) =>
      s.issues.find((f) => f.rule === 'lost-at-200')?.baseline;
    expect(stateOf(against(knowing()))).toBe('new');
    const matched = against(knowing('text=2.0'));
    expect(stateOf(matched)).toBe('known');
    const run = a11yOfRun([runAuditOf(matched, { line: 3, screen: 'aaaa', ms: 1 })]);
    expect(run.findings.find((f) => f.rule === 'lost-at-200')).toMatchObject({ baseline: 'known' });
    const others = run.findings.length - 1;
    expect(run.baseline).toEqual({
      files: ['b.json'],
      new: others,
      known: 1,
      waived: 0,
      fixed: [],
      expired: [],
    });
    expect(run.verdict).toContain(
      `; against b.json: new ${String(others)}, known 1, waived 0; WCAG`,
    );
  });

  it('writes a baseline from a sweep whose findings name no element, and reads it back as known', () => {
    const title = text('title', [40, 100, 400, 40], 'A title');
    const { scan, record } = sweepScan(
      swept([ROOT, title]),
      [
        under('dark', 'on', [ROOT, title], [], { changed: 0 }),
        under('landscape', 'landscape_left', [ROOT, title]),
      ],
      CTX,
    );
    expect(rulesOf({ scan })).toEqual(
      expect.arrayContaining(['dark-unchanged', 'orientation-locked']),
    );
    const o = { file: 'b.json', today: '2026-11-30' };
    const { written } = withBaseline(scan, record, EMPTY_BASELINE, { ...o, write: true });
    const file = parseBaseline(baselineText(must(written, 'the file written')));
    expect(file.findings.map((k) => k.variant)).toEqual(
      expect.arrayContaining(['dark=on', 'landscape=landscape_left']),
    );
    expect(withBaseline(scan, record, file, o).scan.issues.map((f) => f.baseline)).toEqual(
      scan.issues.map(() => 'known'),
    );
  });

  it('reads a baseline alike on every phone: a setting is matched by its name, its value kept as it was written', () => {
    const title = text('title', [40, 100, 400, 40], 'A title');
    const go = button('go', [40, 400, 200, 60]);
    const o = { file: 'b.json', today: '2026-11-30' };
    const scanOf = (variant: VariantSwept) => sweepScan(swept([ROOT, title, go]), [variant], CTX);
    const portable = (
      [setting, here]: [SweepVariant['setting'], string],
      [there, more]: [string, Partial<VariantSwept>],
      rule: string,
    ) => {
      const was = scanOf(under(setting, here, [ROOT, title], [], more));
      const { written } = withBaseline(was.scan, was.record, EMPTY_BASELINE, { ...o, write: true });
      const file = must(written, 'the file written');
      expect(file.findings).toContainEqual(
        expect.objectContaining({ rule, variant: `${setting}=${here}` }),
      );
      const now = scanOf(under(setting, there, [ROOT, title], [], more));
      const read = withBaseline(now.scan, now.record, file, o);
      expect(read.scan.issues.find((f) => f.rule === rule)).toMatchObject({
        variant: { setting, value: there },
        baseline: 'known',
      });
      expect(read.scan.baseline).toMatchObject({ new: [], fixed: [] });
      // written there too, the file keeps the value it was found at: no byte changes
      const again = withBaseline(now.scan, now.record, file, { ...o, write: true });
      expect(baselineText(must(again.written, 'the file written again'))).toBe(baselineText(file));
      expect(again.scan.baseline?.written).toEqual({ added: [], removed: [] });
    };
    // a light phone's dark mode is on, a dark one's off
    portable(['dark', 'on'], ['off', { changed: 0 }], 'dark-unchanged');
    // API 34 checks text at 2.0, API 33 at 1.3
    portable(['text', '2.0'], ['1.3', {}], 'lost-at-200');
  });
});

describe("a finding's origin and fix", () => {
  const title = text('title', [40, 100, 400, 40], 'A title');
  const go = button('go', [40, 400, 200, 60]);
  const TEXT = { setting: 'text', value: '2.0' } as const;
  /** A screen read with what the device told of whose views they are. */
  const drawn = (
    origin: OriginEvidence,
    elements: UiElement[],
    issues: AuditIssue[],
    variant?: SweepVariant,
  ): Swept => ({
    ...evaluate(
      { engine: 'rules', truncated: false, elapsedMs: 1, issues },
      { ...CONTEXT, elements, origin, ...(variant && { variant }) },
    ),
    elements,
    window: { w: 1080, h: 2400 },
    origin,
  });
  // the control is gone and the title cut at the larger text; its contrast is the screen's as it was
  const sweep = (base: OriginEvidence, v: OriginEvidence) =>
    sweepScan(
      drawn(base, [ROOT, title, go], [contrast(title)]),
      [{ ...drawn(v, [ROOT, title], [contrast(title), clip(title)], TEXT), variant: TEXT }],
      CTX,
    );

  it("is the sweep's own rules' too, in the toolkit that drew the element", () => {
    const { scan } = sweep({ app: 'React Native' }, { app: 'React Native' });
    for (const rule of ['lost-at-200', 'clipped-at-200', 'text-contrast'])
      expect(
        scan.issues.find((f) => f.rule === rule),
        rule,
      ).toMatchObject({
        origin: { framework: 'React Native', by: 'app' },
        fix: { framework: 'React Native', api: FIXES[rule]?.['React Native'] },
      });
    expect(sweep({}, {}).scan.issues.find((f) => f.rule === 'lost-at-200')).toMatchObject({
      origin: { framework: 'Android views', by: 'class' },
      fix: { api: FIXES['lost-at-200']?.['Android views'], grep: '@+id/go or R.id.go' },
    });
  });

  it("is more data alone: ids, the sweep's diff, a baseline's matches, waivers and the new count stay as they were", () => {
    const plain = sweep({}, {});
    const o = { file: 'b.json', today: '2026-11-30' };
    const write = (r: typeof plain) =>
      baselineText(
        must(
          withBaseline(r.scan, r.record, EMPTY_BASELINE, { ...o, write: true }).written,
          'the file written',
        ),
      );
    const file = parseBaseline(write(plain));
    const waiver: A11yBaseline = {
      ...EMPTY_BASELINE,
      waivers: [{ rule: 'lost-at-200', anchor: '*', reason: 'a known redesign' }],
    };
    const read = (r: typeof plain, b: A11yBaseline) =>
      withBaseline(r.scan, r.record, b, o).scan.baseline;
    const fixes = (r: typeof plain) => r.scan.issues.map((f) => f.fix?.framework);
    const ids = (r: typeof plain) =>
      r.scan.issues.map((f) => `${f.id} ${f.rule} ${f.variant?.setting ?? ''}`);
    expect(read(plain, file)).toMatchObject({ new: [], known: plain.scan.issues.length });
    expect(read(plain, waiver)).toMatchObject({ waived: 1 });
    expect(write(plain)).not.toMatch(/"origin"|"fix"|Android views/);
    // drawn by another toolkit, and the setting's screen by another than the screen as it was
    for (const r of [
      sweep({ app: 'React Native' }, { app: 'React Native' }),
      sweep({}, { app: 'Flutter' }),
    ]) {
      expect(fixes(r)).not.toEqual(fixes(plain));
      // the setting's contrast finding, of another toolkit, is still the one the screen had as it was
      expect(ids(r)).toEqual(ids(plain));
      expect(r.record).toEqual(plain.record);
      expect(write(r)).toBe(write(plain));
      for (const b of [file, waiver, EMPTY_BASELINE]) expect(read(r, b)).toEqual(read(plain, b));
    }
  });
});
