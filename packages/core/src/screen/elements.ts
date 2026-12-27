import { NODE_FLAGS, type Traversal, type Tree } from '@appdyno/protocol';
import { must } from '../must.js';

export type Rect = { x: number; y: number; width: number; height: number };

/**
 * One element of the screen in the host's model (a flat list, each with its parent's index): what the
 * screen model reads, whatever platform it came from.
 */
export type UiElement = {
  /** Android: class name (`android.widget.Button`); iOS: element type. */
  type: string;
  /** Accessibility label (Android content description). */
  label?: string;
  text?: string;
  /** Android resource id (`pkg:id/name`) / iOS accessibility identifier. */
  identifier?: string;
  placeholder?: string;
  /** Device pixels on Android, points on iOS: the units taps are given in. */
  rect?: Rect;
  ref?: string;
  clickable?: boolean;
  focusable?: boolean;
  enabled?: boolean;
  visible?: boolean;
  checked?: boolean;
  focused?: boolean;
  selected?: boolean;
  editable?: boolean;
  password?: boolean;
  scrollable?: boolean;
  /** A list whose box is cut to its holder's (`cutLists`): what it holds shows within it alone; set only when true. */
  cut?: boolean;
  /** Android: a screen reader skips it (not important for accessibility); set only when true. */
  notImportant?: boolean;
  /** Android: a screen reader reads it with its children as one unit; set only when true. */
  screenReaderFocusable?: boolean;
  /** A heading, as a web page's h1 to h6 (Android 9+); set only when true. */
  heading?: boolean;
  /** Android 8+: a node Compose made, by the semantics id it lists, whatever a shrinker named; set only when true. */
  compose?: boolean;
  /** Android: a screen reader reads it before / after the element at this index (`a11y.read`'s hints). */
  traversalBefore?: number;
  traversalAfter?: number;
  /** Index of the parent in the flat list; absent for a root. */
  parent?: number;
  /** Android: its place in its parent's drawing, where the tree tells it: a sibling with a higher one is drawn over it. */
  z?: number;
  /** On a window's root: the window's place among the others, a higher one over a lower. */
  layer?: number;
  /** Package of the window the element is in (Android). */
  pkg?: string;
  /** In a system UI window that holds the focus: what is on the screen (Android). */
  prompt?: boolean;
  /** The stable refs' context: the text that tells this element from identical ones. */
  refContext?: string;
  name?: string;
  /** Its words are a placeholder's, drawn while they load: kept out of `label` and `text`; set only when true. */
  redacted?: boolean;
};

/** Where SF Symbols draw their glyphs: the private use area of plane 16, past what icon fonts take in the first. */
const SYMBOLS_PLANE = 0x100000;

/**
 * Words SwiftUI hides behind a placeholder while they load (`.redacted(reason: .placeholder)`), drawn as one SF Symbols
 * glyph for each letter, as iOS 27.2 gives U+100BB7: a run of one such glyph, two or more. One glyph alone, as an SF
 * Symbol a label carries, is a symbol and stays, and so is a run of an icon font's glyph, as five stars of a rating.
 */
export function redactedRun(s: string | undefined): boolean {
  const glyphs = Array.from(s?.replace(/\s+/g, '') ?? '');
  const [first] = glyphs;
  return (
    glyphs.length >= 2 &&
    (first?.codePointAt(0) ?? 0) >= SYMBOLS_PLANE &&
    glyphs.every((g) => g === first)
  );
}

/** Accessibility window types (Android) that are never the app's screen. */
const INPUT_METHOD = 2;
const ACCESSIBILITY_OVERLAY = 4;
const SYSTEM = 3;
const SYSTEM_UI = 'com.android.systemui';

/**
 * Unicode's private use areas, where an icon font draws its icons: a character of them says nothing to a reader. Not
 * U+F8FF, which Apple's fonts draw as its logo, in words as "\u{F8FF} Pay".
 */
const PRIVATE_USE = /[\u{E000}-\u{F8FE}\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/gu;
/** Words as a reader takes them: an icon font's characters left out, and none where nothing else is. */
const words = (s: string | undefined) => {
  const rest = s?.replace(PRIVATE_USE, '');
  return rest?.trim() ? rest : undefined;
};

/**
 * The agent's tree as screen elements: the keyboard, accessibility overlays and the system UI's own
 * windows (status bar, navigation bar, notification shade) are left out; system dialogs (permission
 * prompts, "app isn't responding") stay, as they are what the user sees and answers, and so does a system
 * UI window with the focus: a biometric prompt is one, and with it gone an app's prompt reads as nothing.
 */
export function elementsOf(tree: Tree, traversal: Traversal[] = []): UiElement[] {
  const systemUi = (w: Tree['windows'][number]) => w.type === SYSTEM && w.pkg === SYSTEM_UI;
  const keep = tree.windows.map(
    (w) =>
      w.type !== INPUT_METHOD && w.type !== ACCESSIBILITY_OVERLAY && !(systemUi(w) && !w.focused),
  );
  const index = new Map<number, number>();
  const out: UiElement[] = [];
  tree.nodes.forEach((n, i) => {
    if (!keep[n.w]) return;
    const has = (f: keyof typeof NODE_FLAGS) => (n.f & NODE_FLAGS[f]) !== 0;
    const [l, t, r, b] = n.b;
    const win = tree.windows[n.w];
    const parent = n.p >= 0 ? index.get(n.p) : undefined;
    const redacted = redactedRun(n.d) || redactedRun(n.t);
    const el: UiElement = {
      type: n.c,
      ...(!redacted && words(n.d) && { label: words(n.d) }),
      ...(!redacted && words(n.t) && { text: words(n.t) }),
      ...(redacted && { redacted: true }),
      ...(n.id && { identifier: n.id }),
      ...(n.h && { placeholder: n.h }),
      rect: { x: l, y: t, width: r - l, height: b - t },
      ref: `n${i}`,
      clickable: has('clickable') || has('longClickable'),
      focusable: has('focusable'),
      enabled: has('enabled'),
      visible: has('visible'),
      checked: has('checked'),
      focused: has('focused'),
      selected: has('selected'),
      editable: has('editable'),
      password: has('password'),
      scrollable: has('scrollable'),
      ...(has('notImportant') && { notImportant: true }),
      ...(has('screenReaderFocusable') && { screenReaderFocusable: true }),
      ...(has('heading') && { heading: true }),
      ...(has('compose') && { compose: true }),
      ...(parent !== undefined && { parent }),
      ...(n.z !== undefined && { z: n.z }),
      ...(parent === undefined && win && { layer: win.layer }),
      ...(win?.pkg && { pkg: win.pkg }),
      ...(win && systemUi(win) && { prompt: true }),
    };
    index.set(i, out.length);
    out.push(el);
  });
  for (const t of traversal) {
    const el = out[index.get(t.n) ?? -1];
    const before = t.before === undefined ? undefined : index.get(t.before);
    const after = t.after === undefined ? undefined : index.get(t.after);
    if (el && before !== undefined) el.traversalBefore = before;
    if (el && after !== undefined) el.traversalAfter = after;
  }
  return out;
}

/** Who holds whom, in a list where each names its parent by its place in the list. */
export function familyOf(elements: readonly { parent?: number | undefined }[]) {
  const children = new Map<number, number[]>();
  elements.forEach((e, i) => {
    if (e.parent !== undefined) children.set(e.parent, [...(children.get(e.parent) ?? []), i]);
  });
  const ancestors = (i: number) => {
    const out: number[] = [];
    const at = (n: number) => must(elements[n], `element ${n}`);
    for (let p = at(i).parent; p !== undefined; p = at(p).parent) out.push(p);
    return out;
  };
  const descendants = (i: number): number[] =>
    (children.get(i) ?? []).flatMap((c) => [c, ...descendants(c)]);
  return { ancestors, descendants };
}
