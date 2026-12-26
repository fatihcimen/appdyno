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
  const name = unhashed(at > 0 ? cls.slice(0, at) : cls);
  return onLine(at > 0 ? `${name}<…>` : name);
};

const HASHED = / in _[0-9A-F]{32}\)/g;
const SPACE = /\s/;

/**
 * Each `(Name in _A98CD29F…)` as `Name`, as replacing `\((\S+) in _[0-9A-F]{32}\)` everywhere would: from the first `(`
 * of the run of non-spaces that the hash ends. In one pass, as that pattern is not on a long run with no hash after it.
 */
export function unhashed(name: string) {
  let out = '';
  let done = 0;
  for (const m of name.matchAll(HASHED)) {
    let start = m.index;
    while (start > done && !SPACE.test(name.charAt(start - 1))) start--;
    const open = m.index > start ? name.slice(start, m.index - 1).indexOf('(') : -1;
    if (open < 0) continue;
    out += name.slice(done, start + open) + name.slice(start + open + 1, m.index);
    done = m.index + m[0].length;
  }
  return out + name.slice(done);
}

const drawn = (v: NativeView) =>
  !v.hidden && (v.alpha ?? 1) > 0 && v.rect.width > 0 && v.rect.height > 0;
const wordless = (v: NativeView) => !v.id && !v.label && !v.text;

/** A class by its own name, for a role that gives no package or module: `TextView`, `_UIHostingView`. */
const ownName = (cls: string) => {
  const plain = cls.split('<')[0] ?? cls;
  return plain.slice(plain.lastIndexOf('.') + 1);
};

/** SwiftUI's wrappers around what an app wrote, which its debug data lists as nodes of their own. */
const WRAPPER =
  /^(SwiftUI\.(TupleView|_ConditionalContent|ModifiedContent|AnyView|EmptyView)|Swift\.Optional)\b/;

/** What the lines leave out and raw data keeps, each by what the last line calls it; its children stand in its place. */
const UNLISTED = {
  layer: ['drawing layer', 'drawing layers'],
  modifier: ['modifier', 'modifiers'],
  wrapper: ["wrapper of SwiftUI's own", "wrappers of SwiftUI's own"],
  helper: ['view Compose draws with', 'views Compose draws with'],
} as const;
function unlisted(v: NativeView): keyof typeof UNLISTED | undefined {
  if (v.part === 'layer' || v.part === 'modifier') return v.part;
  if (v.part === 'made' && v.origin === 'Compose') return 'helper';
  // a node of SwiftUI's data that is neither a view nor a modifier has no part: one of its own by its name is a wrapper
  const own = WRAPPER.test(v.class) || (v.part === undefined && v.class.startsWith('SwiftUI._'));
  return v.from === 'swiftui' && own ? 'wrapper' : undefined;
}
/** A modifier or a wrapper holds a view whatever place it has itself. */
const placeless = (v: NativeView) => ['modifier', 'wrapper'].includes(unlisted(v) ?? '');

/** What a line last said of the views above one: their controller, their origin, and whether a framework made them. */
type Held = { owner?: string | undefined; origin?: string | undefined; made?: boolean };

/**
 * A view as a line names it, after what the line above held: its origin in brackets where it changes, a representable
 * by its own type in place of its host's class, `(made by SwiftUI)` on the first of the views SwiftUI made, `host` on
 * a host, and its controller where it changes.
 */
function named(v: NativeView, held: Held): string {
  const tag = v.origin !== undefined && v.origin !== held.origin ? `[${v.origin}] ` : '';
  const kind = v.class.includes('ViewControllerRepresentable') ? 'UIViewController' : 'UIView';
  const name = v.representable
    ? `${ownName(onLine(v.representable))} (${kind}Representable)`
    : shortClass(v.class);
  const by = v.part === 'made' ? v.origin : undefined;
  const part =
    by && !held.made ? ` (made by ${by})` : v.part === 'host' && !v.representable ? ' host' : '';
  const owner =
    v.controller !== undefined && v.controller !== held.owner
      ? ` (${shortClass(v.controller)})`
      : '';
  held.origin = v.origin ?? held.origin;
  held.made = by !== undefined;
  held.owner = v.controller ?? held.owner;
  return `${tag}${name}${part}${owner}`;
}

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
  const open = drawnViews(tree);
  // the views a line is written for, of these and of what the unlisted among them hold
  const listed = (of: number[]): number[] =>
    of.flatMap((k) => (!open[k] ? [] : unlisted(at(k)) ? listed(kids.get(k) ?? []) : [k]));
  const shown = (i: number) => listed(kids.get(i) ?? []);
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
  const walk = (start: number, depth: number, above: Held) => {
    const run = [start];
    let last = start;
    for (let next = shown(last); next.length === 1 && wordless(at(last)); next = shown(last)) {
      last = must(next[0], 'the one child');
      run.push(last);
    }
    drawnAll += run.length;
    const held = { ...above };
    const names = run.map((i) => named(at(i), held));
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
  for (const i of listed(tree.views.flatMap((v, k) => (v.parent === undefined ? [k] : []))))
    walk(i, 0, {});
  if (drawnAll > placed) lines.push(`… ${drawnAll - placed} more views past these ${max} lines`);
  const left = Object.entries(UNLISTED).flatMap(([kind, words]) => {
    const n = tree.views.filter((v, i) => open[i] && unlisted(v) === kind).length;
    return n > 0 ? [`${n} ${words[n > 1 ? 1 : 0]}`] : [];
  });
  if (left.length > 0)
    lines.push(
      `${[left.slice(0, -1).join(', '), left.at(-1)].filter(Boolean).join(' and ')} not listed: raw has them`,
    );
  if (tree.truncated)
    lines.push('the device cut the tree short: views past its limit are not here');
  return lines;
}

/** One view's line, as `viewLines` writes the last of a run: with its origin, where the device told it. */
export const viewLine = (v: NativeView, clean: (s: string) => string) =>
  `${named(v, { owner: v.controller })} ${described(v, clean)}`;

/**
 * What places a view that no constraint or layout parameter does, for one read from a framework's own data: a line a
 * read of its placing would give, with no such read made.
 */
export const placedBy = (v: NativeView) =>
  v.from === 'swiftui'
    ? 'placed by SwiftUI: no constraints'
    : v.from && 'placed by Compose: no layout parameters';

/**
 * How many of the views the lines show are each origin's, the most first, and how many are the system's chrome, as one
 * line; none where the device told no origin.
 */
export function originsLine(tree: ViewTree): string | undefined {
  const shown = shownViews(tree);
  const counts = new Map<string, number>();
  tree.views.forEach((v, i) => {
    const of = v.part === 'system' ? 'system' : v.origin;
    if (shown[i] && of) counts.set(of, (counts.get(of) ?? 0) + 1);
  });
  const system = counts.get('system');
  counts.delete('system');
  const said = [...counts].sort((a, b) => b[1] - a[1]).map(([of, n]) => `${n} ${of}`);
  if (system) said.push(`${system} system`);
  return said.length > 0 ? `origins: ${said.join(', ')}` : undefined;
}

/**
 * Which views are on the screen: each drawn, in a view that is, a modifier or a wrapper whatever its own place. A
 * parent comes before its children.
 */
export function drawnViews(tree: ViewTree): boolean[] {
  const open: boolean[] = [];
  tree.views.forEach((v, i) => {
    open[i] = (placeless(v) || drawn(v)) && (v.parent === undefined || open[v.parent] === true);
  });
  return open;
}

/** Which views the lines show: those on the screen that a line is written for. */
export function shownViews(tree: ViewTree): boolean[] {
  return drawnViews(tree).map((open, i) => open && !unlisted(must(tree.views[i], 'a view')));
}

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
