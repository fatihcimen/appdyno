import type { Confidence } from '@appdyno/protocol';
import { fold } from '../screen/fold.js';
import type { ScreenElement } from '../screen/model.js';
import { colourDistance } from './delta-e.js';
import { type DesignFrame, type DesignNode, nodeLink } from './frame.js';

/** A box from the top left, in the screen's units. */
export type DesignBox = { x: number; y: number; w: number; h: number };

/** The screen a design is compared with: its size and elements in the same units, points or dp. */
export type DesignScreen = {
  width: number;
  height: number;
  unit: 'pt' | 'dp';
  elements: ScreenElement[];
  /** What the system draws over the app, a status bar, a home indicator, a keyboard: compared nowhere. */
  skip?: DesignBox[];
  /** The colours a picture of the screen shows for an element, `#RRGGBB`: its ground, and its words' ink. */
  coloursOf?: (e: ScreenElement) => Colours | undefined;
};

/** A ground and an ink, `#RRGGBB`, as a picture shows them. */
export type Colours = { fill?: string; ink?: string };

export type DesignDifference = {
  kind: 'differs' | 'missing' | 'extra';
  node?: { id: string; type: string; name?: string; link?: string };
  element?: { ref: string; role: string };
  /** What a person calls it: its words, else its name. */
  label: string;
  /** Each way it differs: `8 pt lower, 4 pt narrower`, `fill #1E6FE0, design #1A73E8 (Brand/Primary)`. */
  says: string[];
  confidence: Confidence;
  /** Where it stands in the screen's units, as the design has it once put on the screen, and as the screen has it. */
  boxes?: { design?: DesignBox; screen?: DesignBox };
};

export type DesignComparison = {
  /** Screen units a unit of the frame. */
  scale: number;
  /** How far the frame was moved onto the screen once scaled: the median of `by` pairs of the same words. */
  moved: { x: number; y: number; by: number };
  /** The design's texts, instances and shapes with a ground of their own, on the screen's height. */
  compared: number;
  matched: number;
  /** Below the screen's height: a frame taller than the screen scrolls, and what is below is not looked for. */
  below: number;
  differences: DesignDifference[];
  /** What was not compared, and why. */
  notCompared: string[];
};

/** Off by more than this many of the screen's units is a difference; a size also by more than this share of itself. */
const OFF = 2;
const OFF_SHARE = 0.03;
/** CIEDE2000 past which two colours read as different. */
const APART = 3;
/** Two boxes whose overlap is this much of what both cover are the same thing. */
const SAME_PLACE = 0.5;

const said = (s: string | undefined) =>
  fold(s ?? '')
    .replace(/\s+/g, ' ')
    .trim();
const boxOf = (e: ScreenElement): DesignBox => ({
  x: e.rect.x,
  y: e.rect.y,
  w: e.rect.width,
  h: e.rect.height,
});
const scaled = (n: DesignBox, k: number, dx = 0, dy = 0): DesignBox => ({
  x: n.x * k + dx,
  y: n.y * k + dy,
  w: n.w * k,
  h: n.h * k,
});
const centre = (b: DesignBox) => [b.x + b.w / 2, b.y + b.h / 2] as const;
const holds = (outer: DesignBox, inner: DesignBox, slack = 1) =>
  inner.x >= outer.x - slack &&
  inner.y >= outer.y - slack &&
  inner.x + inner.w <= outer.x + outer.w + slack &&
  inner.y + inner.h <= outer.y + outer.h + slack;

/** How much two boxes overlap, of all they cover: 1 the same box, 0 apart. */
function overlap(a: DesignBox, b: DesignBox): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / (a.w * a.h + b.w * b.h - w * h);
}

const median = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length === 0 ? 0 : s.length % 2 ? (s[m] ?? 0) : ((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2;
};

function nearest(els: ScreenElement[], to: DesignBox): ScreenElement | undefined {
  const [cx, cy] = centre(to);
  let best: ScreenElement | undefined;
  let far = Infinity;
  for (const e of els) {
    const [x, y] = centre(boxOf(e));
    const d = Math.hypot(x - cx, y - cy);
    if (d < far) [best, far] = [e, d];
  }
  return best;
}

/** The nodes that mean something on a screen: texts, instances, and shapes with a ground of their own but the frame's. */
function comparedOf(frame: DesignFrame): DesignNode[] {
  const whole = frame.frame.width * frame.frame.height;
  return frame.nodes.filter(
    (n) =>
      n.w > 0 &&
      n.h > 0 &&
      (n.type === 'TEXT' || n.type === 'INSTANCE' || (!!n.fill && n.w * n.h < 0.9 * whole)),
  );
}

/**
 * What stands for a text where the screen lists the thing around it, as a button listed by its words: of the text and
 * the nodes that hold it, the one nearest the element's size.
 */
function standIn(text: DesignNode, el: DesignBox, all: DesignNode[], k: number): DesignNode {
  const misfit = (o: DesignNode) => Math.abs(o.w * k - el.w) + Math.abs(o.h * k - el.h);
  let best = text;
  for (const o of all)
    if (
      o !== text &&
      o.w >= text.w &&
      o.h >= text.h &&
      holds(o, text, 0.5) &&
      misfit(o) < misfit(best)
    )
      best = o;
  return best;
}

/** Where an element stands apart from its design, each beyond what rounding moves. */
function geometry(d: DesignBox, e: DesignBox, unit: string): string[] {
  const n = (v: number) => `${String(Math.round(Math.abs(v)))} ${unit}`;
  const [dx, dy, dw, dh] = [e.x - d.x, e.y - d.y, e.w - d.w, e.h - d.h];
  return [
    ...(Math.abs(dy) > OFF ? [`${n(dy)} ${dy > 0 ? 'lower' : 'higher'}`] : []),
    ...(Math.abs(dx) > OFF ? [`${n(dx)} to the ${dx > 0 ? 'right' : 'left'}`] : []),
    ...(Math.abs(dw) > Math.max(OFF, OFF_SHARE * d.w)
      ? [`${n(dw)} ${dw > 0 ? 'wider' : 'narrower'}`]
      : []),
    ...(Math.abs(dh) > Math.max(OFF, OFF_SHARE * d.h)
      ? [`${n(dh)} ${dh > 0 ? 'taller' : 'shorter'}`]
      : []),
  ];
}

/**
 * Where a picture's colours read as other than the design's: a shape's ground, a text's ink, by the style named. A frame
 * that declares none has them read from its own picture, by `drawn`.
 */
function colours(
  text: DesignNode,
  shape: DesignNode,
  seen: Colours | undefined,
  drawn?: (n: DesignNode) => Colours | undefined,
) {
  const fill = shape.fill ?? (shape.type === 'TEXT' ? undefined : drawn?.(shape)?.fill);
  const ink = text.ink ?? (text.type === 'TEXT' ? drawn?.(text)?.ink : undefined);
  const apart = (now: string | undefined, meant: string | undefined) =>
    !!now && !!meant && (colourDistance(now, meant) ?? 0) > APART;
  const style = (n: DesignNode) => (n.style ? ` (${n.style})` : '');
  return [
    ...(apart(seen?.fill, fill)
      ? [`fill ${String(seen?.fill)}, design ${String(fill)}${style(shape)}`]
      : []),
    ...(text.type === 'TEXT' && apart(seen?.ink, ink)
      ? [`text ${String(seen?.ink)}, design ${String(ink)}${style(text)}`]
      : []),
  ];
}

type Pair = {
  node: DesignNode;
  shape: DesignNode;
  el: ScreenElement;
  by: 'words' | 'name' | 'overlap';
};

/**
 * A design's frame against a screen. The frame is scaled to the screen's width and moved by the median offset of the
 * texts whose words both show, which absorbs a status bar drawn otherwise and a screen scrolled a little. Then each node
 * that means something is paired one to one with an element: by the same words, by a layer named as an element's id or
 * words, else by where both stand. What a pair says apart, what the design has with words and the screen has not, and
 * what the screen has with words and the design has nowhere, are the differences. `drawn` reads a node's colours from
 * the frame's picture, for a frame that declares none.
 */
export function compareDesign(
  frame: DesignFrame,
  screen: DesignScreen,
  drawn?: (n: DesignNode) => Colours | undefined,
): DesignComparison {
  const k = screen.width / frame.frame.width;
  const skipped = (b: DesignBox) => {
    const [x, y] = centre(b);
    return (screen.skip ?? []).some(
      (s) => x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h,
    );
  };
  const els = screen.elements.filter(
    (e) => !e.loading && e.rect.width > 0 && e.rect.height > 0 && !skipped(boxOf(e)),
  );
  const nodes = comparedOf(frame);
  const used = new Set<ScreenElement>();
  const done = new Set<DesignNode>();
  const pairs: Pair[] = [];
  const take = (node: DesignNode, el: ScreenElement, by: Pair['by']) => {
    const shape = node.type === 'TEXT' ? standIn(node, boxOf(el), frame.nodes, k) : node;
    pairs.push({ node, shape, el, by });
    used.add(el);
    done.add(node).add(shape);
  };
  const free = (test: (e: ScreenElement) => boolean) => els.filter((e) => !used.has(e) && test(e));
  for (const n of nodes) {
    const words = said(n.text);
    const near =
      words &&
      nearest(
        free((e) => [e.label, e.whole, e.value].some((s) => said(s) === words)),
        scaled(n, k),
      );
    if (near) take(n, near, 'words');
  }
  const moved = {
    x: median(pairs.map((p) => centre(boxOf(p.el))[0] - centre(scaled(p.shape, k))[0])),
    y: median(pairs.map((p) => centre(boxOf(p.el))[1] - centre(scaled(p.shape, k))[1])),
    by: pairs.length,
  };
  const at = (n: DesignNode) => scaled(n, k, moved.x, moved.y);
  const shown = nodes.filter((n) => at(n).y < screen.height && !skipped(at(n)));
  for (const n of shown) {
    const name = said(n.name);
    const near =
      !done.has(n) &&
      name &&
      nearest(
        free((e) => said(e.id) === name || said(e.label) === name),
        at(n),
      );
    if (near) take(n, near, 'name');
  }
  const close = shown
    .filter((n) => !done.has(n))
    .flatMap((n) =>
      free((e) => n.type !== 'TEXT' || !!e.label).map((e) => ({
        n,
        e,
        o: overlap(at(n), boxOf(e)),
      })),
    )
    .filter((c) => c.o >= SAME_PLACE)
    .sort((a, b) => b.o - a.o);
  for (const c of close) if (!done.has(c.n) && !used.has(c.e)) take(c.n, c.e, 'overlap');
  const differences = [
    ...pairs.flatMap((p) => differs(p, at, screen, drawn)),
    ...missing(shown, done, at),
    ...extra(els, used, frame.nodes, at),
  ].map((d) => (d.node ? { ...d, node: { ...d.node, ...linkOf(frame, d.node.id) } } : d));
  return {
    scale: k,
    moved,
    compared: shown.length,
    matched: shown.filter((n) => done.has(n)).length,
    below: nodes.filter((n) => at(n).y >= screen.height).length,
    differences,
    notCompared: [
      ...(frame.lacks.includes('fills') && !drawn
        ? ['colours: the design gives none']
        : screen.coloursOf
          ? []
          : ['colours: no picture of the screen']),
      ...(frame.lacks.includes('texts') ? ['what is missing: the design gives no words'] : []),
      'type sizes: the screen gives none',
    ],
  };
}

const linkOf = (frame: DesignFrame, id: string) => {
  const link = nodeLink(frame.frame.url, id);
  return link ? { link } : {};
};
const nodeOf = (n: DesignNode) => ({ id: n.id, type: n.type, ...(n.name && { name: n.name }) });

function differs(
  p: Pair,
  at: (n: DesignNode) => DesignBox,
  screen: DesignScreen,
  drawn?: (n: DesignNode) => Colours | undefined,
): DesignDifference[] {
  const where = geometry(at(p.shape), boxOf(p.el), screen.unit);
  const tint = colours(p.node, p.shape, screen.coloursOf?.(p.el), drawn);
  const says = [...(where.length ? [where.join(', ')] : []), ...tint];
  if (says.length === 0) return [];
  return [
    {
      kind: 'differs',
      // the node whose place and ground were compared: a button's, where its words were what paired it
      node: nodeOf(p.shape),
      element: { ref: p.el.ref, role: p.el.role },
      label: p.node.text ?? (p.el.label || p.node.name || p.node.id),
      says,
      boxes: { design: at(p.shape), screen: boxOf(p.el) },
      // a pair by place alone, or a colour read from pixels, may be wrong; words and boxes are not
      confidence: p.by === 'overlap' || tint.length > 0 ? 'likely' : 'certain',
    },
  ];
}

/** The design's texts with words that nothing on the screen paired with. */
const missing = (
  shown: DesignNode[],
  done: Set<DesignNode>,
  at: (n: DesignNode) => DesignBox,
): DesignDifference[] =>
  shown
    .filter((n) => n.type === 'TEXT' && n.text && !done.has(n))
    .map((n): DesignDifference => ({
      kind: 'missing',
      node: nodeOf(n),
      label: n.text ?? n.id,
      says: ['not on the screen'],
      confidence: 'likely',
      boxes: { design: at(n) },
    }));

/**
 * The screen's elements with words that nothing in the design stands for: not one paired, not part of one paired (a
 * cell's text, or the cell around it, said in the same words), and no node of the design where it stands or by its words.
 */
function extra(
  els: ScreenElement[],
  used: Set<ScreenElement>,
  all: DesignNode[],
  at: (n: DesignNode) => DesignBox,
): DesignDifference[] {
  const paired = [...used];
  const partOf = (e: ScreenElement) =>
    paired.some((u) => {
      const [a, b] = [said(u.label), said(e.label)];
      const nested = holds(boxOf(u), boxOf(e)) || holds(boxOf(e), boxOf(u));
      return nested && (a.includes(b) || b.includes(a));
    });
  const drawn = (e: ScreenElement) =>
    all.some(
      (n) =>
        said(n.name) === said(e.label) ||
        said(n.text) === said(e.label) ||
        overlap(at(n), boxOf(e)) >= SAME_PLACE,
    );
  return els
    .filter((e) => !used.has(e) && said(e.label) && !partOf(e) && !drawn(e))
    .map((e): DesignDifference => ({
      kind: 'extra',
      element: { ref: e.ref, role: e.role },
      label: e.label,
      says: ['not in the design'],
      confidence: 'likely',
      boxes: { screen: boxOf(e) },
    }));
}

const SURE: Record<Confidence, string> = {
  certain: 'Certain',
  likely: 'Likely',
  'needs-human': 'Needs a person',
};
const signed = (v: number) => {
  const r = Math.round(v);
  return r > 0 ? `+${String(r)}` : String(r);
};

/** The answer's first line: what was compared with what, how the frame was put on the screen, and the counts. */
export function designHeadline(
  c: DesignComparison,
  frame: DesignFrame,
  device: { name: string; width: number; height: number; unit: string },
): string {
  const count = (kind: DesignDifference['kind']) =>
    c.differences.filter((d) => d.kind === kind).length;
  const scale = `×${String(Math.round(c.scale * 100) / 100)}`;
  const moved = c.moved.by
    ? `moved ${signed(c.moved.x)}, ${signed(c.moved.y)} ${device.unit} by ${String(c.moved.by)} texts alike`
    : 'not moved: no texts alike';
  const f = frame.frame;
  return `Design "${f.name}" ${String(f.width)}×${String(f.height)} on ${device.name} ${String(device.width)}×${String(device.height)} (${scale}, ${moved}): ${String(c.matched)} of ${String(c.compared)} matched; ${String(count('differs'))} differ, ${String(count('missing'))} missing, ${String(count('extra'))} extra.`;
}

/** One difference as a line: `≠ "Sign in" button: 8 pt lower; fill #1E6FE0, design #1A73E8. Certain. node 12:34, ref e5` */
export function differenceLine(d: DesignDifference): string {
  const mark = d.kind === 'differs' ? '≠' : d.kind === 'missing' ? '−' : '+';
  const what = d.element?.role ?? d.node?.type.toLowerCase() ?? '';
  const ids = [
    ...(d.node ? [`node ${d.node.id}`] : []),
    ...(d.element ? [`ref ${d.element.ref}`] : []),
  ];
  return `${mark} "${d.label}" ${what}: ${d.says.join('; ')}. ${SURE[d.confidence]}. ${ids.join(', ')}`;
}
