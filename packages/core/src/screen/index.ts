import type { Traversal, Tree } from '@appdyno/protocol';
import { must } from '../must.js';
import { namedByIdAlone } from './by-id.js';
import {
  coverBlank,
  coveredIn,
  coversOf,
  laterOver,
  looksOf,
  type Covered,
  type LookBoxes,
} from './cover.js';
import { drawnBy, type CoverLook } from './cover-look.js';
import { elementsOf, type Rect, type UiElement } from './elements.js';
import { screenElements, windowRect, type ScreenElement } from './model.js';
import type { ScreenOptions } from './port.js';
import { proseOf, type Prose } from './prose.js';
import { stableRefs } from './refs.js';

export * from './cover.js';
export { drawnIn, holds } from './drawn.js';
export * from './cover-look.js';
export * from './cover-picture.js';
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
  /** What the list leaves out that has an id and no words, as a layout: found where a selector's id is on no other. */
  byId?: () => ScreenElement[];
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
  /**
   * What of the list that has a name only a view as wide as the screen drawn over it covers: whether it hides them only
   * the picture tells (`CoverLooks`). `key`: the element, its place and the view, as a verdict on it is kept.
   */
  unsure?: CoverLook[];
  /** What the list leaves out as a picture showed nothing of it: looked at again once the screen changed. */
  shut?: CoverLook[];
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

/** What of the screen a keyboard at its foot leaves to be seen: what lies under it is under no view of the app. */
function aboveKeyboard(tree: Tree, opts: ScreenOptions, win: Rect | undefined): Rect | undefined {
  const [k] = keyboardOf(tree, opts, win);
  if (!win || !k || k.rect.width < win.width || k.rect.y <= win.y) return win;
  return { ...win, height: Math.min(win.height, k.rect.y - win.y) };
}

/** `tree` with each window its platform tells as a system overlay said so: none, and it is `tree` itself. */
function overlaysTold(tree: Tree, port: ScreenOptions['port']): Tree {
  const over = (i: number) => port.systemOverlay?.(tree, i) === true;
  if (!tree.windows.some((w, i) => !w.overlay && over(i))) return tree;
  return {
    ...tree,
    windows: tree.windows.map((w, i) => (w.overlay || !over(i) ? w : { ...w, overlay: true })),
  };
}

/**
 * `traversal`: what an audit's read tells of the order a screen reader takes, kept on the elements. `blank`: whether a
 * picture showed nothing of an element that only a view as wide as the screen may hide, by its `unsure` key: one it did
 * is left out as covered.
 */
export function buildScreen(
  given: Tree,
  opts: ScreenOptions,
  traversal?: Traversal[],
  blank?: (key: string) => boolean,
): Screen {
  const tree = overlaysTold(given, opts.port);
  const whole = elementsOf(tree, traversal);
  const cuts = opts.port.cutLists?.(whole);
  const boxed = cuts?.size
    ? whole.map((e, i) =>
        cuts.has(i) ? { ...e, rect: must(cuts.get(i), 'its box'), cut: true } : e,
      )
    : whole;
  const still = new Set(opts.port.nothingPast?.(tree, boxed));
  const read = still.size
    ? boxed.map((e, i) => (still.has(i) ? { ...e, scrollable: false } : e))
    : boxed;
  // a page under the app's own sheet or dialog takes no touch: not shown, as once the sheet has come in; by the refs
  // `elementsOf` gives, its nodes' places
  const held = new Set(opts.port.heldBelow?.(tree, read));
  const below = (e: UiElement) => held.has(tree.nodes[Number(e.ref?.slice(1))]?.w ?? -1);
  const { elements, all } = stableRefs(
    held.size ? read.map((e) => (below(e) ? { ...e, visible: false } : e)) : read,
    opts,
  );
  const win = windowRect(elements, opts.port);
  const { sure: covers, unsure: drawn } = coversOf(elements, aboveKeyboard(tree, opts, win));
  const at = (i: number) => must(elements[i], 'an element');
  const placeOf = (i: number) => {
    const { rect } = at(i);
    return rect ? [rect.x, rect.y, rect.width, rect.height].join() : '';
  };
  // the view over it by its place too: a panel pictured as it slid in is looked at again once it stands
  const keyOf = (i: number, by: number) =>
    `${at(i).ref ?? ''}@${placeOf(i)}<${at(by).ref ?? String(by)}@${placeOf(by)}`;
  // where the tree tells no drawing order, a panel is known by its words given after what they meet in the list
  const { port } = opts;
  const first = port.inOrder && screenElements(elements, opts, false, covers);
  const indexOf = first && new Map(elements.map((e, i) => [e.ref, i] as const));
  const listed = first ? first.flatMap((e) => (e.label ? (indexOf?.get(e.ref) ?? []) : [])) : [];
  const maybe = first
    ? laterOver(elements, listed, win, (i) => port.inOrder?.(elements, i) === true)
    : drawn;
  // a row's own words, and a panel's words over it, which a look at the row leaves out
  const looks: ReadonlyMap<number, LookBoxes> = first
    ? looksOf(elements, maybe, listed)
    : drawnBy(elements, maybe);
  const told = covers.size;
  if (blank) coverBlank(elements, covers, maybe, (i, by) => blank(keyOf(i, by)));
  const list = [
    ...(first && covers.size === told ? first : screenElements(elements, opts, false, covers)),
    ...keyboardOf(tree, opts, win),
  ];
  const covered = covers.size ? coveredIn(elements, all(), covers) : [];
  // a row named by its words inside is asked as a whole, as the words are
  const named = new Set(list.flatMap((e) => (e.label ? [e.ref] : [])));
  const looksAt = (which: (i: number, by: number, ref: string) => boolean): CoverLook[] =>
    [...maybe].flatMap(([i, by]) => {
      const { ref, rect } = at(i);
      return ref && rect && which(i, by, ref)
        ? [{ ref, rect, key: keyOf(i, by), by: at(by).ref ?? String(by), ...looks.get(i) }]
        : [];
    });
  const unsure = looksAt((i, _, ref) => !covers.has(i) && named.has(ref));
  const shut = blank ? looksAt((i, by) => blank(keyOf(i, by))) : [];
  let wordless: ScreenElement[] | undefined;
  const byId = () =>
    (wordless ??= namedByIdAlone(elements, opts, new Set(list.map((e) => e.ref)), covers));
  // the topmost active application window (a dialog activity over the app), else the topmost
  const app = tree.windows.filter((w) => w.type === 1).sort((a, b) => b.layer - a.layer);
  const active = app.find((w) => w.active) ?? app[0];
  return {
    tree,
    elements,
    list,
    byId,
    prose: proseOf(elements, list, opts.port),
    hash: tree.hash,
    ...(covered.length > 0 && { covered }),
    ...(unsure.length > 0 && { unsure }),
    ...(shut.length > 0 && { shut }),
    ...(active?.pkg && { foreground: active.pkg }),
    ...(win && { window: { w: win.x + win.width, h: win.height } }),
  };
}
