import { ANCHORS, CONSTRAINT, toSibling, type Placement } from './layout-read.js';

/** What a relative margin holds where none was given (`ViewGroup.MarginLayoutParams.DEFAULT_MARGIN_RELATIVE`). */
const UNSET_RELATIVE = -2147483648;
/** The kinds of layout this read knows the rules of, by the class each is or extends. */
const KINDS = [
  'androidx.constraintlayout.widget.ConstraintLayout',
  'android.widget.LinearLayout',
  'android.widget.RelativeLayout',
  'android.widget.FrameLayout',
];
const KNOWN_PARAMS = new Set([
  CONSTRAINT,
  'android.widget.LinearLayout$LayoutParams',
  'android.widget.RelativeLayout$LayoutParams',
  'android.widget.FrameLayout$LayoutParams',
  'android.view.ViewGroup$MarginLayoutParams',
  'android.view.ViewGroup$LayoutParams',
]);

/** A RelativeLayout's rules by their place in its array: the view's side, and the target's, `parent` for its own. */
const RULES: readonly (readonly [number, string, string, boolean])[] = [
  [20, 'start', 'start', true],
  [21, 'end', 'end', true],
  [9, 'left', 'left', true],
  [11, 'right', 'right', true],
  [10, 'top', 'top', true],
  [12, 'bottom', 'bottom', true],
  [13, 'center', 'center', true],
  [14, 'centerX', 'centerX', true],
  [15, 'centerY', 'centerY', true],
  [17, 'start', 'end', false],
  [16, 'end', 'start', false],
  [18, 'start', 'start', false],
  [19, 'end', 'end', false],
  [1, 'left', 'right', false],
  [0, 'right', 'left', false],
  [5, 'left', 'left', false],
  [7, 'right', 'right', false],
  [3, 'top', 'bottom', false],
  [2, 'bottom', 'top', false],
  [6, 'top', 'top', false],
  [8, 'bottom', 'bottom', false],
  [4, 'baseline', 'baseline', false],
];
const CHAIN_STYLES = ['spread', 'spread_inside', 'packed'];

const short = (cls: string) => cls.split('.').at(-1) ?? cls;
/** A number as XML writes it: a float's own digits, not its binary's. */
const figure = (n: number) => String(Math.round(n * 1000) / 1000);

/** Pixels as the dp they were written in: whole or half, which at 2x and more no other dp rounds to; else as they are. */
function dp(px: number, density: number) {
  const half = Math.round((px / density) * 2) / 2;
  const v = Math.abs(half * density - px) < 1 ? half : Math.round((px / density) * 100) / 100;
  return `${figure(v)}dp`;
}

/** `Gravity`'s bits by the names XML gives them, `start|bottom`. */
export function gravityOf(g: number) {
  const h = g & 0x07;
  const v = (g >> 4) & 0x07;
  const relative = (g & 0x00800000) !== 0;
  const across = {
    1: 'center_horizontal',
    3: relative ? 'start' : 'left',
    5: relative ? 'end' : 'right',
    7: 'fill_horizontal',
  };
  const down = { 1: 'center_vertical', 3: 'top', 5: 'bottom', 7: 'fill_vertical' };
  const both = h === v && (h === 1 || h === 7) ? [h === 1 ? 'center' : 'fill'] : undefined;
  const names = both ?? [across[h as 1], down[v as 1]].filter(Boolean);
  if (g & 0x08) names.push('clip_horizontal');
  if (g & 0x80) names.push('clip_vertical');
  return names.join('|') || 'no_gravity';
}

/** A LinearLayout's gravity as written: it fills an axis it was not given with start or top. */
const writtenGravity = (g: number) => {
  const across = (g & 0x00800007) === 0x00800003 ? g & ~0x00800007 : g;
  return (across & 0x70) === 0x30 ? across & ~0x70 : across;
};

type Sides = 'left' | 'top' | 'right' | 'bottom';

/** A view's margins, each side's as laid out, and which of them an anchor's line has said. */
function marginsOf(p: Placement) {
  const v = p.values;
  const n = (k: string) => (typeof v[k] === 'number' ? v[k] : 0);
  // the direction the margins were resolved for, which a start and an end are the sides of
  const rtl = (n('mMarginFlags') & 0x03) === 1;
  const px: Record<Sides, number> = {
    left: n('leftMargin'),
    top: n('topMargin'),
    right: n('rightMargin'),
    bottom: n('bottomMargin'),
  };
  const relative = (k: string) => typeof v[k] === 'number' && v[k] !== UNSET_RELATIVE;
  const startSide: Sides = rtl ? 'right' : 'left';
  const endSide: Sides = rtl ? 'left' : 'right';
  const said = new Set<Sides>();
  const sideOf = (s: string): Sides | undefined =>
    s === 'start'
      ? startSide
      : s === 'end'
        ? endSide
        : (['left', 'top', 'right', 'bottom'] as const).find((k) => k === s);
  const names: Record<Sides, string> = {
    left: relative(rtl ? 'endMargin' : 'startMargin')
      ? rtl
        ? 'marginEnd'
        : 'marginStart'
      : 'marginLeft',
    right: relative(rtl ? 'startMargin' : 'endMargin')
      ? rtl
        ? 'marginStart'
        : 'marginEnd'
      : 'marginRight',
    top: 'marginTop',
    bottom: 'marginBottom',
  };
  return {
    /** `side = target.side ± margin`: the margin added toward the view's inside, a start's and a top's after. */
    anchor(side: string, target: string, its: string) {
      const s = sideOf(side);
      const m = s ? px[s] : 0;
      if (s) said.add(s);
      const by =
        m === 0
          ? ''
          : ` ${(side === 'end' || side === 'right' || side === 'bottom') === m > 0 ? '-' : '+'} ${dp(Math.abs(m), p.density)}`;
      return `${side} = ${target}.${its}${by}`;
    },
    /** The margins no anchor said, as they were given. */
    rest() {
      const left = (['left', 'top', 'right', 'bottom'] as const).filter(
        (s) => !said.has(s) && px[s] !== 0,
      );
      const same =
        left.length === 4 &&
        left.every((s) => px[s] === px.left) &&
        names.left === 'marginLeft' &&
        names.right === 'marginRight';
      if (same) return [`margin = ${dp(px.left, p.density)}`];
      const order: Sides[] = [startSide, 'top', endSide, 'bottom'];
      return order
        .filter((s) => left.includes(s))
        .map((s) => `${names[s]} = ${dp(px[s], p.density)}`);
    },
  };
}

function sizeOf(p: Placement, axis: 'width' | 'height', constrained: boolean) {
  const v = p.values[axis];
  if (v === -1) return 'match_parent';
  if (v === -2) return 'wrap_content';
  if (typeof v !== 'number') return '?';
  if (v !== 0 || !constrained) return dp(v, p.density);
  const by = axis === 'width' ? 'Width' : 'Height';
  const kind = p.values[`matchConstraintDefault${by}`];
  const percent = Number(p.values[`matchConstraintPercent${by}`] ?? 1);
  return kind === 2
    ? `0dp (match_constraint, ${figure(percent * 100)}% of parent)`
    : kind === 1
      ? '0dp (match_constraint, wrap)'
      : '0dp (match_constraint)';
}

/** The parent's line: its class, the kind of layout it is where it only extends one, and what of it places children. */
function parentLine(p: Placement, kind: string | undefined) {
  if (!p.parent[0]) return 'in its window';
  const own = short(p.parent[0]);
  const parts = [`in ${own}`];
  if (kind && short(kind) !== own) parts.push(`a ${short(kind)}`);
  const l = p.layout;
  if (l.mOrientation !== undefined) parts.push(l.mOrientation === 1 ? 'vertical' : 'horizontal');
  const given = l.mGravity === undefined ? 0 : writtenGravity(l.mGravity);
  if (given !== 0) parts.push(`gravity ${gravityOf(given)}`);
  if ((l.mWeightSum ?? 0) > 0) parts.push(`weightSum ${figure(l.mWeightSum ?? 0)}`);
  return parts.join(', ');
}

type Margins = ReturnType<typeof marginsOf>;

/** A ConstraintLayout's anchors, bias, ratio and chains, each a line. */
function constraintLines(p: Placement, m: Margins, name: (id: number) => string) {
  const v = p.values;
  const lines = ANCHORS.flatMap(([field, side, its]) => {
    const to = v[field];
    if (typeof to !== 'number' || to === -1) return [];
    return [m.anchor(side, to === 0 ? 'parent' : name(to), its)];
  });
  for (const axis of ['horizontal', 'vertical'] as const) {
    const bias = v[`${axis}Bias`];
    if (typeof bias === 'number' && Math.abs(bias - 0.5) > 1e-6)
      lines.push(`${axis} bias = ${figure(bias)}`);
    const chain = chainOf(p, axis);
    if (chain)
      lines.push(
        `${axis} chain = ${chain.ids.map(name).join(', ')}: ${CHAIN_STYLES[chain.style] ?? String(chain.style)}`,
      );
    const weight = v[`${axis}Weight`];
    if (chain && typeof weight === 'number' && weight >= 0)
      lines.push(`${axis} weight = ${figure(weight)}`);
  }
  if (typeof v.dimensionRatio === 'string') lines.push(`ratio = ${v.dimensionRatio}`);
  return lines;
}

/** The chain of siblings the view is in along `axis`, head first, with the head's style; none where it is in none. */
function chainOf(p: Placement, axis: 'horizontal' | 'vertical') {
  const siblings = p.siblings;
  if (!siblings || !toSibling(p.values)) return undefined;
  const byId = new Map(siblings.map((s) => [s.id, s.values]));
  const [before, after] =
    axis === 'horizontal'
      ? [
          ['startToEnd', 'leftToRight'],
          ['endToStart', 'rightToLeft'],
        ]
      : [['topToBottom'], ['bottomToTop']];
  const link = (v: Record<string, number> | undefined, keys: string[]) =>
    keys.map((k) => v?.[k] ?? -1).find((x) => x > 0);
  // a link holds where each of the two names the other
  const prev = (id: number) => {
    const to = link(byId.get(id), before);
    return to !== undefined && link(byId.get(to), after) === id ? to : undefined;
  };
  const next = (id: number) => {
    const to = link(byId.get(id), after);
    return to !== undefined && link(byId.get(to), before) === id ? to : undefined;
  };
  let head = p.id;
  for (let back = prev(head); back !== undefined && back !== p.id; back = prev(head)) head = back;
  const ids = [head];
  for (let on = next(head); on !== undefined && !ids.includes(on); on = next(on)) ids.push(on);
  if (ids.length < 2) return undefined;
  return { ids, style: byId.get(head)?.[`${axis}ChainStyle`] ?? 0 };
}

/** A RelativeLayout's rules as given, each a line. */
function relativeLines(p: Placement, m: Margins, name: (id: number) => string) {
  const rules = (p.values.mInitialRules ?? p.values.mRules) as number[] | undefined;
  if (!Array.isArray(rules)) return [];
  return RULES.flatMap(([at, side, its, own]) => {
    const r = rules[at] ?? 0;
    if (r === 0) return [];
    if (own)
      return [
        side.startsWith('center') ? `${side} = parent.${its}` : m.anchor(side, 'parent', its),
      ];
    return [side === 'baseline' ? `baseline = ${name(r)}.baseline` : m.anchor(side, name(r), its)];
  });
}

/** What the view's padding is, as one line, or none where it has none. */
function paddingLine(p: Placement) {
  const [l = 0, t = 0, r = 0, b = 0] = p.padding;
  const d = (px: number) => dp(px, p.density);
  if (l === 0 && t === 0 && r === 0 && b === 0) return [];
  if (l === t && t === r && r === b) return [`padding = ${d(l)}`];
  if (l === r && t === b) return [`padding = ${d(l)} horizontal, ${d(t)} vertical`];
  return [`padding = left ${d(l)}, top ${d(t)}, right ${d(r)}, bottom ${d(b)}`];
}

/**
 * What places a view, a line each, as an Android layout gives it: the parent and its kind, the view's size, then its
 * kind's rules, its margins and its padding, a value in dp. `name`: an id's resource name, as `@id/title`.
 */
export function placementLines(p: Placement, name: (id: number) => string) {
  const kind = KINDS.find((k) => p.parent.includes(k));
  const constrained = p.params.includes(CONSTRAINT);
  const m = marginsOf(p);
  const v = p.values;
  const own = constrained
    ? constraintLines(p, m, name)
    : kind === 'android.widget.RelativeLayout'
      ? relativeLines(p, m, name)
      : [];
  if (typeof v.weight === 'number' && v.weight > 0) own.push(`weight = ${figure(v.weight)}`);
  if (typeof v.gravity === 'number' && v.gravity !== -1)
    own.push(`layout_gravity = ${gravityOf(v.gravity)}`);
  const unread =
    p.params[0] && !KNOWN_PARAMS.has(p.params[0])
      ? [`${short(p.params[0]).replaceAll('$', '.')}: its own fields are not read`]
      : [];
  return [
    parentLine(p, kind),
    `width = ${sizeOf(p, 'width', constrained)}`,
    `height = ${sizeOf(p, 'height', constrained)}`,
    ...own,
    ...m.rest(),
    ...paddingLine(p),
    ...unread,
  ];
}
