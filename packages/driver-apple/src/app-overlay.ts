import {
  bare,
  familyOf,
  must,
  type Overlay,
  type PlatformScreen,
  type Rect,
  type UiElement,
} from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import { KEY_LAYOUT } from './keyboard-turn.js';

/** The home screen app, whose alerts are the system's (permission prompts), never the app's own. */
export const HOME_SCREEN_APP = 'com.apple.springboard';

/** What a sheet's dimmed surround is named, in any language: a tap on it closes the sheet. */
export const DISMISS_REGION = 'PopoverDismissRegion';
const SHEET_CLOSES = 'close it (swipe it down, or a tap outside) or act in it';
/** A number pad an iPad shows in a popover, which the app's screen under it is not read past. */
const PAD_CLOSES =
  'the app under it is not read: closing the keyboard closes it, as a tap beside it does';
const TALL_CLOSES = 'close it (swipe it down) or act in it';
const MENU_CLOSES = 'choose one of its rows, or tap outside it';

/** An alert or an action sheet, by its type. */
const ASKS = /^(alert|sheet)$/;

const near = (a: number, b: number) => Math.abs(a - b) <= 1;
const end = (r: Rect) => r.y + r.height;
const same = (a: Rect, b: Rect) =>
  near(a.x, b.x) && near(a.y, b.y) && near(a.width, b.width) && near(a.height, b.height);

/**
 * A list as wide as the box that holds it and begun with it, but longer: a menu gives its list the height of all its
 * rows and draws it down to its panel's end. One that ends where the screen does is drawn on under the safe area.
 */
export function cutLists(elements: UiElement[], screen: Rect | undefined) {
  const cut = new Map<number, Rect>();
  elements.forEach((e, i) => {
    const [r, box] = [e.rect, elements[e.parent ?? -1]?.rect];
    if (!e.scrollable || !r || !box || box.height <= 0) return;
    const begins = near(r.x, box.x) && near(r.y, box.y) && near(r.width, box.width);
    if (begins && end(r) > end(box) + 1 && !(screen && near(end(r), end(screen)))) cut.set(i, box);
  });
  return cut;
}

/**
 * A menu's list, by its index: cut to its panel, given as tall as the screen though not as wide, and with a row that
 * is one button, as no list of an app's own was seen to be all of. -1 where no menu is open.
 */
function menuList(tree: Tree, elements: UiElement[], screen: Rect | undefined) {
  const at = elements.findIndex((e) => e.cut);
  const r = elements[at]?.rect;
  if (!r || !screen || r.width >= screen.width) return -1;
  const tall = tree.nodes.some(
    ({ b }) => near(b[0], r.x) && near(b[1], r.y) && near(b[3] - b[1], screen.height),
  );
  const button = elements.some((e) => {
    const cell = elements[e.parent ?? -1];
    const whole = bare(e.type) === 'button' && cell?.parent === at && bare(cell.type) === 'cell';
    return whole && !!e.rect && !!cell.rect && same(e.rect, cell.rect);
  });
  return tall && button ? at : -1;
}

/**
 * What stands around a sheet: the region a tap closes it by. Around one as tall as it gets iOS 27.2 gives it no name;
 * its size tells it, three screens each way about the one shown.
 */
function aroundSheet(elements: UiElement[], screen: Rect | undefined) {
  const named = elements.find((x) => x.identifier === DISMISS_REGION);
  if (named || !screen) return named;
  const { width, height } = screen;
  const about = { x: -width, y: -height, width: 3 * width, height: 3 * height };
  return elements.find((x) => x.rect && same(x.rect, about));
}

/**
 * The app's own alert or action sheet, the home screen app's being a system alert; else a menu; else a sheet, beside
 * what stands around it, as UIKit's and SwiftUI's have. Under any, a read lists nothing of the app.
 */
export function overlayOf(
  tree: Tree,
  elements: UiElement[],
  screen: Rect | undefined,
): Overlay | undefined {
  const e = elements.find((x) => ASKS.test(bare(x.type)) && x.visible && x.pkg !== HOME_SCREEN_APP);
  if (e?.rect)
    return { kind: bare(e.type), rect: e.rect, close: 'answer it with one of its buttons' };
  const menu = elements[menuList(tree, elements, screen)]?.rect;
  if (menu) return { kind: 'menu', rect: menu, close: MENU_CLOSES };
  const region = aroundSheet(elements, screen);
  const rect = elements.find((x) => x.parent === region?.parent && x !== region)?.rect;
  // one on its way out is told below the screen, and what stood around it for half a second more
  if (!region || !rect || (screen && rect.y >= end(screen))) return undefined;
  const named = region.identifier === DISMISS_REGION;
  // the page a sheet leaves stands beside such a view for that time too, from the screen's top
  if (!named && (rect.y <= 0 || rect.width < (screen?.width ?? 0))) return undefined;
  if (elements.some((x) => x.identifier === KEY_LAYOUT))
    return { kind: 'number pad', rect, close: PAD_CLOSES };
  return named
    ? { kind: 'sheet', rect, close: SHEET_CLOSES }
    : { kind: 'sheet', rect, close: TALL_CLOSES, whole: true };
}

/**
 * The scroll views of an alert, an action sheet or a menu that hold nothing past their boxes, by index. iOS gives a
 * short one the types a long one has, a title and its buttons in a scroll view each: a finger drawn over them moves
 * nothing, and presses the button it ends on. A sheet's own list stays one, as more of it may come as it scrolls.
 */
export function nothingPast(
  tree: Tree,
  elements: UiElement[],
  screen: Rect | undefined,
): ReturnType<NonNullable<PlatformScreen['nothingPast']>> {
  const { ancestors, descendants } = familyOf(elements);
  const at = (i: number) => must(elements[i], 'an element');
  const menu = menuList(tree, elements, screen);
  const past = (r: Rect, box: Rect) =>
    r.y < box.y - 1 ||
    end(r) > end(box) + 1 ||
    r.x < box.x - 1 ||
    r.x + r.width > box.x + box.width + 1;
  return elements.flatMap((e, i) => {
    const box = e.rect;
    if (!e.scrollable || !box) return [];
    if (i !== menu && !ancestors(i).some((a) => ASKS.test(bare(at(a).type)))) return [];
    // a scroll bar's own views, which have no type, lie outside
    const more = descendants(i).some((d) => {
      const { rect, type } = at(d);
      return bare(type) !== 'other' && !!rect && rect.height > 0 && past(rect, box);
    });
    return more ? [] : [i];
  });
}
