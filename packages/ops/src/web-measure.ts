import { asName, onLine, quoted, type Rect } from '@appdyno/core';

/** Matches measured: a selector that names many is narrowed, not paged. */
export const MEASURED = 5;

/** A box in CSS pixels of the page. */
export type Box = { x: number; y: number; w: number; h: number };
const BOXES = ['margin', 'border', 'padding', 'content'] as const;
type Boxes = Record<(typeof BOXES)[number], Box>;
export type Measure = {
  tag: string;
  selector?: string;
  inline?: string;
  boxes?: Boxes;
  computed: Record<string, string>;
};
/** What the page answers to `MEASURE`. */
type Read = { width: number; count: number; matches: Measure[] };
export type Measured = Read | { bad: string };

/**
 * Each property as the engines give it computed, and its initial value there: one is shown only where it differs.
 * Empty where the engine gives the value resolved, which no initial matches: those are shown always.
 */
const PROPERTIES: [string, string][] = [
  ['display', 'inline'],
  ['position', 'static'],
  ['box-sizing', 'content-box'],
  ['width', ''],
  ['height', ''],
  ['font-family', ''],
  ['font-size', ''],
  ['font-weight', '400'],
  ['line-height', 'normal'],
  ['color', ''],
  ['background-color', 'rgba(0, 0, 0, 0)'],
  ['opacity', '1'],
  ['z-index', 'auto'],
  ['overflow', 'visible'],
  // the boxes of a transformed element are of its drawing: this says by what
  ['transform', 'none'],
];
const FLEX: [string, string][] = [
  ['flex-direction', 'row'],
  ['flex-wrap', 'nowrap'],
  ['justify-content', 'normal'],
  ['align-items', 'normal'],
  ['gap', 'normal'],
];
const GRID: [string, string][] = [
  ['grid-template-columns', 'none'],
  ['grid-template-rows', 'none'],
  // 'legacy' as written, 'normal' as Chromium 158 computes it
  ['justify-items', 'normal'],
  ['align-items', 'normal'],
  ['gap', 'normal'],
];

/**
 * The boxes and the computed style of what `selector` names, from the four sides of each box by their longhands, as
 * a shorthand's text differs between the engines. An element the selector cannot name answers `bad`.
 */
export const MEASURE = (selector: string) => `(() => {
  let all;
  try { all = document.querySelectorAll(${JSON.stringify(selector)}); } catch (e) { return { bad: String(e && e.message || e) }; }
  const side = (s, name) => ['top', 'right', 'bottom', 'left'].map((d) => parseFloat(s.getPropertyValue(name.replace('*', d))) || 0);
  // as few values as the shorthand takes, as a person writes it
  const sides = ([t, r, b, l]) => (r !== l ? [t, r, b, l] : t !== b ? [t, r, b] : t !== r ? [t, r] : [t]).map((n) => n + 'px').join(' ');
  const out = [];
  for (const e of Array.prototype.slice.call(all, 0, ${MEASURED})) {
    const s = getComputedStyle(e);
    const computed = {};
    const shown = (list) => { for (const [p, initial] of list) { const v = s.getPropertyValue(p); if (v && v !== initial) computed[p] = v; } };
    shown(${JSON.stringify(PROPERTIES)});
    const display = s.getPropertyValue('display');
    if (/flex/.test(display)) shown(${JSON.stringify(FLEX)});
    if (/grid/.test(display)) shown(${JSON.stringify(GRID)});
    const [mt, mr, mb, ml] = side(s, 'margin-*');
    const [bt, br, bb, bl] = side(s, 'border-*-width');
    const [pt, pr, pb, pl] = side(s, 'padding-*');
    if (mt || mr || mb || ml) computed.margin = sides([mt, mr, mb, ml]);
    if (pt || pr || pb || pl) computed.padding = sides([pt, pr, pb, pl]);
    if (bt || br || bb || bl) computed.border = sides([bt, br, bb, bl]) + ' ' + s.getPropertyValue('border-top-style') + ' ' + s.getPropertyValue('border-top-color');
    // shortcut: an inline element across two lines gives the box that holds them, not its lines; getClientRects when an agent needs them
    const r = e.getBoundingClientRect();
    const drawn = display !== 'none' && (r.width > 0 || r.height > 0);
    const border = { x: r.left, y: r.top, w: r.width, h: r.height };
    const padding = { x: border.x + bl, y: border.y + bt, w: border.w - bl - br, h: border.h - bt - bb };
    // no key at all for what it lacks: WebKit's inspector sends an undefined as null
    const inline = e.getAttribute('style');
    out.push({ tag: e.tagName.toLowerCase(), ...(e.id && { selector: '#' + CSS.escape(e.id) }), ...(inline && { inline }), computed,
      ...(drawn && { boxes: {
        margin: { x: border.x - ml, y: border.y - mt, w: border.w + ml + mr, h: border.h + mt + mb },
        border,
        padding,
        content: { x: padding.x + pl, y: padding.y + pt, w: padding.w - pl - pr, h: padding.h - pt - pb },
      } }) });
  }
  return { width: innerWidth, count: all.length, matches: out };
})()`;

/** A box in tap units, where the web view shows on the screen: a page's CSS pixels scaled to it. */
const tapOf = (b: Box, view: Rect, k: number): Box => ({
  x: Math.round(view.x + b.x * k),
  y: Math.round(view.y + b.y * k),
  w: Math.round(b.w * k),
  h: Math.round(b.h * k),
});

const boxText = (b: Box) =>
  `${String(Math.round(b.x))},${String(Math.round(b.y))} ${String(Math.round(b.w))}x${String(Math.round(b.h))}`;

/**
 * The answer: per match, its name, a line per box in CSS pixels and in tap units, its style as written and one line
 * of what it computes to. `clean` takes a secret out of a style written with one.
 */
export function measureAnswer(dom: Read, view: Rect | undefined, clean: (t: string) => string) {
  const k = view && dom.width > 0 ? view.width / dom.width : undefined;
  const matches = dom.matches.map(({ inline, boxes, ...m }) => ({
    ...m,
    ...(inline && { inline: clean(inline) }),
    ...(boxes && { boxes }),
    ...(boxes &&
      view &&
      k && {
        tap: Object.fromEntries(BOXES.map((b) => [b, tapOf(boxes[b], view, k)])) as Boxes,
      }),
  }));
  const lines = matches.flatMap((m) => [
    `${asName(m.tag)}${m.selector ? ` ${onLine(m.selector)}` : ''}${m.boxes ? '' : ': no box, not drawn'}`,
    ...BOXES.flatMap((b) =>
      m.boxes ? [`  ${b} ${boxText(m.boxes[b])}${m.tap ? ` tap ${boxText(m.tap[b])}` : ''}`] : [],
    ),
    ...(m.inline ? [`  style ${quoted(m.inline)}`] : []),
    `  ${Object.entries(m.computed)
      .map(([p, v]) => `${p}: ${v}`)
      .join('; ')}`,
  ]);
  const more = dom.count - matches.length;
  return {
    text: [
      `${String(dom.count)} match${dom.count === 1 ? '' : 'es'} (box x,y wxh in CSS pixels${k ? ', then in tap units' : ''})`,
      ...lines,
      ...(more > 0 ? [`${String(more)} more not measured: a narrower selector names them`] : []),
      'another property: web_eval with getComputedStyle',
    ].join('\n'),
    matches,
    ...(more > 0 && { more }),
  };
}
