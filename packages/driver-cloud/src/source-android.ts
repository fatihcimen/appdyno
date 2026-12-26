import type { Tree, WireNode, WireWindow } from '@appdyno/protocol';
import { elementsOf, flagsOf, treeOf, type SourceElement } from './source.js';

/**
 * A window as `mobile: listWindows` answers it.
 * https://github.com/appium/appium-uiautomator2-driver/blob/master/docs/reference/execute-methods.md#mobile-listwindows
 */
export type ListedWindow = {
  windowId: number | null;
  rect: { left: number; top: number; right: number; bottom: number };
  packageName: string | null;
  type: number;
  layer: number;
  isActive: boolean;
  isFocused: boolean;
};

const APP = 1;
const INPUT_METHOD = 2;
const SYSTEM = 3;
const SYSTEM_UI = 'com.android.systemui';

const boundsOf = (e: SourceElement): WireNode['b'] => {
  const [l = 0, t = 0, r = 0, b = 0] = (e.of('bounds')?.match(/-?\d+/g) ?? []).map(Number);
  return [l, t, r, b];
};

/** What a window is by its package alone, for an Appium that lists no windows. */
const typeBy = (pkg: string | undefined) =>
  pkg === SYSTEM_UI ? SYSTEM : /\binputmethod\b|keyboard/i.test(pkg ?? '') ? INPUT_METHOD : APP;

/**
 * UiAutomator2's page source as this tool's own agent would send the screen: a window for each root under `hierarchy`,
 * known by its id in `listed`, else by its package. A toast, which has no place, is left out.
 * https://github.com/appium/appium-uiautomator2-driver/blob/master/docs/reference/element-attributes.md
 */
export function androidTree(xml: string, listed: ListedWindow[], elapsedMs: number): Tree {
  const windows: WireWindow[] = [];
  const nodes: WireNode[] = [];
  /** Each element's node, by its place in the source. */
  const at = new Map<number, number>();
  const left = [...listed];
  const windowOf = (e: SourceElement): WireWindow => {
    const pkg = e.of('package');
    const id = e.of('window-id');
    const byId = left.findIndex((w) => id !== undefined && String(w.windowId) === id);
    const i = byId >= 0 ? byId : left.findIndex((w) => w.packageName === pkg);
    const [w] = i >= 0 ? left.splice(i, 1) : [];
    const type = w?.type ?? typeBy(pkg);
    const only = !windows.some((x) => x.type === APP);
    return {
      type,
      ...(pkg && { pkg }),
      layer: w?.layer ?? windows.length,
      b: w ? [w.rect.left, w.rect.top, w.rect.right, w.rect.bottom] : boundsOf(e),
      active: w?.isActive ?? (type === APP && only),
      focused: w?.isFocused ?? (type === APP && only),
    };
  };
  for (const [i, e] of elementsOf(xml).entries()) {
    if (e.tag === 'hierarchy' || e.of('bounds') === undefined) continue;
    const parent = at.get(e.parent) ?? -1;
    const w = nodes[parent]?.w ?? windows.push(windowOf(e)) - 1;
    at.set(i, nodes.push(nodeOf(e, parent, w)) - 1);
  }
  return treeOf(
    windows,
    nodes,
    elapsedMs,
    (w) => w.type !== INPUT_METHOD && !(w.type === SYSTEM && w.pkg === SYSTEM_UI),
  );
}

function nodeOf(e: SourceElement, p: number, w: number): WireNode {
  const c = e.of('class') ?? e.tag;
  const text = e.of('text');
  // an empty field's text is its hint, as the platform gives it
  const hinted = e.is('showing-hint');
  const h = e.of('hint') ?? (hinted ? text : undefined);
  const id = e.of('resource-id');
  const d = e.of('content-desc');
  const z = Number(e.of('drawing-order') ?? 0);
  return {
    p,
    w,
    c,
    b: boundsOf(e),
    f: flagsOf({
      visible: e.is('displayed'),
      clickable: e.is('clickable'),
      focusable: e.is('focusable'),
      focused: e.is('focused'),
      enabled: e.is('enabled'),
      checked: e.is('checked'),
      selected: e.is('selected'),
      // the source has no word for it: a field has an input type, or is one by its class
      editable: e.of('input-type') !== undefined || /EditText$|AutoComplete/.test(c),
      scrollable: e.is('scrollable'),
      password: e.is('password'),
      checkable: e.is('checkable'),
      longClickable: e.is('long-clickable'),
      notImportant: e.of('a11y-important') === 'false',
      screenReaderFocusable: e.is('screen-reader-focusable'),
      heading: e.is('heading'),
    }),
    ...(id && { id }),
    ...(text && !hinted && { t: text }),
    ...(d && { d }),
    ...(h && { h }),
    ...(z > 0 && { z }),
  };
}
