import type { Traversal, Tree } from '@appdyno/protocol';
import { coveredIn, coversOf, type Covered } from './cover.js';
import { elementsOf, type Rect, type UiElement } from './elements.js';
import { screenElements, windowRect, type ScreenElement } from './model.js';
import type { ScreenOptions } from './port.js';
import { proseOf, type Prose } from './prose.js';
import { stableRefs } from './refs.js';

export * from './cover.js';
export * from './elements.js';
export * from './model.js';
export * from './port.js';
export * from './refs.js';
export * from './alert.js';
export * from './diff.js';
export * from './fold.js';
export * from './folded.js';
export * from './select.js';
export * from './family.js';
export * from './front.js';
export * from './target.js';
export * from './touch.js';
export * from './prose.js';

/** One read of the screen: the agent's tree, its elements with stable refs, and the list a tester sees. */
export type Screen = {
  tree: Tree;
  elements: UiElement[];
  list: ScreenElement[];
  /** The agent's layout digest (equal digests: the same settled layout). */
  hash: string;
  /** Package of the active application window. */
  foreground?: string;
  /** The screen in tap units, when the tree shows it. */
  window?: { w: number; h: number };
  /** What of the list a web page's paragraphs say, for the answer's text: the list itself stays whole. */
  prose?: Prose;
  /** What the list leaves out as under a view drawn over it, each with the view: a target among them is refused so. */
  covered?: Covered[];
};

/** The on-screen keyboard as the list holds it: one element, as an agent types with type_text and taps no key. */
export const KEYBOARD_REF = '@keyboard';

function keyboardOf(tree: Tree, { port }: ScreenOptions, win?: Rect): ScreenElement[] {
  if (!port.keyboardOpen(tree)) return [];
  const rect = port.keyboardArea(tree) ?? { x: 0, y: 0, width: 0, height: 0 };
  // one that has slid below the screen as it closes is gone
  if (win && rect.height > 0 && rect.y >= win.y + win.height) return [];
  const x = Math.round(rect.x + rect.width / 2);
  const y = Math.round(rect.y + rect.height / 2);
  const role = 'keyboard';
  return [
    { ref: KEYBOARD_REF, role, label: '', name: role, nameKind: 'label', rect, x, y, flags: [] },
  ];
}

/** `traversal`: what an audit's read tells of the order a screen reader takes, kept on the elements. */
export function buildScreen(tree: Tree, opts: ScreenOptions, traversal?: Traversal[]): Screen {
  const { elements, all } = stableRefs(elementsOf(tree, traversal), opts);
  const win = windowRect(elements, opts.port);
  const covers = coversOf(elements, win);
  const list = [...screenElements(elements, opts, false, covers), ...keyboardOf(tree, opts, win)];
  const covered = covers.size ? coveredIn(elements, all(), covers) : [];
  // the topmost active application window (a dialog activity over the app), else the topmost
  const app = tree.windows.filter((w) => w.type === 1).sort((a, b) => b.layer - a.layer);
  const active = app.find((w) => w.active) ?? app[0];
  return {
    tree,
    elements,
    list,
    prose: proseOf(elements, list, opts.port),
    hash: tree.hash,
    ...(covered.length > 0 && { covered }),
    ...(active?.pkg && { foreground: active.pkg }),
    ...(win && { window: { w: win.x + win.width, h: win.height } }),
  };
}
