import type { AuditIssue, AuditResult } from '@appdyno/protocol';
import { must, type EvaluateContext, type UiElement } from '../../src/index.js';

/** A screen's elements by place in a list, each with its rect in tap units. */
export const el = (
  type: string,
  [x, y, width, height]: [number, number, number, number],
  more: Partial<UiElement> = {},
): UiElement => ({ type, rect: { x, y, width, height }, parent: 0, ...more });

const id = (name: string) => `dev.appdyno.fixture:id/${name}`;
const b = (e: UiElement): [number, number, number, number] => {
  const r = e.rect ?? { x: 0, y: 0, width: 0, height: 0 };
  return [r.x, r.y, r.x + r.width, r.y + r.height];
};

/**
 * The fixture's accessibility screen (`A11yActivity`) at 1 px a dp: faint text, a 24 dp target, an unnamed icon, a
 * faint icon, two "Add" and two cut texts, as a11y-core §1.5 has it.
 */
export const ELEMENTS: UiElement[] = [
  { type: 'android.widget.FrameLayout', rect: { x: 0, y: 0, width: 1080, height: 2400 } },
  el('android.widget.TextView', [40, 100, 400, 16], {
    identifier: id('a11y_faint'),
    text: 'Faint text',
  }),
  el('android.widget.ImageButton', [40, 200, 60, 60], {
    identifier: id('a11y_icon'),
    clickable: true,
  }),
  el('android.widget.Button', [40, 300, 24, 24], {
    identifier: id('a11y_small'),
    clickable: true,
    text: 'S',
  }),
  el('android.widget.ImageView', [40, 400, 48, 48], {
    identifier: id('a11y_faint_icon'),
    label: 'Faint icon',
    focusable: true,
  }),
  el('android.widget.Button', [40, 500, 200, 60], {
    identifier: id('a11y_add_1'),
    clickable: true,
    text: 'Add',
  }),
  el('android.widget.Button', [300, 500, 200, 60], {
    identifier: id('a11y_add_2'),
    clickable: true,
    text: 'Add',
  }),
  el('android.widget.TextView', [40, 600, 200, 40], {
    identifier: id('a11y_cut'),
    text: 'A long text the box cuts',
  }),
  el('android.widget.TextView', [40, 700, 200, 40], {
    identifier: id('a11y_ellipsized'),
    text: 'Ellipsized…',
  }),
];

const at = (i: number) => must(ELEMENTS[i], 'an element');
const issue = (i: number, more: Omit<AuditIssue, 'b' | 'source'>): AuditIssue => ({
  b: b(at(i)),
  element: {
    c: at(i).type,
    ...(at(i).identifier && { id: at(i).identifier }),
    ...(at(i).text && { t: at(i).text }),
  },
  source: 'appdyno',
  ...more,
});

export const OBSERVED: AuditResult = {
  engine: 'rules',
  truncated: false,
  elapsedMs: 40,
  issues: [
    issue(1, {
      type: 'contrast',
      rule: 'text-contrast',
      message: 'text contrast',
      measured: {
        kind: 'contrast',
        ratio: 1.66712,
        fg: '#C8C8C8',
        bg: '#FFFFFF',
        colours: 'pixels',
      },
    }),
    issue(2, {
      type: 'sufficientElementDescription',
      rule: 'name',
      message: 'image control without a content description',
    }),
    issue(3, {
      type: 'hitRegion',
      rule: 'target-size',
      message: 'touch target',
      measured: { kind: 'target', width: 24, height: 24, unit: 'dp', hit: 'view-bounds' },
    }),
    issue(4, {
      type: 'imageContrast',
      rule: 'nontext-contrast',
      message: 'icon contrast',
      measured: {
        kind: 'contrast',
        ratio: 1.29613,
        fg: '#E2E2E2',
        bg: '#FFFFFF',
        colours: 'pixels',
      },
    }),
    issue(5, {
      type: 'duplicateLabel',
      rule: 'duplicate-name',
      message: '2 controls are read as "add"',
    }),
    issue(7, {
      type: 'textClipped',
      rule: 'text-clipped',
      message: '9 of 24 characters are not shown',
      measured: { kind: 'clip', chars: 24, hidden: 9 },
    }),
    issue(8, {
      type: 'textClipped',
      rule: 'text-clipped',
      message: '3 of 11 characters are not shown',
      measured: { kind: 'clip', chars: 11, hidden: 3 },
    }),
  ],
};

export const CONTEXT: EvaluateContext = {
  platform: 'android',
  device: { serial: 'emulator-5554', os: '16', virtual: true },
  unit: 'dp',
  scale: 1,
  elements: ELEMENTS,
  app: { id: 'dev.appdyno.fixture' },
  at: '2026-11-29T10:00:00.000Z',
};
