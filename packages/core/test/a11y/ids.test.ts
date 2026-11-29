import type { AuditResult } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import {
  anchorsOf,
  compareScans,
  evaluate,
  findingIds,
  must,
  type UiElement,
} from '../../src/index.js';
import { CONTEXT, el, ELEMENTS, OBSERVED } from './screen.js';

const idOf = (r: AuditResult, els: UiElement[] = ELEMENTS, more = {}) =>
  evaluate(r, { ...CONTEXT, elements: els, ...more }).scan.issues.map((f) => [f.rule, f.id]);

describe("a finding's id", () => {
  it('stays the same after its own fix, a move, a new size and a rotation', () => {
    const before = idOf(OBSERVED);
    // the icon given a name, every element moved and twice the size: no anchor holds a word or a place
    const moved = ELEMENTS.map((e) => ({
      ...e,
      ...(e.rect && {
        rect: {
          x: e.rect.x * 2,
          y: e.rect.y * 2 + 10,
          width: e.rect.width * 2,
          height: e.rect.height * 2,
        },
      }),
      ...(e.identifier?.endsWith('a11y_icon') && { label: 'Search' }),
    }));
    const issues = OBSERVED.issues.map((i) => ({
      ...i,
      ...(i.b && {
        b: [i.b[0] * 2, i.b[1] * 2 + 10, i.b[2] * 2, i.b[3] * 2 + 10] as [
          number,
          number,
          number,
          number,
        ],
      }),
    }));
    expect(idOf({ ...OBSERVED, issues }, moved, { scale: 2 })).toEqual(before);
    expect(new Set(before.map(([, id]) => id)).size).toBe(before.length);
    for (const [, id] of before) expect(id).toMatch(/^[0-9a-hjkmnp-tv-z]{4}$/);
  });

  it('is told apart for two elements with one label and no id, by their place', () => {
    const twins = [
      must(ELEMENTS[0], 'an element'),
      el('android.widget.Button', [0, 0, 200, 60], { clickable: true, text: 'Add' }),
      el('android.widget.Button', [0, 100, 200, 60], { clickable: true, text: 'Add' }),
    ];
    expect(anchorsOf(twins)).toEqual([
      'android.widget.FrameLayout[0]',
      'android.widget.Button[0]',
      'android.widget.Button[1]',
    ]);
    // under an ancestor with an id, the place is among that ancestor's own
    const held = [
      ...twins,
      el('android.widget.LinearLayout', [0, 300, 400, 200], { identifier: 'p:id/list' }),
      el('android.widget.Button', [0, 300, 200, 60], { parent: 3, text: 'Add' }),
    ];
    expect(anchorsOf(held).slice(3)).toEqual(['#list', '#list/android.widget.Button[0]']);
  });

  it('takes 6 characters where two of one scan would share 4, and never one for two things', () => {
    const keys = Array.from({ length: 3000 }, (_, i) => `android|app|name|#e${i}`);
    const ids = findingIds(keys);
    const long = ids.filter((id) => id.length === 6);
    expect(long.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    expect(findingIds(['k', 'k'])).toHaveLength(2);
    expect(new Set(findingIds(['k', 'k'])).size).toBe(2);
  });
});

describe('a scan against the last', () => {
  const first = evaluate(OBSERVED, CONTEXT);
  const icon = first.scan.issues.find((f) => f.rule === 'name')?.id;

  it('says fixed of a finding whose element is here and whose rule found nothing, still failing of the rest', () => {
    const fixed = { ...OBSERVED, issues: OBSERVED.issues.filter((i) => i.rule !== 'name') };
    const { scan } = evaluate(fixed, { ...CONTEXT, last: first.record });
    expect(scan.compared).toMatchObject({ fixed: [icon], new: [], gone: [] });
    expect(scan.issues.every((f) => f.verdict === 'stillFailing')).toBe(true);
  });

  it('keeps a finding still failing when its id grows or shrinks, as another sharing its first 4 comes or goes', () => {
    const one = must(first.record.findings[0], 'a finding');
    const long = { ...first.record, findings: [{ ...one, id: `${one.id.slice(0, 4)}zz` }] };
    const short = { ...first.record, findings: [one] };
    expect(compareScans(short, long)?.compared).toMatchObject({
      stillFailing: [one.id],
      fixed: [],
      new: [],
    });
  });

  it('says gone, never fixed, of a finding whose element left', () => {
    const els = ELEMENTS.filter((e) => !e.identifier?.endsWith('a11y_icon'));
    const issues = OBSERVED.issues.filter((i) => i.rule !== 'name');
    const { scan } = evaluate(
      { ...OBSERVED, issues },
      { ...CONTEXT, elements: els, last: first.record },
    );
    expect(scan.compared).toMatchObject({ fixed: [], gone: [icon] });
  });

  it('says new of one it had not seen, and another screen where under half the anchors are left', () => {
    const now = evaluate(OBSERVED, {
      ...CONTEXT,
      last: evaluate({ ...OBSERVED, issues: [] }, CONTEXT).record,
    });
    expect((now.scan.compared as { new: string[] }).new).toHaveLength(now.scan.issues.length);
    expect(now.scan.issues.every((f) => f.verdict === 'new')).toBe(true);
    const other = [
      must(ELEMENTS[0], 'an element'),
      el('android.widget.TextView', [0, 0, 10, 10], { identifier: 'p:id/else' }),
    ];
    expect(
      evaluate(OBSERVED, { ...CONTEXT, elements: other, last: first.record }).scan.compared,
    ).toEqual({
      at: CONTEXT.at,
      otherScreen: true,
    });
  });

  it('gives no verdict across a standard or a rule of another version', () => {
    expect(compareScans({ ...first.record, standard: 'wcag21-aa' }, first.record)).toBeUndefined();
    const older = { ...first.record, rules: { ...first.record.rules, name: 0 } };
    const { scan } = evaluate({ ...OBSERVED, issues: [] }, { ...CONTEXT, last: older });
    expect((scan.compared as { fixed: string[] }).fixed).not.toContain(icon);
  });
});
