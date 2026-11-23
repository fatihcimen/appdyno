import type { NativeView, ViewTree } from './device-views.js';
import { must } from './must.js';
import { asName, onLine, quoted } from './screen/diff.js';
import { cutAt, idOf } from './screen/model.js';
import { selectIn, type Selector } from './screen/select.js';

/** At most this many lines of views in an answer: the rest is counted. */
export const MAX_VIEW_LINES = 300;
const MAX_WORDS = 80;

/**
 * A class as a line shows it: a generic's arguments, which run to hundreds of characters in SwiftUI's, left out, and a
 * type private to its file by its own name, where Swift adds the file's 32-digit hash, `(Button in _A98CD29F…)`.
 */
const shortClass = (cls: string) => {
  const at = cls.indexOf('<');
  const name = (at > 0 ? cls.slice(0, at) : cls).replace(/\((\S+) in _[0-9A-F]{32}\)/g, '$1');
  return onLine(at > 0 ? `${name}<…>` : name);
};

const drawn = (v: NativeView) =>
  !v.hidden && (v.alpha ?? 1) > 0 && v.rect.width > 0 && v.rect.height > 0;
const wordless = (v: NativeView) => !v.id && !v.label && !v.text;

/**
 * What a line says of the last view of its run: its id (an Android one by its name, as a screen's lines say it), its
 * words (the label, else the text, and a text that differs from the label after it), its place in tap units, how clear
 * it is and its flags.
 */
function described(v: NativeView, clean: (s: string) => string) {
  const label = v.label && cutAt(clean(v.label), MAX_WORDS);
  const text = v.text && cutAt(clean(v.text), MAX_WORDS);
  const words = label || text;
  const id = idOf(v.id);
  const { x, y, width, height } = v.rect;
  return [
    ...(id ? [`#${asName(clean(id))}`] : []),
    ...(words ? [quoted(words)] : []),
    ...(label && text && text !== label ? [`text ${quoted(text)}`] : []),
    `${Math.round(x)},${Math.round(y)} ${Math.round(width)}x${Math.round(height)}`,
    ...(v.alpha !== undefined && v.alpha < 1 ? [`alpha ${v.alpha.toFixed(2)}`] : []),
    ...(v.flags ?? []),
  ].join(' ');
}

/**
 * The views as lines, each a space further in than its parent's. A view with one child and no words of its own is joined
 * to it by `>`, a controller named where it changes; what is not drawn is left out with what it holds. Two or more
 * siblings after one of their shape, as a list's rows, are one line with their places. `clean` takes a view's id and
 * words as an answer does, before they are cut.
 */
export function viewLines(tree: ViewTree, clean: (s: string) => string, max = MAX_VIEW_LINES) {
  const at = (i: number) => must(tree.views[i], 'a view of the tree');
  const kids = new Map<number, number[]>();
  tree.views.forEach((v, i) => {
    if (v.parent !== undefined) kids.set(v.parent, [...(kids.get(v.parent) ?? []), i]);
  });
  const shown = (i: number) => (kids.get(i) ?? []).filter((k) => drawn(at(k)));
  // what a view and all it holds are, but for places and words: a list's rows are one shape
  const shapes = new Map<number, string>();
  const shapeOf = (i: number): string => {
    const { class: cls, id, flags } = at(i);
    const known =
      shapes.get(i) ??
      `${cls}#${id ?? ''}[${flags?.join() ?? ''}](${shown(i).map(shapeOf).join()})`;
    shapes.set(i, known);
    return known;
  };
  const size = (i: number): number => shown(i).reduce((n, k) => n + size(k), 1);
  const lines: string[] = [];
  let placed = 0;
  let drawnAll = 0;
  const walk = (start: number, depth: number, owner: string | undefined) => {
    const run = [start];
    let last = start;
    for (let next = shown(last); next.length === 1 && wordless(at(last)); next = shown(last)) {
      last = must(next[0], 'the one child');
      run.push(last);
    }
    drawnAll += run.length;
    let held = owner;
    const names = run.map((i) => {
      const { class: cls, controller } = at(i);
      const changed = controller !== undefined && controller !== held;
      held = controller ?? held;
      return changed ? `${shortClass(cls)} (${shortClass(controller)})` : shortClass(cls);
    });
    if (lines.length < max) {
      lines.push(`${' '.repeat(depth)}${names.join(' > ')} ${described(at(last), clean)}`);
      placed += run.length;
    }
    const inner = shown(last);
    for (let n = 0; n < inner.length;) {
      const first = must(inner[n], 'a child');
      walk(first, depth + 1, held);
      let end = n + 1;
      while (end < inner.length && shapeOf(must(inner[end], 'a child')) === shapeOf(first)) end++;
      // siblings of the first one's shape after it, as a list's rows: one line, the first said whole
      const like = inner.slice(n + 1, end);
      n = like.length >= 2 ? end : n + 1;
      if (like.length < 2) continue;
      const views = like.reduce((all, i) => all + size(i), 0);
      drawnAll += views;
      if (lines.length >= max) continue;
      const places = like.map((i) => `${Math.round(at(i).rect.x)},${Math.round(at(i).rect.y)}`);
      lines.push(
        `${' '.repeat(depth + 1)}${shortClass(at(first).class)} ×${like.length} more as the one above, at ${places.join(' ')}`,
      );
      placed += views;
    }
  };
  tree.views.forEach((v, i) => {
    if (v.parent === undefined && drawn(v)) walk(i, 0, undefined);
  });
  if (drawnAll > placed) lines.push(`… ${drawnAll - placed} more views past these ${max} lines`);
  if (tree.truncated)
    lines.push('the device cut the tree short: views past its limit are not here');
  return lines;
}

/** One view's line, as `viewLines` writes the last of a run. */
export const viewLine = (v: NativeView, clean: (s: string) => string) =>
  `${shortClass(v.class)} ${described(v, clean)}`;

/** Which views the lines show: each drawn, in a view that is. A parent comes before its children. */
export function shownViews(tree: ViewTree): boolean[] {
  const shown: boolean[] = [];
  tree.views.forEach((v, i) => {
    shown[i] = drawn(v) && (v.parent === undefined || shown[v.parent] === true);
  });
  return shown;
}

/** A class by its own name, for a role that gives no package or module: `TextView`, `_UIHostingView`. */
const ownName = (cls: string) => {
  const plain = cls.split('<')[0] ?? cls;
  return plain.slice(plain.lastIndexOf('.') + 1);
};

/**
 * The indices of the views shown that a selector names, as it names elements: `id` the view's id, `text` its label or
 * text, `role` its class, whole or by its own name. `index` is left to the caller.
 */
export function selectViews(tree: ViewTree, sel: Omit<Selector, 'index'>): number[] {
  const shown = shownViews(tree);
  const whole = sel.role?.includes('.') ?? false;
  const named = tree.views.flatMap((v, at) =>
    shown[at]
      ? [
          {
            at,
            label: v.label ?? v.text ?? '',
            ...(v.text !== undefined && { whole: v.text }),
            ...(idOf(v.id) !== undefined && { id: idOf(v.id) }),
            role: whole ? v.class : ownName(v.class),
          },
        ]
      : [],
  );
  return selectIn(named, sel).map((n) => n.at);
}

/** A selector that names the view at `at` alone: its class whole, and its place among those shown of that class. */
export function selectorOfView(tree: ViewTree, at: number): Selector | undefined {
  const role = tree.views[at]?.class;
  const index = role === undefined ? -1 : selectViews(tree, { role }).indexOf(at);
  return index < 0 ? undefined : { role, index };
}

/**
 * The view a point is on, as it is drawn: the last shown that holds it, as views are drawn in the order of the walk, each
 * over those before it.
 */
export function viewAt(tree: ViewTree, p: { x: number; y: number }): number | undefined {
  const shown = shownViews(tree);
  for (let at = tree.views.length - 1; at >= 0; at--) {
    const r = must(tree.views[at], 'a view of the tree').rect;
    if (shown[at] && p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height)
      return at;
  }
  return undefined;
}
