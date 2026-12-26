import {
  alertButtonOf,
  alertOf,
  bare,
  familyOf,
  fold,
  personNeeded,
  type AlertWords,
  type PlatformScreen,
  type Rect,
  type UiElement,
  type ActOptions,
  must,
  noteInAnswer,
  windowRect,
} from '@appdyno/core';
import { NODE_FLAGS, type ActResult, type Point, type Tree } from '@appdyno/protocol';
import { KEY_LAYOUT, keyboardStanding, popoverCloser } from './keyboard-turn.js';
import type { Prompt } from './simtree.js';

/** The home screen app, whose alerts are the system's (permission prompts), never the app's own. */
export const HOME_SCREEN_APP = 'com.apple.springboard';

/** Apple's own apps: an id in a view of another app is that app's own. */
const SYSTEM_APPS = 'com.apple.';

/** Spotlight, an app of its own over the home screen, in the simulators of iOS 17.5 to 27.2. */
export const SPOTLIGHT_APP = 'com.apple.Spotlight';

/**
 * The button that opens of "Open in “name”?", which iOS asks before a link first opens an app: one line that names the
 * app, and of two buttons the second in every language. A permission's prompt names the app too, with a line on why.
 */
export function openButton(p: Prompt | undefined, name: string) {
  if (p?.words.length !== 1 || !p.words[0]?.includes(name)) return undefined;
  const b = p.buttons.length === 2 ? p.buttons[1] : p.buttons.find((x) => /^open$/i.test(x.label));
  return b && { x: b.x, y: b.y };
}

/** `openButton` of the home screen app's first alert in a read, by its own words and buttons: never the app's own. */
export function promptButton(t: Tree, name: string): Point | undefined {
  const alert = t.nodes.findIndex(
    (n) => n.c === 'Alert' && t.windows[n.w]?.pkg === HOME_SCREEN_APP,
  );
  const under = (i: number): boolean => {
    const p = t.nodes[i]?.p ?? -1;
    return p === alert || (p >= 0 && under(p));
  };
  const inside = alert < 0 ? [] : t.nodes.filter((_, i) => under(i));
  const label = (n: Tree['nodes'][number]) => n.d ?? n.t ?? '';
  const words = inside.filter((n) => n.c === 'StaticText' && label(n)).map(label);
  const buttons = inside
    .filter((n) => n.c === 'Button')
    .map((n) => ({ label: label(n), x: (n.b[0] + n.b[2]) / 2, y: (n.b[1] + n.b[3]) / 2 }));
  return openButton({ words, buttons }, name);
}

/**
 * The back button of the navigation bar in front, the last in the read, as a sheet's comes after the screen under it: by
 * the name UIKit gives it, `BackButton`, never by its words, which are the screen before's title in the app's language,
 * nor by its place, where a Cancel may stand. With its words and the bar's title.
 */
export function backButton(t: Tree): { at: Point; label: string; bar?: string } | undefined {
  // the bar of a screen gone back stays in the read a moment, hidden, past the screen's right edge
  const shown = (n: Tree['nodes'][number]) =>
    (n.f & NODE_FLAGS.visible) !== 0 &&
    n.b[2] > n.b[0] &&
    n.b[0] < (t.windows[n.w]?.b[2] ?? Infinity);
  const bar = t.nodes.findLastIndex((n) => n.c === 'NavigationBar' && shown(n));
  const under = (i: number): boolean => {
    const p = t.nodes[i]?.p ?? -1;
    return p === bar || (p >= 0 && under(p));
  };
  const b =
    bar < 0
      ? undefined
      : t.nodes.find((n, i) => n.c === 'Button' && n.id === 'BackButton' && shown(n) && under(i));
  if (!b) return undefined;
  // its title as it shows it; a SwiftUI bar with none is named by its host's class, `_TtGC7SwiftUI…`, which says nothing
  const text = t.nodes.find((n, i) => n.c === 'StaticText' && under(i));
  const own = t.nodes[bar]?.id;
  const title = text?.d ?? text?.t ?? (own?.startsWith('_Tt') ? undefined : own);
  return {
    at: { x: (b.b[0] + b.b[2]) / 2, y: (b.b[1] + b.b[3]) / 2 },
    label: b.d ?? b.t ?? '',
    ...(title && { bar: title }),
  };
}

/**
 * iOS has no back key: the navigation bar's own back button is one, touched where the screen has it, and named in the
 * answer by its bar. A press after it reads the screen its touch brought, as a count's next press does. Undefined with
 * none, for the key to be refused as it is.
 */
export async function tappedBack(
  d: { tree(): Promise<Tree>; tap(at: Point, opts?: ActOptions): Promise<ActResult> },
  opts: ActOptions | undefined,
) {
  const back = backButton(await d.tree());
  if (!back) return undefined;
  const r = await d.tap(back.at, opts?.settle === false ? { ...opts, settle: {} } : opts);
  noteInAnswer(
    `back: the back button "${back.label}" of the navigation bar${back.bar ? ` "${back.bar}"` : ''}`,
  );
  return r;
}

/** The words of a read that are no control's. */
export const staticTexts = ({ nodes }: Tree) =>
  nodes.flatMap((n) => (n.c === 'StaticText' ? (n.d ?? n.t ?? []) : []));

/** How far above the keyboard the bar a form puts over it may stand. */
const KEYBOARD_BAR_PT = 80;

/**
 * Where a touch closes the keyboard: its own hide key where it shows one, the Done of the bar a form puts over it, else a
 * place with no control, which closes it in an app that takes that as leaving the field. A web form takes a touch
 * beside its fields as none.
 */
export function keyboardCloser(read: Tree): Point {
  // a number pad's popover closes by a tap beside it, and a keyboard whose way is not known is left alone
  const t = keyboardStanding(read);
  const away = popoverCloser(read, DISMISS_REGION);
  if (!t || away) return away ?? inertPoint(read);
  const said = (n: Node) => n.d ?? n.t ?? '';
  const keyboard = t.nodes.find((n) => /keyboard$/i.test(n.c));
  const key =
    t.nodes.find(
      (n) =>
        /button$/i.test(n.c) &&
        (/^(hide keyboard|dismiss keyboard)$/i.test(said(n)) ||
          (!!keyboard && /^done$/i.test(said(n)) && overKeyboard(n, keyboard))),
    ) ??
    (keyboard && webFormDone(t, keyboard));
  return key ? { x: (key.b[0] + key.b[2]) / 2, y: (key.b[1] + key.b[3]) / 2 } : inertPoint(t);
}

type Node = Tree['nodes'][number];

const overKeyboard = (n: Node, keyboard: Node) =>
  n.b[3] <= keyboard.b[1] && n.b[3] >= keyboard.b[1] - KEYBOARD_BAR_PT;

/**
 * The Done of the bar a web form puts over the keyboard (Previous, Next, Done), by its place, as its words are the
 * system language's ("Bitti"): of the buttons just over the keyboard, the one at an end that stands apart from the rest,
 * which a bar from right to left mirrors; the page's own buttons in that band are not of it. Only with a field of a web
 * view in focus: the bar of an app's own may end in another button, as a chat's Send.
 */
function webFormDone(t: Tree, keyboard: Node): Node | undefined {
  const inWeb = (n: Node | undefined): boolean => !!n && (n.c === 'WebView' || inWeb(t.nodes[n.p]));
  const editing = NODE_FLAGS.editable | NODE_FLAGS.focused;
  if (!t.nodes.some((n) => (n.f & editing) === editing && inWeb(n))) return undefined;
  const bar = t.nodes
    .filter(
      (n) =>
        n.c === 'Button' &&
        (n.f & NODE_FLAGS.visible) !== 0 &&
        overKeyboard(n, keyboard) &&
        !inWeb(n),
    )
    .sort((a, b) => a.b[0] - b.b[0]);
  const [first, second] = bar;
  const [before, last] = bar.slice(-2);
  if (bar.length < 3 || !first || !second || !before || !last) return undefined;
  return last.b[0] - before.b[2] >= second.b[0] - first.b[2] ? last : first;
}

/** A point above the keyboard with no control or field on it; else near the top. */
export function inertPoint(t: Tree): Point {
  const screen = t.windows[0]?.b ?? [0, 0, 400, 800];
  const keyboard = t.nodes.find((n) => /keyboard$/i.test(n.c));
  const bottom = keyboard ? keyboard.b[1] : screen[3];
  const x = Math.round((screen[0] + screen[2]) / 2);
  const reacts = NODE_FLAGS.clickable | NODE_FLAGS.editable | NODE_FLAGS.checkable;
  const taken = (y: number) =>
    t.nodes.some(
      (n) => (n.f & reacts) !== 0 && x >= n.b[0] && x <= n.b[2] && y >= n.b[1] && y <= n.b[3],
    );
  for (let y = 120; y < bottom - 10; y += 40) if (!taken(y)) return { x, y };
  return { x, y: 120 };
}
/** As tall as it gets, on a phone with a Dynamic Island: a pixel comparison leaves it out. */
const STATUS_BAND_PT = 64;
/** Status bar items are root elements in this band. */
const STATUS_BAR_PT = 50;

/** What a sheet's dimmed surround is named, in any language: a tap on it closes the sheet. */
export const DISMISS_REGION = 'PopoverDismissRegion';
const SHEET_CLOSES = 'close it (swipe it down, or a tap outside) or act in it';
/** A number pad an iPad shows in a popover, which the app's screen under it is not read past. */
const PAD_CLOSES =
  'the app under it is not read: closing the keyboard closes it, as a tap beside it does';

/** A caller testing in another language passes its own. */
export const ALERT_WORDS: AlertWords = {
  allow:
    /^(allow|allow while using( the)? app|allow once|allow full access|while using the app|only this time)$/,
  deny: /^(don[’']t allow|ask app not to track)$/,
};

/** What draws a system alert over an app: the home screen app, and on a watch Carousel. */
const ALERTS_OF = new Set([HOME_SCREEN_APP, 'com.apple.Carousel']);
/** What may draw over the app: those, and a watch's keyboard. */
const OVER_APPS = new Set([...ALERTS_OF, 'com.apple.QuickboardViewService']);
/** Control Center's module grid and the power-off slider, by the ids the runner finds them over the app by. */
const COMES_AND_GOES = new Set(['cc-root-folder-view', 'actionSlider']);

const alertRoot = (elements: UiElement[]) =>
  elements.findIndex((e) => /alert$/i.test(e.type) && ALERTS_OF.has(e.pkg ?? ''));

const insideOf = (elements: UiElement[], root: number) =>
  elements.filter((e) => {
    for (let q = e.parent; q !== undefined; q = must(elements[q], 'a parent').parent)
      if (q === root) return true;
    return false;
  });

const isButton = (e: UiElement) => /button$/i.test(e.type);

/** What iOS shows of the keyboard in the app's tree: the keyboard, and the views its windows hold above and beside it. */
const KEYBOARD_VIEWS = new Set(['inputView', 'SystemInputAssistantView']);
const ofKeyboard = (e: UiElement) =>
  /keyboard$/i.test(e.type) || KEYBOARD_VIEWS.has(e.identifier ?? '');

export const iosScreen: PlatformScreen = {
  /** The alerts of the home screen app; a dialog of an app is the app's own. */
  systemAlert(_tree, elements) {
    const root = alertRoot(elements);
    return root < 0 ? undefined : alertOf(insideOf(elements, root), isButton);
  },

  /** By the ids of the system's own apps' views, and by the words of the home screen app's alert. */
  personPrompt: (tree, elements) =>
    personNeeded(
      iosScreen.systemAlert(tree, elements),
      elements.flatMap((e) =>
        e.identifier && e.pkg?.startsWith(SYSTEM_APPS) ? [e.identifier] : [],
      ),
    ),

  /**
   * The home screen app's alert or sheet over the app, as a call's prompt may be, and no other of its windows; a keyboard
   * and a share sheet are the app's. On a watch the system's alert, and its keyboard, a process of its own.
   */
  overApp: (tree, i) =>
    OVER_APPS.has(tree.windows[i]?.pkg ?? '') &&
    tree.nodes.some((n) => n.w === i && n.p < 0 && /(alert|sheet|keyboard)$/i.test(n.c)),

  /**
   * A window of the home screen app over the app that holds what the runner looks for there, all of which comes and
   * goes: an alert or a sheet, Control Center's grid, the power-off slider. Its status bar is none.
   */
  systemOverlay: (tree, i) =>
    tree.windows[i]?.pkg === HOME_SCREEN_APP &&
    tree.nodes.some(
      (n) => n.w === i && (/^(Alert|Sheet)$/.test(n.c) || COMES_AND_GOES.has(n.id ?? '')),
    ),

  /**
   * A button of an Alert of the home screen app, by `words`, else by its place: of two buttons deny is the first and
   * allow the last; of three or more deny is the last, and allow the first of the others that grants by itself, which
   * is the least the alert offers (location: once / while using / don't). One whose label ends in an ellipsis opens a
   * picker and grants nothing yet (photos: limit access… / full access / don't), so it is passed over, in any language.
   */
  alertButton(elements, action, words = ALERT_WORDS) {
    const root = alertRoot(elements);
    if (root < 0) return undefined;
    const text = (e: UiElement) => (e.label || e.text || e.name || '').trim();
    const all = insideOf(elements, root).filter((e) => isButton(e) && !!e.rect);
    // a location prompt's precise switch is no answer, and shows as two buttons of one label
    const buttons = all.filter((b) => all.filter((o) => text(o) === text(b)).length === 1);
    const re = action === 'allow' ? words.allow : words.deny;
    const byWord = buttons.find((b) => re.test(fold(text(b))));
    if (byWord) return alertButtonOf(byWord);
    if (buttons.length < 2) return undefined;
    if (action === 'deny') return alertButtonOf(buttons.length === 2 ? buttons[0] : buttons.at(-1));
    if (buttons.length === 2) return alertButtonOf(buttons[1]);
    const grants = buttons.slice(0, -1);
    return alertButtonOf(grants.find((b) => !/(…|\.\.\.)$/.test(text(b))) ?? grants[0]);
  },

  contrastAudits: ['contrast'],
  sizeUnit: 'pt',
  // a static text's label and a field's words are drawn; another element's value is its state, as a switch's 1
  wordsDrawn: (e) =>
    (e.type === 'StaticText'
      ? e.label?.trim() || e.text?.trim()
      : e.editable
        ? e.text?.trim() || e.placeholder?.trim()
        : undefined) || undefined,

  // a number pad's popover holds its keys' layout with no keyboard element
  keyboardOpen: (tree) => tree.nodes.some((n) => /keyboard$/i.test(n.c) || n.id === KEY_LAYOUT),

  /**
   * The keyboard's element, down to the screen's bottom where it spans the screen: iOS 27 puts the keyboard switch and
   * dictation under the keys, outside the element, and a touch there reaches them.
   */
  keyboardArea(read) {
    // where its way is not known its place is not either, and no touch is refused for it
    const tree = keyboardStanding(read);
    const b = tree?.nodes.find((n) => /keyboard$/i.test(n.c))?.b;
    if (!b) return undefined;
    const screen = read.nodes.find((n) => n.c === 'Application' || n.c === 'Window')?.b;
    const docked = !!screen && b[2] - b[0] >= 0.9 * (screen[2] - screen[0]);
    const bottom = docked ? Math.max(b[3], screen[3]) : b[3];
    return { x: b[0], y: b[1], width: b[2] - b[0], height: bottom - b[1] };
  },

  statusBand: () => STATUS_BAND_PT,

  notTheApp: (el) =>
    el.parent === undefined && el.rect !== undefined && el.rect.y + el.rect.height <= STATUS_BAR_PT,

  isSystemUi: () => false,

  barBesideWindow: false,

  /** The width of a navigation or tab bar at x 0, with no height limit. */
  windowByBars(elements) {
    const bar = elements.find(
      (e) => /^(navigationbar|tabbar)$/.test(bare(e.type)) && e.rect?.x === 0,
    )?.rect;
    return bar && { x: 0, y: -1e9, width: bar.width, height: 2e9 };
  },

  listsByIdAlone: true,

  /** XCUI names a bar by its type alone, "Tab Bar", "Toolbar", and WebKit a page's rule between its parts "separator". */
  kindWords: (el) => {
    const type = bare(el.type);
    const words = (el.label || el.text || '').replace(/\s+/g, '').toLowerCase();
    // in the app's language, as "Sekme Çubuğu": a tab bar, and SwiftUI's toolbar by the id it gives it
    const itsBar = type === 'tabbar' || (type === 'toolbar' && el.identifier === 'Toolbar');
    return itsBar || words === type || (type === 'other' && words === 'separator');
  },

  /** WebKit gives a heading as an untyped element named by its words, with its level, 1 to 6, as its value. */
  heading: (el) => bare(el.type) === 'other' && !!el.label && /^[1-6]$/.test(el.text ?? ''),

  /** A static text, with a value or none, as a list's mark; an untyped element's words describe it. */
  pageWords: (el) => bare(el.type) === 'statictext',

  typesBlind: true,

  // its runner and a simulator's settle watch 0.8 s for an alert after a tap that changed nothing
  watchesTaps: true,

  // a first-run sheet, or a grid's content, comes some time after a started app's screen held still
  lateAfterLaunch: true,

  /**
   * The app's own alert or action sheet, the home screen app's being a system alert; else a sheet by the region a tap
   * outside it closes it by, beside it, as UIKit's and SwiftUI's have. Under either, a read lists nothing of the app.
   */
  overlay(_tree, elements) {
    const e = elements.find(
      (x) => /^(alert|sheet)$/.test(bare(x.type)) && x.visible && x.pkg !== HOME_SCREEN_APP,
    );
    if (e?.rect)
      return { kind: bare(e.type), rect: e.rect, close: 'answer it with one of its buttons' };
    const region = elements.find((x) => x.identifier === DISMISS_REGION);
    const sheet = elements.find(
      (x) => x.parent === region?.parent && x.identifier !== DISMISS_REGION,
    )?.rect;
    const pad = elements.some((x) => x.identifier === KEY_LAYOUT);
    return (
      region &&
      sheet &&
      (pad
        ? { kind: 'number pad', rect: sheet, close: PAD_CLOSES }
        : { kind: 'sheet', rect: sheet, close: SHEET_CLOSES })
    );
  },

  homeScreen: (pkg) => pkg === HOME_SCREEN_APP,

  /**
   * The tree's order, but for what a bar holds, as content scrolled under a bar is seen through it, and a sheet's region
   * that closes it, which is the sheet's `overlay`.
   */
  inOrder(elements, i) {
    if (elements[i]?.identifier === DISMISS_REGION) return false;
    for (let q: number | undefined = i; q !== undefined; q = elements[q]?.parent)
      if (/^(navigationbar|tabbar|toolbar)$/.test(bare(elements[q]?.type ?? ''))) return false;
    return true;
  },

  /**
   * A list as wide as the box that holds it and begun with it, but longer: a menu gives its list the height of all its
   * rows and draws it down to its panel's end. One that ends where the screen does is drawn on under the safe area.
   */
  cutLists(elements) {
    const near = (a: number, b: number) => Math.abs(a - b) <= 1;
    const screen = windowRect(elements, iosScreen);
    const end = (r: Rect) => r.y + r.height;
    const cut = new Map<number, Rect>();
    elements.forEach((e, i) => {
      const [r, box] = [e.rect, elements[e.parent ?? -1]?.rect];
      if (!e.scrollable || !r || !box || box.height <= 0) return;
      const begins = near(r.x, box.x) && near(r.y, box.y) && near(r.width, box.width);
      if (begins && end(r) > end(box) + 1 && !(screen && near(end(r), end(screen))))
        cut.set(i, box);
    });
    return cut;
  },

  /** The navigation bars across the screen that begin where the status bar ends, at most as tall as it gets. */
  topBars(elements) {
    return elements.flatMap((e, i) =>
      bare(e.type) === 'navigationbar' &&
      e.rect?.x === 0 &&
      e.rect.y > 0 &&
      e.rect.y <= STATUS_BAND_PT
        ? [i]
        : [],
    );
  },

  /**
   * The keyboard, and what the app's windows past its first that hold it show from its top down: the predictions,
   * dictation. A bar the app puts above it there, as a Done over a number pad, stays the app's.
   */
  keyboardParts(elements) {
    const root = (e: UiElement) =>
      e.parent !== undefined && elements[e.parent]?.parent === undefined;
    const windows = elements.flatMap((e, i) => (/window$/i.test(e.type) && root(e) ? [i] : []));
    const { descendants } = familyOf(elements);
    const at = (i: number) => must(elements[i], 'an element');
    const held = windows
      .slice(1)
      .map(descendants)
      .filter((inside) => inside.some((d) => ofKeyboard(at(d))));
    const tops = held
      .flat()
      .flatMap((i) => (ofKeyboard(at(i)) && at(i).rect ? [at(i).rect?.y ?? 0] : []));
    const top = Math.min(...tops);
    const under = (i: number) => {
      const r = at(i).rect;
      return !!r && r.y + r.height / 2 >= top;
    };
    // what it holds goes with it: what holds the app's bar stays, for the bar's sake
    const below = (i: number) => under(i) && descendants(i).every(under);
    return [
      ...held.flat().filter(below),
      ...elements.flatMap((e, i) => (/keyboard$/i.test(e.type) ? [i] : [])),
    ];
  },
};
