import type { A11yScan, AuditIssue, Observed, Standard } from '@appdyno/protocol';
import { luminanceOfHex as yOf, ratioOf } from '../a11y/colour.js';
import { issueOf } from '../a11y/contrast.js';
import { evaluate } from '../a11y/evaluate.js';
import { a11yRule } from '../a11y/rules.js';
import type { SizeUnit } from '../a11y/targets.js';
import type { Rect, UiElement } from '../screen/elements.js';
import type { DesignFrame, DesignNode } from './frame.js';

type Seen = Extract<Observed, { kind: 'contrast' }>;

/** The kinds a frame says enough of to judge: a text's colours over its ground and its size, and a control's box. */
export const FRAME_KINDS = ['contrast', 'hitRegion'] as const;

/** A text is observed under this, the highest bar a rule judges it by (1.4.6's 7:1), as a screen's is. */
const UNDER = 7;
/** Bold, as CSS's weights and Figma's have it. */
const BOLD = 700;
/** A layer a person taps, by a part of its name as a design system names its controls: `Button`, `Icon button`, `Tab`. */
const CONTROL =
  /\b(button|btn|link|tab|toggle|switch|checkbox|check box|radio|chip|stepper|slider)\b/i;
/** What holds controls, by its name: a tab bar, a button group. */
const HOLDER = /\b(bar|group|list|row|section|stack|container|wrapper)\b/i;

const rectOf = (n: DesignNode): Rect => ({ x: n.x, y: n.y, width: n.w, height: n.h });
const overlaps = (a: DesignNode, b: DesignNode) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const holds = (o: DesignNode, i: DesignNode) =>
  o.x <= i.x && o.y <= i.y && o.x + o.w >= i.x + i.w && o.y + o.h >= i.y + i.h;

/** Whether a layer's name, a part of its path at a time (`Navigation/Back button`), names a control and not what holds some. */
const named = (n: DesignNode) =>
  n.type !== 'TEXT' &&
  !!n.name
    ?.split('/')
    .map((part) => part.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' '))
    .some((part) => CONTROL.test(part) && !HOLDER.test(part));

/** The layers named as controls, but one inside another: a button's own parts are the button. */
export function controlsOf(nodes: readonly DesignNode[]): DesignNode[] {
  const out: DesignNode[] = [];
  for (const n of nodes) if (named(n) && !out.some((o) => holds(o, n))) out.push(n);
  return out;
}

/**
 * What a text is drawn over, by where the frame's layers stand and not the order a source lists them in: the smallest
 * layer that holds it whole and paints, else the frame; and each smaller one that paints over part of it. None where a
 * paint among them is no one colour, or nothing gives one.
 */
function groundsOf(text: DesignNode, nodes: readonly DesignNode[], frame: DesignFrame) {
  const area = (n: DesignNode) => n.w * n.h;
  const shapes = nodes.filter((n) => n.type !== 'TEXT' && overlaps(n, text) && (n.fill || n.mixed));
  const ground = shapes.filter((n) => holds(n, text)).sort((a, b) => area(a) - area(b))[0];
  const parts = shapes.filter((n) => !holds(n, text) && (!ground || area(n) < area(ground)));
  const base = ground ? ground.fill : frame.frame.fill;
  if (!base || ground?.mixed || parts.some((n) => n.mixed)) return undefined;
  return [base, ...parts.flatMap((n) => n.fill ?? [])];
}

/** A text's contrast by the frame's own colours: against its worst ground, with the range where it stands on more. */
function contrastOf(text: DesignNode, ink: string, grounds: readonly string[]): Seen {
  const y = yOf(ink);
  const by = grounds
    .map((g) => ({ g, ratio: ratioOf(y, yOf(g)) }))
    .sort((a, b) => a.ratio - b.ratio);
  const [worst, best] = [by[0], by.at(-1)];
  const ratio = worst?.ratio ?? 1;
  return {
    kind: 'contrast',
    ratio,
    fg: ink,
    bg: worst?.g ?? ink,
    colours: 'design',
    ...(best && best.ratio > ratio && { bgRange: [ratio, best.ratio] }),
    ...(text.fontSize && { textPt: text.fontSize }),
    ...(text.fontWeight && { bold: text.fontWeight >= BOLD }),
  };
}

/** A frame's accessibility, as `frameAudit` gives it: the scan, and what was judged of it. */
export type FrameAudit = {
  scan: A11yScan;
  /** The kinds judged: none of what the frame cannot tell. */
  kinds: string[];
  /** The layers taken as controls, by their names. */
  controls: number;
};

/**
 * A design's frame judged as a screen is, by the same rules: each text's contrast over what is under it, by the colours
 * the frame declares, at its size and weight; each layer named as a control by its size and spacing, in the frame's
 * units, pt or dp. What a frame cannot tell, a name a screen reader reads, a field's label, an icon's contrast, a text
 * cut or grown, is no rule that ran: its criteria are said not tested. Pure: nothing is read or written.
 */
export function frameAudit(
  frame: DesignFrame,
  o: { unit: SizeUnit; standard?: Standard; types?: readonly string[] },
): FrameAudit {
  const controls = controlsOf(frame.nodes);
  const kinds = FRAME_KINDS.filter(
    (k) =>
      (!o.types || o.types.includes(k)) &&
      (k === 'contrast' ? !frame.lacks.includes('fills') : controls.length > 0),
  );
  const els: UiElement[] = [];
  const issues: AuditIssue[] = [];
  let unknown = 0;
  for (const n of frame.nodes) {
    if (n.w <= 0 || n.h <= 0) continue;
    if (n.type === 'TEXT' && n.text?.trim()) {
      const e: UiElement = { type: n.type, text: n.text, identifier: n.id, rect: rectOf(n) };
      els.push(e);
      const grounds = groundsOf(n, frame.nodes, frame);
      if (!n.ink || n.mixed || !grounds) unknown++;
      else {
        const m = contrastOf(n, n.ink, grounds);
        if (m.ratio < UNDER)
          issues.push(issueOf(e, 'contrast', 'text-contrast', 'text contrast', m));
      }
    } else if (controls.includes(n)) {
      const e: UiElement = {
        type: n.type,
        ...(n.name && { label: n.name }),
        identifier: n.id,
        rect: rectOf(n),
        clickable: true,
      };
      els.push(e);
      const measured = {
        kind: 'target',
        width: n.w,
        height: n.h,
        unit: o.unit,
        hit: 'view-bounds',
      } as const;
      issues.push(issueOf(e, 'hitRegion', 'target-size', 'touch target', measured));
    }
  }
  const { scan } = evaluate(
    {
      engine: 'rules',
      issues,
      truncated: false,
      elapsedMs: 0,
      notMeasured: unknown
        ? [{ rule: 'text-contrast', why: 'colours-unknown', count: unknown }]
        : [],
    },
    {
      platform: o.unit === 'dp' ? 'android' : 'ios',
      device: { serial: '', os: '', virtual: false },
      unit: o.unit,
      scale: 1,
      elements: els,
      types: kinds,
      ...(o.standard && { standard: o.standard }),
    },
  );
  // a design is changed in Figma, by no toolkit's API
  const own = scan.issues.map(({ fix: _fix, origin: _origin, ...f }) => f);
  // what a person taps is told by a layer's name alone: a size criterion nothing failed is not passed but a person's
  const guessed = new Set(a11yRule('target-size')?.criteria);
  const criteria = scan.criteria.map((c) =>
    guessed.has(c.sc) && c.outcome === 'passed' ? { ...c, outcome: 'cantTell' as const } : c,
  );
  return { scan: { ...scan, issues: own, criteria }, kinds, controls: controls.length };
}
