import type { A11yFinding, IssueElement, SweepSetting } from '@appdyno/protocol';
import { must } from '../must.js';
import { familyOf, type Rect, type UiElement } from '../screen/elements.js';
import { idOf } from '../screen/model.js';
import { textShown } from './contrast.js';
import { findingOf, type Made } from './evaluate.js';
import type { Judged } from './judged.js';
import { drawnOf, originOf } from './origin.js';
import { a11yRule, type A11yRule } from './rules.js';
import { cutDown } from './targets.js';
import type { Swept, VariantSwept, SweepContext } from './sweep.js';

const CLIPS = new Set(['text-clipped', 'apple:textClipped']);
const CONTRASTS = new Set(['text-contrast', 'nontext-contrast', 'apple:contrast']);
/** A text whose frame grew by less than this kept its size (the spec's 5 %: the frame, as no size is read). */
const GREW = 1.05;
/** Under this share of the app window's pixels changed, the setting changed nothing a person would see. */
const UNCHANGED = 0.001;
/** Two frames overlap where they share this much of the smaller one: less is a frame's own padding. */
const OVERLAP = 0.25;
/** Off the middle by more than this share of the width, an element has a side; within this of a place, it is there. */
const SIDE = 1 / 6;
const NEAR = 1 / 10;
/** The rule each pixel test is, by its setting. */
const PIXEL_RULE: Partial<Record<SweepSetting, string>> = {
  contrast: 'contrast-pref-ignored',
  bold: 'bold-pref-ignored',
  dark: 'dark-unchanged',
};

const shown = (e: UiElement | undefined): e is UiElement & { rect: Rect } =>
  !!e && e.visible !== false && !!e.rect && e.rect.width > 0 && e.rect.height > 0;
const area = (r: Rect) => r.width * r.height;
const span = (a0: number, a1: number, b0: number, b1: number) =>
  Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
const meets = (a: Rect, b: Rect) =>
  span(a.x, a.x + a.width, b.x, b.x + b.width) * span(a.y, a.y + a.height, b.y, b.y + b.height) >=
  OVERLAP * Math.min(area(a), area(b));
const middle = (r: Rect) => r.x + r.width / 2;

/** The anchor a scan keeps a finding by: its id and rule are one finding of that scan. */
export const anchorIn = (s: Swept, f: A11yFinding) =>
  s.record.findings.find((r) => r.id === f.id && r.rule === f.rule)?.anchor;
const kept = (rule: string, anchor: string | undefined) => `${rule} ${anchor ?? ''}`;
/** An element as an issue names it, for a finding of an element the audit did not name. */
const wireOf = (e: UiElement): IssueElement => ({
  c: e.type,
  ...(e.identifier && { id: e.identifier }),
  ...(e.label && { d: e.label }),
  ...(e.text && { t: e.text }),
});
const person = (message: string, more: Partial<Judged> = {}): Judged => ({
  outcome: 'cantTell',
  confidence: 'needs-human',
  message,
  ...more,
});

/** What a sweep rule ran on: its targets, to count its passes. */
type Ran = { rule: A11yRule; targets: number };
type Diff = { made: Made[]; ran: Ran[]; notes: Map<string, string> };

/** What a variant's rules share: which of them run, the finding each makes, and where an element stands in each scan. */
function partsOf(base: Swept, v: VariantSwept, ctx: SweepContext, S: ReadonlySet<string>) {
  const made: Made[] = [];
  const ran: Ran[] = [];
  const runs = (id: string) => {
    const rule = must(a11yRule(id), `the rule ${id}`);
    return !ctx.types || ctx.types.includes(rule.type) ? rule : undefined;
  };
  const whose = (s: Swept) => ({
    s,
    family: familyOf(s.elements),
    drawn: drawnOf(s.elements, ctx.platform, s.origin),
  });
  const [now, was] = [whose(v), whose(base)];
  // an element is the setting's screen's, or one gone at the larger text the screen's as it was
  const originAt = (e: UiElement | undefined) => {
    const { s, family, drawn } = e && !v.elements.includes(e) ? was : now;
    const i = e ? s.elements.indexOf(e) : -1;
    return originOf(s.elements, i < 0 ? undefined : i, family.ancestors, ctx.platform, drawn);
  };
  const make = (
    rule: A11yRule,
    out: Judged,
    o: {
      anchor: string;
      element?: UiElement | undefined;
      issueOf?: IssueElement | undefined;
      rect?: Rect | undefined;
    },
  ) => {
    const r = o.rect;
    const m = findingOf(rule, out, {
      S,
      anchor: o.anchor,
      element: o.element,
      ...(o.issueOf &&
        r && {
          issue: { b: [r.x, r.y, r.x + r.width, r.y + r.height], element: o.issueOf },
        }),
      rect: r,
      variant: v.variant,
      clean: ctx.clean,
      origin: originAt(o.element),
      platform: ctx.platform,
    });
    if (m) made.push(m);
  };
  const vAnchors = v.record.anchors;
  const bAnchors = base.record.anchors;
  const vAt = new Map(vAnchors.map((a, i) => [a, i]));
  const bAt = new Map(bAnchors.map((a, i) => [a, i]));
  const words = (e: UiElement) => textShown(e, ctx.words);
  const isText = (e: UiElement) => !!words(e) && !e.editable;
  const cutAt = (s: Swept) =>
    new Set(s.record.findings.filter((f) => CLIPS.has(f.rule)).map((f) => f.anchor));
  const cutBefore = cutAt(base);
  const cutNow = cutAt(v);
  const value = v.variant.value;
  return {
    base,
    v,
    ctx,
    value,
    made,
    ran,
    runs,
    make,
    words,
    isText,
    vAnchors,
    bAnchors,
    vAt,
    bAt,
    cutBefore,
    cutNow,
  };
}
type Parts = ReturnType<typeof partsOf>;

/** The rules of the largest text: what is cut, what kept its size, what went and what came to overlap at it. */
function textDiff(d: Parts) {
  const { base, v, ctx, value, ran, runs, make, words, isText } = d;
  const { vAnchors, bAnchors, vAt, bAt, cutBefore, cutNow } = d;
  const clipped = runs('clipped-at-200');
  if (clipped) {
    ran.push({ rule: clipped, targets: v.elements.filter((e) => shown(e) && isText(e)).length });
    for (const f of v.scan.issues) {
      const anchor = anchorIn(v, f);
      // cut at the default size too: a best practice there, said once
      if (!CLIPS.has(f.rule) || anchor === undefined || cutBefore.has(anchor)) continue;
      const e = v.elements[vAt.get(anchor) ?? -1];
      const message = `cut at ${value}: ${f.message}`;
      const out: Judged = e?.compose
        ? person(`${message}; Compose tells no cut characters`)
        : {
            outcome: 'failed',
            // certain where the characters were counted, as appdyno's own cut is; Apple's names no count
            confidence: f.confidence === 'certain' ? 'certain' : 'likely',
            message,
            ...(f.measured && { measured: f.measured }),
          };
      make(clipped, out, { anchor, element: e, issueOf: f.element, rect: f.rect });
    }
  }
  const resized = runs('text-not-resized');
  if (resized) {
    let targets = 0;
    base.elements.forEach((e, i) => {
      const anchor = must(bAnchors[i], 'an anchor');
      const now = v.elements[vAt.get(anchor) ?? -1];
      // the same words at both sizes, or it is another text that took the place
      if (!shown(e) || !isText(e) || !shown(now) || words(now) !== words(e) || cutNow.has(anchor))
        return;
      targets++;
      const grown = now.rect.height / e.rect.height;
      if (grown >= GREW) return;
      make(
        resized,
        person(`kept its size at ${value}: its frame ${String(cutDown(grown, 2))}× as tall`, {
          measured: { kind: 'resize', grown, size: value },
        }),
        { anchor, element: now, issueOf: wireOf(now), rect: now.rect },
      );
    });
    ran.push({ rule: resized, targets });
  }
  const lost = runs('lost-at-200');
  if (lost) {
    const { ancestors } = familyOf(base.elements);
    const counted = (e: UiElement) => shown(e) && (!!e.clickable || isText(e));
    const gone = (i: number) => !vAt.has(bAnchors[i] ?? '');
    const scrolls = v.elements.some((e) => shown(e) && e.scrollable);
    let targets = 0;
    base.elements.forEach((e, i) => {
      if (!counted(e)) return;
      targets++;
      // the outermost gone: what a gone control held goes with it
      if (
        !gone(i) ||
        ancestors(i).some((a) => gone(a) && counted(must(base.elements[a], 'an element')))
      )
        return;
      const anchor = must(bAnchors[i], 'an anchor');
      const what = e.clickable ? 'control' : 'text';
      // by its own id and with nothing to scroll it into: else a list may hold it lower down, or a new one replaced it
      const sure = anchor === `#${idOf(e.identifier) ?? ''}` && !scrolls;
      make(
        lost,
        sure
          ? {
              outcome: 'failed',
              confidence: 'likely',
              message: `${what} gone at ${value}, with nothing on the screen to scroll`,
            }
          : person(`${what} gone at ${value}: it may be further down a list, or replaced`),
        { anchor, element: e, issueOf: wireOf(e), rect: e.rect },
      );
    });
    ran.push({ rule: lost, targets });
  }
  const overlap = runs('overlap-at-200');
  if (overlap) {
    const { ancestors } = familyOf(v.elements);
    const items = v.elements.flatMap((e, i) =>
      shown(e) && (!!e.clickable || isText(e)) ? [i] : [],
    );
    const family = (p: number, q: number) => ancestors(p).includes(q) || ancestors(q).includes(p);
    const before = (i: number) => base.elements[bAt.get(vAnchors[i] ?? '') ?? -1];
    for (const p of items) {
      const e = must(v.elements[p], 'an element');
      const was = before(p);
      if (!shown(e) || !shown(was)) continue;
      const over = items.filter((q) => {
        const o = v.elements[q];
        const oWas = before(q);
        // two that met as they were do so by design
        return (
          q !== p &&
          !family(p, q) &&
          shown(o) &&
          shown(oWas) &&
          meets(e.rect, o.rect) &&
          !meets(was.rect, oWas.rect)
        );
      });
      // each pair once, on the first of it in the tree's order
      const later = over.filter((q) => q > p);
      const first = later[0];
      if (first === undefined) continue;
      const o = must(v.elements[first], 'an element');
      const named = idOf(o.identifier) ?? JSON.stringify(ctx.clean(words(o) ?? o.label ?? o.type));
      const message = `overlaps ${named} at ${value}${later.length > 1 ? ` (+${String(later.length - 1)})` : ''}`;
      make(
        overlap,
        isText(e) && isText(o)
          ? { outcome: 'failed', confidence: 'likely', message }
          : person(`${message}: a control's frame may be larger than what it draws`),
        { anchor: must(vAnchors[p], 'an anchor'), element: e, issueOf: wireOf(e), rect: e.rect },
      );
    }
    ran.push({ rule: overlap, targets: items.length });
  }
}

/** One variant against the screen as it was: the findings its rules make, and the findings of its own scan not there before. */
export function diffOf(
  base: Swept,
  v: VariantSwept,
  ctx: SweepContext,
  S: ReadonlySet<string>,
): Diff {
  const { setting, value } = v.variant;
  const d = partsOf(base, v, ctx, S);
  const { made, ran, runs, make, isText, vAt, bAnchors, cutBefore } = d;
  const notes = new Map<string, string>();
  const baseKeys = new Set(base.record.findings.map((f) => kept(f.rule, f.anchor)));

  // what the setting's own scan found that the screen as it was did not, a contrast found only in dark among them; in
  // another language only the language's own rules speak, as the rest is no setting of a person's
  const locale = setting === 'rtl' || setting === 'long';
  for (const f of locale ? [] : v.scan.issues) {
    const anchor = anchorIn(v, f);
    if (setting === 'text' && CLIPS.has(f.rule)) continue;
    if (!baseKeys.has(kept(f.rule, anchor))) made.push({ finding: f, anchor: anchor ?? '' });
  }

  if (setting === 'text') textDiff(d);

  if (setting === 'contrast') {
    const vKeys = new Set(v.record.findings.map((f) => kept(f.rule, f.anchor)));
    for (const f of base.scan.issues) {
      const anchor = anchorIn(base, f);
      if (CONTRASTS.has(f.rule) && anchor && vAt.has(anchor) && !vKeys.has(kept(f.rule, anchor)))
        notes.set(
          f.id,
          '; not found with increase_contrast on, and 1.4.3 is judged at the default setting',
        );
    }
  }

  const pixels = PIXEL_RULE[setting as SweepSetting];
  const pixel = pixels && v.changed !== undefined ? runs(pixels) : undefined;
  if (pixel && v.changed !== undefined) {
    ran.push({ rule: pixel, targets: 1 });
    if (v.changed < UNCHANGED)
      make(
        pixel,
        person(
          `the app's window looked the same with ${setting} ${value}: ${String(cutDown(v.changed * 100, 3))} % of its pixels changed`,
          { measured: { kind: 'setting', setting: setting as SweepSetting, changed: v.changed } },
        ),
        { anchor: 'screen' },
      );
  }

  const turned = setting === 'landscape' && v.window ? runs('orientation-locked') : undefined;
  if (turned && v.window) {
    ran.push({ rule: turned, targets: 1 });
    if (v.window.w < v.window.h)
      make(
        turned,
        person(
          `the app stayed laid out for portrait with the device turned ${value}; it may be essential`,
          {
            measured: { kind: 'orientation', asked: value, laidOut: 'portrait' },
          },
        ),
        { anchor: 'screen' },
      );
  }

  if (setting === 'long') {
    const clipped = runs('clipped-long-text');
    if (clipped) {
      ran.push({ rule: clipped, targets: v.elements.filter((e) => shown(e) && isText(e)).length });
      for (const f of v.scan.issues) {
        const anchor = anchorIn(v, f);
        if (!CLIPS.has(f.rule) || anchor === undefined || cutBefore.has(anchor)) continue;
        const e = v.elements[vAt.get(anchor) ?? -1];
        const message = `cut in ${value}: ${f.message}`;
        make(
          clipped,
          e?.compose
            ? person(message)
            : {
                outcome: 'failed',
                confidence: f.confidence === 'certain' ? 'certain' : 'likely',
                message,
              },
          { anchor, element: e, issueOf: f.element, rect: f.rect },
        );
      }
    }
  }

  if (setting === 'rtl') {
    const mirrored = runs('layout-not-mirrored');
    const w = base.window?.w;
    if (mirrored && w) {
      ran.push({ rule: mirrored, targets: 1 });
      let stayed = 0;
      let turnedOver = 0;
      base.elements.forEach((e, i) => {
        const now = v.elements[vAt.get(bAnchors[i] ?? '') ?? -1];
        if (!shown(e) || !shown(now) || !(e.clickable || isText(e))) return;
        const at = middle(e.rect);
        if (Math.abs(at - w / 2) <= w * SIDE) return;
        if (Math.abs(middle(now.rect) - (w - at)) <= w * NEAR) turnedOver++;
        else if (Math.abs(middle(now.rect) - at) <= w * NEAR) stayed++;
      });
      if (stayed >= 2 && stayed > turnedOver)
        make(
          mirrored,
          person(
            `${String(stayed)} of ${String(stayed + turnedOver)} elements off the middle kept their side in ${value}, right to left`,
          ),
          { anchor: 'screen' },
        );
    }
  }
  return { made, ran, notes };
}
