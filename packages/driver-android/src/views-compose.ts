import {
  bare,
  familyOf,
  frameworkOfElements,
  must,
  type NativeView,
  type Rect,
  type UiElement,
  type ViewTree,
} from '@appdyno/core';

/** A container that scrolls by moving what it draws, not its children's places: theirs stay where its layout put them. */
const SCROLLS = /(ScrollView|ViewPager)$/;

/**
 * A class its build's shrinker named, so that no name tells what draws there: one of a few characters out of any
 * package, as R8 names Compose's views `p3` and `pi` in a minified build of the fixture and the emulator's browser its
 * own `dH0`, or a short lowercase one left in its package.
 */
export const SHRUNK = /^[\w$]{1,4}$|\.[a-z][a-z0-9]{0,2}$/;

const outside = (child: Rect, box: Rect) =>
  child.x < box.x ||
  child.y < box.y ||
  child.x + child.width > box.x + box.width ||
  child.y + child.height > box.y + box.height;

/** Which views scroll and hold more than their box: what is under one stands where its layout put it, not on the screen. */
export const scrollsOf = (views: NativeView[], shown: boolean[]) =>
  views.map(
    (v, i) =>
      !!shown[i] &&
      SCROLLS.test(v.class) &&
      views.some((k, j) => k.parent === i && shown[j] && outside(k.rect, v.rect)),
  );

/** What a read of Compose from the accessibility tree cannot give, said once. */
export const FROM_ACCESSIBILITY =
  'Compose: from accessibility: layout-only composables (Row, Column, Box with no semantics) and merged children are not listed; no composable names in a release build';
const UNHELD = 'Compose content whose holding view this read did not find';
const IN_HOLDER =
  'a view in a Compose interop holder: the composable that holds it is not known in a release build';

/** A view Compose holds its content in, by the name it kept: ComposeView, AndroidComposeView, another …ComposeView. */
const HOLDS = 'ComposeView';
/** Compose's holder of an app's view, by its package where its name was kept: AndroidViewHolder, ViewFactoryHolder. */
const INTEROP = 'androidx.compose.ui.viewinterop.';

/** The classes Compose gives its roles, by their bare names, as a read of the screen names the roles. */
const ROLES: Readonly<Record<string, string>> = {
  button: 'button',
  checkbox: 'checkbox',
  radiobutton: 'radio',
  switch: 'switch',
  imageview: 'image',
  edittext: 'textField',
  seekbar: 'slider',
};

/** A Compose node's role as a read of the screen names it: by its class, else what it takes, else whether it has words. */
function roleOf(e: UiElement) {
  const known = ROLES[bare(e.type)];
  if (known === 'image' && e.clickable) return 'button';
  if (known) return known;
  if (e.editable) return 'textField';
  if (e.clickable) return 'tappable';
  return e.label || e.text ? 'text' : 'node';
}

/** Two places within a pixel on each edge: one view, as a dump and an accessibility tree each give it. */
const near = (a: Rect, b: Rect) =>
  Math.abs(a.x - b.x) <= 1 &&
  Math.abs(a.y - b.y) <= 1 &&
  Math.abs(a.x + a.width - b.x - b.width) <= 1 &&
  Math.abs(a.y + a.height - b.y - b.height) <= 1;

/** Each view's children, by its index. */
function childLists(views: NativeView[]) {
  const lists = new Map<number, number[]>();
  for (const [i, { parent }] of views.entries())
    if (parent !== undefined) lists.set(parent, [...(lists.get(parent) ?? []), i]);
  return (i: number) => lists.get(i) ?? [];
}

/**
 * The view of `views` an accessibility node is: by its resource id, else by its place where no view above it scrolls,
 * as places under a scroll are its layout's. Of several at that place, the outermost a Compose name or a shrinker's
 * tells, as AndroidViewsHandler, a shrunk one too, is laid out at the place of the view it is in. None where neither
 * gives one view: nothing is matched by nearness.
 */
function viewOf(
  views: NativeView[],
  node: UiElement,
  scrolled: (i: number) => boolean,
  depth: (i: number) => number,
) {
  const byId = node.identifier
    ? views.flatMap((v, i) => (v.id === node.identifier ? [i] : []))
    : [];
  if (byId.length === 1) return byId[0];
  const place = node.rect;
  const there = place
    ? views.flatMap((v, i) => (near(v.rect, place) && !scrolled(i) ? [i] : []))
    : [];
  if (there.length <= 1) return there[0];
  const named = there.filter((i) => {
    const cls = must(views[i], 'a view').class;
    return cls.endsWith(HOLDS) || SHRUNK.test(cls);
  });
  const top = Math.min(...named.map(depth));
  const outermost = named.filter((i) => depth(i) === top);
  return outermost.length === 1 ? outermost[0] : undefined;
}

/**
 * The tree with Compose's own nodes, which the agent flags in the accessibility tree, grafted in: each under the view
 * that holds it (`viewOf` the parent of the outermost flagged node), else under its flagged parent, else, where that
 * view is not found, listed as a root of its own after the windows. Every view of the dump gets an origin, and the
 * chrome above `android:id/content` is the system's. The views Compose made to draw with are `made`, the holders of an
 * app's views in it `host`, and those views stay under their holders, as no composable holding them is known. Undefined
 * where no node of `pkg`'s windows is flagged.
 */
export function composeOf(
  tree: ViewTree,
  elements: UiElement[],
  pkg?: string,
): ViewTree | undefined {
  const flagged = (i: number | undefined) => i !== undefined && !!elements[i]?.compose;
  const ours = (e: UiElement) => !!e.compose && (!pkg || e.pkg === pkg);
  if (!elements.some((e) => ours(e) && !flagged(e.parent))) return undefined;
  const dumped = tree.views;
  const { ancestors } = familyOf(dumped);
  const content = dumped.findIndex((v) => v.id === 'android:id/content');
  const views: NativeView[] = dumped.map((v, i) => ({
    ...v,
    origin: v.origin ?? 'Android views',
    part: v.part ?? (content < 0 || ancestors(i).includes(content) ? 'view' : 'system'),
  }));
  const at = (i: number) => must(dumped[i], 'a view');
  const kids = childLists(dumped);
  const shown: boolean[] = [];
  for (const [i, v] of dumped.entries())
    shown[i] = !v.hidden && (v.parent === undefined || !!shown[v.parent]);
  const scrolls = scrollsOf(dumped, shown);
  const mark = (i: number, part: 'host' | 'made') => {
    views[i] = { ...must(views[i], 'a view'), origin: 'Compose', part };
  };
  let held = false as boolean;
  // the view Compose draws in is a ComposeView's one child, at its place: those it holds are what Compose made to draw
  // with, and in one of them (AndroidViewsHandler) the holders of the app's views
  // shortcut: an app's view a shrinker renamed, at a ComposeView's place over it, is taken for it; T3's names settle it
  const hold = (host: number) => {
    const [only, ...more] = kids(host);
    const named = at(host).class.endsWith('.AndroidComposeView');
    const inside =
      !named && only !== undefined && more.length === 0 && near(at(only).rect, at(host).rect);
    const drawn = inside ? only : host;
    mark(host, 'host');
    mark(drawn, 'host');
    for (const c of kids(drawn)) {
      if (at(c).class.startsWith(INTEROP)) {
        mark(c, 'host');
        held ||= kids(c).length > 0;
        continue;
      }
      mark(c, 'made');
      for (const g of kids(c)) {
        const holder = at(g).class.startsWith(INTEROP) || kids(g).length > 0;
        mark(g, holder ? 'host' : 'made');
        held ||= holder && kids(g).length > 0;
      }
    }
    return drawn;
  };
  // only in the activity's window, whose root is the dump's: a dialog's, even one as big, is a window of its own
  // shortcut: a tree of more windows than one (T3's) matches in its first window only
  const root = dumped[0]?.rect;
  const window = elements.findIndex(
    (e) => e.parent === undefined && !!e.rect && !!root && near(e.rect, root),
  );
  const { ancestors: above } = familyOf(elements);
  const found = new Map<number, number | undefined>();
  const hostOf = (p: number) => {
    if (!found.has(p)) {
      const view =
        (above(p).at(-1) ?? p) === window
          ? viewOf(
              dumped,
              must(elements[p], 'an element'),
              (i) => ancestors(i).some((a) => scrolls[a]),
              (i) => ancestors(i).length,
            )
          : undefined;
      found.set(p, view === undefined ? undefined : hold(view));
    }
    return found.get(p);
  };
  const placed = new Map<number, number>();
  let apart = false;
  for (const [i, e] of elements.entries()) {
    if (!ours(e)) continue;
    const up = e.parent;
    const parent = up === undefined ? undefined : flagged(up) ? placed.get(up) : hostOf(up);
    apart ||= parent === undefined;
    const node: NativeView = {
      class: roleOf(e),
      rect: e.rect ?? { x: 0, y: 0, width: 0, height: 0 },
      ...(e.identifier && { id: e.identifier }),
      ...(e.label && { label: e.label }),
      ...(e.text && !e.password && { text: e.text }),
      ...(e.visible === false && { hidden: true }),
      ...(parent !== undefined && { parent }),
      origin: 'Compose',
      part: 'view',
      from: 'semantics',
    };
    placed.set(i, views.push(node) - 1);
  }
  const framework = frameworkOfElements(elements);
  return {
    ...tree,
    views: painted(views, dumped.length),
    ...(framework && { framework }),
    notes: [
      ...(tree.notes ?? []),
      FROM_ACCESSIBILITY,
      ...(apart ? [UNHELD] : []),
      ...(held ? [IN_HOLDER] : []),
    ],
  };
}

/**
 * Each view's `order`, by a walk of the tree: the nodes grafted under a view are painted right after it, in the
 * accessibility tree's order, and before the views of the dump it holds.
 */
function painted(views: NativeView[], dumped: number) {
  const kids = childLists(views);
  const order = new Map<number, number>();
  const paint = (i: number) => {
    order.set(i, order.size);
    for (const k of [...kids(i)].sort((a, b) => Number(b >= dumped) - Number(a >= dumped)))
      paint(k);
  };
  for (const [i, v] of views.entries()) if (v.parent === undefined) paint(i);
  return views.map((v, i) => ({ ...v, order: order.get(i) ?? order.size + i }));
}
