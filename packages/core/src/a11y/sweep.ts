import {
  LOCALE_SETTINGS,
  SWEEP_SETTINGS,
  type A11yFinding,
  type A11yScan,
  type IssueElement,
  type RuleCount,
  type SweepSetting,
  type SweepVariant,
} from '@appdyno/protocol';
import { must } from '../must.js';
import { familyOf, type Rect, type UiElement } from '../screen/elements.js';
import { idOf } from '../screen/model.js';
import { compareScans, verdictKey, type LastScan } from './compare.js';
import { textShown, type Words } from './contrast.js';
import { byRank, criteriaOf, findingOf, type Evaluated, type Made } from './evaluate.js';
import { findingIds } from './ids.js';
import type { Judged } from './judged.js';
import { a11yRule, type A11yRule } from './rules.js';
import { countedCriteria } from './standards.js';
import { cutDown } from './targets.js';

/** What a flow's audit step takes in `settings=`: check_screen's, and the languages a flow starts its app in again. */
export const AUDIT_SETTINGS: readonly string[] = [...SWEEP_SETTINGS, ...LOCALE_SETTINGS];
/** The pseudo-language a flow is started in again for each, as `launch_app` `language` takes it. */
export const LOCALE_LANGUAGE: Record<(typeof LOCALE_SETTINGS)[number], string> = {
  rtl: 'ar-XB',
  long: 'en-XA',
};

/** A screen as a sweep read it: its scan, not yet compared with any, and the elements and window it was of. */
export type Swept = Evaluated & {
  elements: readonly UiElement[];
  /** The app's window in tap units, where the read shows it. */
  window?: { w: number; h: number } | undefined;
};

/**
 * One variant's screen: the setting it was under, and the share of the app window's pixels the setting changed, 0 to
 * 1, where two pictures of it were compared with one of the screen as it was.
 */
export type VariantSwept = Swept & { variant: SweepVariant; changed?: number | undefined };

export type SweepContext = {
  platform: A11yScan['platform'];
  app?: string | undefined;
  /** The words the platform says an element draws, as `evaluate` takes them. */
  words?: Words | undefined;
  /** The kinds asked for: a sweep rule of another kind does not run. */
  types?: readonly string[] | undefined;
  clean: (s: string) => string;
};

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
const anchorIn = (s: Swept, f: A11yFinding) =>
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

/** One variant against the screen as it was: the findings its rules make, and the findings of its own scan not there before. */
function diffOf(base: Swept, v: VariantSwept, ctx: SweepContext, S: ReadonlySet<string>): Diff {
  const { setting, value } = v.variant;
  const made: Made[] = [];
  const ran: Ran[] = [];
  const notes = new Map<string, string>();
  const runs = (id: string) => {
    const rule = must(a11yRule(id), `the rule ${id}`);
    return !ctx.types || ctx.types.includes(rule.type) ? rule : undefined;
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
    });
    if (m) made.push(m);
  };
  const vAnchors = v.record.anchors;
  const bAnchors = base.record.anchors;
  const vAt = new Map(vAnchors.map((a, i) => [a, i]));
  const bAt = new Map(bAnchors.map((a, i) => [a, i]));
  const words = (e: UiElement) => textShown(e, ctx.words);
  const isText = (e: UiElement) => !!words(e) && !e.editable;
  const baseKeys = new Set(base.record.findings.map((f) => kept(f.rule, f.anchor)));
  const cutAt = (s: Swept) =>
    new Set(s.record.findings.filter((f) => CLIPS.has(f.rule)).map((f) => f.anchor));
  const cutBefore = cutAt(base);
  const cutNow = cutAt(v);

  // what the setting's own scan found that the screen as it was did not, a contrast found only in dark among them; in
  // another language only the language's own rules speak, as the rest is no setting of a person's
  const locale = setting === 'rtl' || setting === 'long';
  for (const f of locale ? [] : v.scan.issues) {
    const anchor = anchorIn(v, f);
    if (setting === 'text' && CLIPS.has(f.rule)) continue;
    if (!baseKeys.has(kept(f.rule, anchor))) made.push({ finding: f, anchor: anchor ?? '' });
  }

  if (setting === 'text') {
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
        const named =
          idOf(o.identifier) ?? JSON.stringify(ctx.clean(words(o) ?? o.label ?? o.type));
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

  if (setting === 'contrast') {
    const vKeys = new Set(v.record.findings.map((f) => kept(f.rule, f.anchor)));
    for (const f of base.scan.issues) {
      const anchor = anchorIn(base, f);
      if (CONTRASTS.has(f.rule) && anchor && vAt.has(anchor) && !vKeys.has(kept(f.rule, anchor)))
        notes.set(
          f.id,
          `; not found with increase_contrast on${ctx.platform === 'ios' ? ", which Apple's Sufficient Contrast label accepts" : ''}, and 1.4.3 is judged at the default setting`,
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

/** What the rules made has no id yet: one as every finding's, of its rule and anchor. */
function named(made: readonly Made[], ctx: SweepContext) {
  const fresh = made.filter((m) => m.finding.id === '');
  const ids = findingIds(
    fresh.map((m) => `${ctx.platform}|${ctx.app ?? ''}|${m.finding.rule}|${m.anchor}`),
  );
  fresh.forEach((m, k) => (m.finding.id = ids[k] ?? ''));
}

/**
 * One variant against the screen as it was, alone: the findings its own rules make and its scan's that were not there,
 * with their ids. What a flow's run in another language finds on each screen.
 */
export function variantFindings(base: Swept, v: VariantSwept, ctx: SweepContext): A11yFinding[] {
  const { made } = diffOf(
    base,
    v,
    ctx,
    new Set(countedCriteria(base.scan.standard).map((c) => c.sc)),
  );
  named(made, ctx);
  return made.map((m) => m.finding).sort(byRank);
}

/** Whether a screen is the one a scan was of: half its anchors or more still there. */
export const sameScreen = (was: readonly string[], now: readonly string[]) => {
  const here = new Set(now);
  return was.filter((a) => here.has(a)).length * 2 >= was.length;
};

/** A finding's setting as a last scan keeps it. */
const variantKey = (f: A11yFinding) => f.variant && `${f.variant.setting}=${f.variant.value}`;

/**
 * The screen as it was and each setting's, one scan: the first's findings, each setting's that were not there and those
 * its own rules made, compared once with the app's last scan; each criterion counted over all, so 1.4.4 is tested by
 * the text setting. A rule's counts are the screen's as it was, the sweep's own rules' those of their settings.
 */
export function sweepScan(
  base: Swept,
  variants: readonly VariantSwept[],
  ctx: SweepContext & { last?: LastScan | undefined },
): Evaluated {
  const standard = base.scan.standard;
  const sc = countedCriteria(standard).map((c) => c.sc);
  const S = new Set(sc);
  const diffs = variants.map((v) => diffOf(base, v, ctx, S));
  named(
    diffs.flatMap((d) => d.made),
    ctx,
  );
  const notes = new Map(diffs.flatMap((d) => [...d.notes]));
  const first: Made[] = base.scan.issues.map((f) => ({
    finding: notes.has(f.id) ? { ...f, message: `${f.message}${notes.get(f.id) ?? ''}` } : f,
    anchor: anchorIn(base, f) ?? '',
  }));
  const all = [...first, ...diffs.flatMap((d) => d.made)];
  const record: LastScan = {
    ...base.record,
    rules: Object.assign(
      {},
      base.record.rules,
      ...variants.map((v) => v.record.rules),
      Object.fromEntries(diffs.flatMap((d) => d.ran.map((r) => [r.rule.id, r.rule.version]))),
    ) as LastScan['rules'],
    variants: variants.map((v) => `${v.variant.setting}=${v.variant.value}`),
    findings: all.map(({ finding: f, anchor }) => ({
      id: f.id,
      rule: f.rule,
      anchor,
      outcome: f.outcome,
      ...(variantKey(f) && { variant: variantKey(f) }),
    })),
  };
  const against = compareScans(record, ctx.last);
  const issues = all.map(({ finding, anchor }) => {
    const { verdict: _, ...f } = finding;
    const v = against?.verdicts.get(
      verdictKey({
        id: f.id,
        rule: f.rule,
        anchor,
        ...(variantKey(f) && { variant: variantKey(f) }),
      }),
    );
    return v ? { ...f, verdict: v } : f;
  });
  issues.sort(byRank);
  const counts = new Map<string, RuleCount>();
  diffs.forEach((d) => {
    for (const { rule, targets } of d.ran) {
      const mine = d.made.filter((m) => m.finding.rule === rule.id);
      const failed = mine.filter((m) => m.finding.outcome === 'failed').length;
      const cantTell = mine.length - failed;
      const was = counts.get(rule.id);
      counts.set(rule.id, {
        rule: rule.id,
        version: rule.version,
        ran: true,
        targets: (was?.targets ?? 0) + targets,
        failed: (was?.failed ?? 0) + failed,
        cantTell: (was?.cantTell ?? 0) + cantTell,
        passed: (was?.passed ?? 0) + Math.max(0, targets - failed - cantTell),
        inapplicable: 0,
        notMeasured: 0,
      });
    }
  });
  const rules = base.scan.rules.map((r) => counts.get(r.rule) ?? r);
  const criteria = criteriaOf(sc, rules, issues);
  return {
    scan: {
      ...base.scan,
      issues,
      rules,
      criteria,
      tested: criteria.filter((c) => c.outcome !== 'untested').map((c) => c.sc),
      untested: criteria.filter((c) => c.outcome === 'untested').map((c) => c.sc),
      ...(against && { compared: against.compared }),
      truncated: base.scan.truncated || variants.some((v) => v.scan.truncated),
    },
    record,
  };
}
