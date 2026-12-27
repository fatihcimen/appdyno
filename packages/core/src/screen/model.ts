import { must } from '../must.js';
import { familyOf, type Rect, type UiElement } from './elements.js';
import { echoesOf, withoutPiles } from './echoes.js';
import type { PlatformScreen, ScreenOptions } from './port.js';
import { middleIn, onScreen, overlaps, partIn } from './shown.js';

type Role =
  | 'button'
  | 'link'
  | 'switch'
  | 'checkbox'
  | 'radio'
  | 'textField'
  | 'cell'
  | 'slider'
  | 'tab'
  | 'image';

/** Bare type names (package path and the iOS element-type prefix dropped). */
const ROLES: Record<string, Role> = {
  button: 'button',
  imagebutton: 'button',
  floatingactionbutton: 'button',
  materialbutton: 'button',
  appcompatbutton: 'button',
  link: 'link',
  switch: 'switch',
  switchcompat: 'switch',
  switchmaterial: 'switch',
  toggle: 'switch',
  togglebutton: 'switch',
  checkbox: 'checkbox',
  appcompatcheckbox: 'checkbox',
  materialcheckbox: 'checkbox',
  radio: 'radio',
  radiobutton: 'radio',
  appcompatradiobutton: 'radio',
  textfield: 'textField',
  securetextfield: 'textField',
  searchfield: 'textField',
  edittext: 'textField',
  appcompatedittext: 'textField',
  textinputedittext: 'textField',
  autocompletetextview: 'textField',
  cell: 'cell',
  slider: 'slider',
  seekbar: 'slider',
  stepper: 'slider',
  segmentedcontrol: 'tab',
  tab: 'tab',
  image: 'image',
  imageview: 'image',
  appcompatimageview: 'image',
  shapeableimageview: 'image',
};

const MAX_LABEL = 60;
/** A row this high, in tap units, holds no line of words: one with none is a gap. */
const GAP = 24;
const MAX_CONTEXT = 40;

export const bare = (type: string) => {
  const t = type.toLowerCase();
  const name = t.slice(t.lastIndexOf('.') + 1);
  return name.startsWith('xcuielementtype') ? name.slice('xcuielementtype'.length) : name;
};
const isWebView = (type: string) => /^web.?view$/.test(bare(type));
/** `com.android.systemui:id/clock` → `com.android.systemui`. */
export const packageOf = (id: string | undefined) => /^([A-Za-z][\w.]*):id\//.exec(id ?? '')?.[1];
export const ownName = (el: UiElement) => (el.label || el.text || '').trim();
/** A picture a page names by its file, as one with no words of its own does: `120px-Map.svg.png?source=…`. */
const PICTURE_FILE =
  /^(?:[a-z][\w+.-]*:\/\/)?(?:\S*\/)?([^\s/?#]+\.(?:png|jpe?g|gif|webp|svg|avif|bmp|heic))(?:[?#]\S*)?$/i;
/** By its file's own name, with no folder or query; other words as they are. */
const pictureName = (words: string) => PICTURE_FILE.exec(words)?.[1] ?? words;
/** At most `max` characters, the last an ellipsis where it was cut. */
export const cutAt = (text: string, max: number) => {
  const chars = Array.from(text); // code points: never half a surrogate pair
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : text;
};
const cut = (text: string) => cutAt(text, MAX_LABEL);
/** What tells an element apart is said only so far: the rest of a paragraph tells nothing more. */
export const cutContext = (text: string) => cutAt(text, MAX_CONTEXT);
/**
 * An element's words as a line shows them: hidden of secrets while still whole, then cut. Cut first, a secret the cut
 * fell on would no longer be the secret, and its start would show.
 */
export const shownLabel = (
  e: { label: string; whole?: string | undefined },
  clean: (s: string) => string,
) => (e.whole === undefined ? clean(e.label) : cut(clean(e.whole)));
/** `com.example.shop:id/basket_btn` → `basket_btn`; iOS identifiers stay as they are. */
export const idOf = (identifier: string | undefined) =>
  identifier?.replace(/^[A-Za-z][\w.]*:id\//, '').trim() || undefined;
const round10 = (n: number) => Math.round(n / 10) * 10;

type Item = {
  el: UiElement;
  index: number;
  type: string;
  role: Role | 'tappable' | undefined;
  r: { x: number; y: number; w: number; h: number };
  /** Its middle, where a touch on it goes, on what of it shows. */
  at: { x: number; y: number };
};

/**
 * The screen in tap units: the largest root when it sits at the origin (the decor view, an application
 * node) or beside a navigation bar on the left, where the platform has one there; else what the
 * platform's bars tell; undefined (nothing filtered) when neither is there.
 */
export function windowRect(elements: UiElement[], port: PlatformScreen): Rect | undefined {
  const area = (r: Rect) => r.width * r.height;
  const [big, next] = elements
    .flatMap((e) => (e.parent === undefined && e.rect && area(e.rect) > 0 ? [e.rect] : []))
    .sort((a, b) => area(b) - area(a));
  const same = (a: Rect, b: Rect) =>
    a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
  const sideBar = port.barBesideWindow && !!big && big.width > big.height;
  // an activity in transition shows two full-screen roots: equal ones are still the window
  if (
    big &&
    (big.x === 0 || sideBar) &&
    big.y === 0 &&
    (!next || area(big) > area(next) || same(big, next))
  )
    return big;
  return port.windowByBars(elements);
}

/**
 * The app's part of the tree: what the platform says is none of the app's goes, with what it holds but
 * for what carries the app's own id. Elements mostly off the screen are left out, and those `covered` names. `holders`:
 * one longer than the screen that only holds others stays too, where what of it shows fills enough of the screen.
 */
export function appTree(
  elements: UiElement[],
  opts: ScreenOptions,
  covered?: ReadonlyMap<number, number>,
  holders = false,
) {
  const { port } = opts;
  // an app not on the screen has nothing to keep apart from: what is in front is what must be seen
  const front = elements.some((el) => el.pkg === opts.appId) ? opts.appId : undefined;
  const dropped = new Set<number>(port.keyboardParts?.(elements));
  const systemUi = new Set<number>();
  elements.forEach((el, i) => {
    const pkg = packageOf(el.identifier);
    const own = opts.appId !== undefined && pkg === opts.appId && !systemUi.has(el.parent ?? -1);
    const inherited = el.parent !== undefined && dropped.has(el.parent) && !own;
    if (port.notTheApp(el, front) || inherited) dropped.add(i);
    if (port.isSystemUi(el) || (el.parent !== undefined && systemUi.has(el.parent)))
      systemUi.add(i);
  });

  const items = new Map<number, Item>();
  const win = windowRect(elements, port);
  const family = familyOf(elements);
  const below = (y: number) =>
    win && y > win.y ? { ...win, y, height: win.height - (y - win.y) } : win;
  const bars = (port.topBars?.(elements) ?? []).flatMap((i) => {
    const { parent, rect } = must(elements[i], 'a bar');
    return parent !== undefined && rect ? [{ i, parent, rect }] : [];
  });
  // what the status bar covers is off the screen for a touch as what is past its edge
  const seen = bars.length ? below(Math.min(...bars.map((b) => b.rect.y))) : win;
  // and so is what of a bar's own screen lies under the bar, which takes the touch: what is the bar's own stays, and a
  // sheet or a cover over that screen is another's. A list cut to its holder's box shows its rows in that box alone, and
  // a web view its page, whose parts below its end iOS places on, as if seen, under a tab bar
  const cuts = elements.some((el) => el.cut);
  const shownIn = (i: number) => {
    const up = bars.length || cuts ? family.ancestors(i) : [];
    const bar = bars.find((b) => i !== b.i && up.includes(b.parent) && !up.includes(b.i));
    const area = bar ? below(bar.rect.y + bar.rect.height) : seen;
    const list = elements[up.find((a) => elements[a]?.cut) ?? page.get(i) ?? -1]?.rect;
    return list && area && overlaps(list, area) ? partIn(list, area) : area;
  };
  // what an element wholly off the screen holds is off it too, wherever the tree places it, as iOS 27.2 puts the texts
  // of a table's rows below the screen at its top; but a web page's element may hold what is drawn outside its box, as a
  // body one screen tall holds a long article: only the web view off the screen takes all of its page with it
  const off = new Set<number>();
  const page = new Map<number, number>();
  elements.forEach((el, i) => {
    const r = el.rect;
    const up = el.parent ?? -1;
    const web = page.get(up) ?? (isWebView(elements[up]?.type ?? '') ? up : undefined);
    if (web !== undefined) page.set(i, web);
    const outside = !!win && !!r && r.width > 0 && r.height > 0 && !overlaps(r, win);
    if (outside || off.has(web ?? up)) off.add(i);
  });
  elements.forEach((el, index) => {
    if (
      dropped.has(index) ||
      off.has(index) ||
      !el.rect ||
      el.rect.width <= 0 ||
      el.rect.height <= 0
    )
      return;
    const shown = seen && shownIn(index);
    // what holds others is no content of its own, as a web page's main part, unless a touch on it does something
    const content = () => holders || !!el.clickable || family.descendants(index).length === 0;
    if (el.visible === false || covered?.has(index)) return;
    if (shown && !onScreen(el.rect, shown, content)) return;
    const type = bare(el.type);
    const known = ROLES[type];
    // a selected tab takes no touch, as Android's bottom navigation has it: it is the control its siblings in its row
    // or its column are
    const r = el.rect;
    const peer = (o: UiElement) =>
      o.parent === el.parent &&
      o.type === el.type &&
      !!o.clickable &&
      !!o.rect &&
      ((o.rect.y === r.y && o.rect.height === r.height) ||
        (o.rect.x === r.x && o.rect.width === r.width));
    const clickable = el.clickable || (el.selected && elements.some(peer));
    const role =
      known === 'image' && clickable
        ? 'button'
        : // what takes typing is a field whatever its type is called, as a web page's text area
          (known ?? (el.editable ? 'textField' : clickable ? ('tappable' as const) : undefined));
    const { x, y, width, height } = el.rect;
    const at = middleIn(el.rect, shown);
    items.set(index, { el, index, type, role, r: { x, y, w: width, h: height }, at });
  });

  const descendants = (i: number): Item[] =>
    family.descendants(i).flatMap((d) => items.get(d) ?? []);
  const { ancestors } = family;
  // an icon and the text beside it often carry the same words: one right after the same, joined, is said once; a value
  // with no letter or of one character, as a score of 3 to 3, is each one's own. A field inside says its name, not what
  // was typed in it: a search bar is not named by the words looked for
  const nameOf = (i: Item) =>
    ownName(i.el) ||
    descendants(i.index)
      .map((d) => (d.role === 'textField' ? (fieldName(d.el) ?? '') : ownName(d.el)))
      .filter(Boolean)
      .filter((n, k, names) => n !== names[k - 1] || !/\p{L}/u.test(n) || Array.from(n).length < 2)
      .join(' ');
  return { items, descendants, ancestors, nameOf, win };
}

export type ScreenElement = {
  ref: string;
  role: string;
  label: string;
  /** Identifier (Android resource id without its package). */
  id?: string;
  /** Stable across runs: the id, else the label, else the path from the nearest ancestor with an id, else the rounded centre. */
  name: string;
  nameKind: 'label' | 'id' | 'path' | 'position';
  rect: Rect;
  /** The words uncut, where `label` is cut short for the list: what a selector's text is matched against. */
  whole?: string;
  /** What a field with a name of its own holds, whole: with only the name listed, what was typed could not be read. */
  value?: string;
  /** A path or a position: the text next to it. */
  context?: string;
  /** The text that tells identical elements apart (the stable refs' context). */
  refContext?: string;
  /** Centre in tap units. */
  x: number;
  y: number;
  flags: ('clickable' | 'checked' | 'selected' | 'focused' | 'web')[];
  /** What `withFamily` adds for a caller that walks the list: its place among the listed in `readingOrder`. */
  order?: number;
  /** The place in the list of its nearest listed ancestor. */
  parent?: number;
  /** Android: a screen reader skips it; set only when true. */
  notImportant?: boolean;
  /** Android: a screen reader reads it with what it holds as one; set only when true. */
  screenReaderFocusable?: boolean;
  /** The app of its window. */
  pkg?: string;
  /** A placeholder the app draws while its words load, with no words of its own: said as a count; set only when true. */
  loading?: boolean;
};

/** What names a field whatever it holds: its label, else its placeholder, as a URL field has only that. */
const fieldName = (el: UiElement) => el.label?.trim() || el.placeholder?.trim();

/**
 * What a field with a name holds: none where that is nothing, a password, its name again, or its placeholder, which an
 * empty field's value is on iOS. What was typed is said where the name holds it, as `Nat` in "Native field".
 */
function heldBy(el: UiElement, name: string, named: boolean) {
  const held = el.text?.trim();
  const told = named && held && !el.password && held !== name.trim();
  return told && held !== el.placeholder?.trim() ? held : undefined;
}

/**
 * The elements a tester reads or taps: controls, elements with a label or text, and where the platform
 * says so an untyped one named only by its id; system UI excluded. A control's label falls back to the text inside it. `all`:
 * every app element with a ref. `covered`: the elements left out as under a panel drawn over them, by index.
 */
export function screenElements(
  elements: UiElement[],
  opts: ScreenOptions,
  all = false,
  covered?: ReadonlyMap<number, number>,
): ScreenElement[] {
  const { items, nameOf, ancestors, descendants, win } = appTree(elements, opts, covered);
  const screenWide = (r: Rect | undefined) =>
    !!r && !!win && r.width * r.height >= 0.5 * Math.min(win.width * win.height, 1e8);
  const at = (n: number) => must(elements[n], `element ${n}`);
  const pathOf = (i: Item, role: string) => {
    const anc = ancestors(i.index).find((a) => idOf(at(a).identifier) && !screenWide(at(a).rect));
    if (anc === undefined) return undefined;
    const same = descendants(anc).filter((d) => (d.role ?? d.type) === role);
    return `${cut(must(idOf(at(anc).identifier), 'its id'))}/${role}[${same.indexOf(i)}]`;
  };
  const labelled = [...items.values()].filter((i) => ownName(i.el));
  const centre = (i: Item) => ({ x: i.r.x + i.r.w / 2, y: i.r.y + i.r.h / 2 });
  const contextOf = (i: Item) => {
    const c = centre(i);
    const rank = (o: Item) => {
      const oc = centre(o);
      const row = Math.abs(oc.y - c.y) <= Math.max(i.r.h, 20) ? 0 : 1;
      return [row, Math.hypot(oc.x - c.x, oc.y - c.y)] as const;
    };
    const best = labelled
      .filter((o) => o.index !== i.index)
      .map((o) => ({ o, k: rank(o) }))
      .sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1])[0];
    return best && cutContext(ownName(best.o.el));
  };
  // Android selects what a selected view holds as well: the control is the outermost
  const selectedControl = (n: number) => {
    const it = items.get(n);
    return !!it?.el.selected && it.role !== undefined && it.role !== 'image';
  };
  const out: ScreenElement[] = [];
  const from: number[] = [];
  for (const i of items.values()) {
    if (!i.el.ref) continue;
    const control = i.role !== undefined && i.role !== 'image';
    const field = i.role === 'textField';
    // a field keeps its name as it fills: what it holds is said apart. One that draws its label inside it, as Compose's
    // TextField, is named by the first text it holds besides what was typed: not by a control inside it, as a button that
    // clears it, nor by what comes after, as a counter
    const inner = field
      ? (descendants(i.index)
          .filter((d) => !d.el.clickable && !d.el.editable)
          .map((d) => ownName(d.el))
          .find((n) => n && n !== i.el.text?.trim()) ?? '')
      : '';
    const named = field ? fieldName(i.el) || inner : undefined;
    // a container named by its kind alone, as iOS names a tab bar "Tab Bar", has no words of its own
    const own = i.role === undefined && opts.port.kindWords?.(i.el) ? '' : ownName(i.el);
    const given = named || (control ? nameOf(i) : own);
    const words = ROLES[i.type] === 'image' ? pictureName(given) : given;
    const label = cut(words);
    const id = idOf(i.el.identifier);
    const idOnly = opts.port.listsByIdAlone && i.type === 'other' && id !== undefined;
    // what a web view shows: its coordinates hold, its text is the page's
    const web = [i.index, ...ancestors(i.index)].some((a) => isWebView(at(a).type));
    // XCUI says every element of a web view has the focus: there it is a field's, where typing goes. A view with no
    // words of its own that holds what is listed, as a Flutter app's view with the keyboard up, is not listed for its focus
    const holds = () =>
      descendants(i.index).some(
        (d) => (d.role !== undefined && d.role !== 'image') || !!ownName(d.el),
      );
    const focused = i.el.focused && (!web || i.el.editable) && (control || !!label || !holds());
    if (!all && !control && !label && !idOnly && !focused && !i.el.checked) continue;
    // a nameless row no taller than a gap, holding nothing, is the space a list leaves between its rows
    if (!all && i.role === 'cell' && !label && !id && i.r.h <= GAP && !holds()) continue;
    const x = Math.round(i.at.x);
    const y = Math.round(i.at.y);
    const loading =
      !words && (!!i.el.redacted || descendants(i.index).some((d) => !!d.el.redacted));
    // a page's heading, said as one: what the app's own screens call a heading stays as it was read before
    const heading = web && !!label && (!!i.el.heading || !!opts.port.heading?.(i.el));
    const role = heading ? 'heading' : (i.role ?? (label ? 'text' : i.type));
    const value = field ? heldBy(i.el, words, !!named) : undefined;
    const shown = cut(words);
    const path = !shown && !id ? pathOf(i, i.role ?? i.type) : undefined;
    const [name, nameKind] = id
      ? ([cut(id), 'id'] as const)
      : shown
        ? ([shown, 'label'] as const)
        : path
          ? ([path, 'path'] as const)
          : ([`at ${round10(x)},${round10(y)}`, 'position'] as const);
    out.push({
      ref: i.el.ref,
      role,
      label: shown,
      ...(words !== shown && { whole: words }),
      ...(value && { value }),
      ...(id && { id: cut(id) }),
      name,
      nameKind,
      rect: must(i.el.rect, 'its rect'),
      ...((nameKind === 'path' || nameKind === 'position') && { context: contextOf(i) }),
      ...(i.el.refContext && { refContext: i.el.refContext }),
      x,
      y,
      flags: [
        ...(['clickable', 'checked'] as const).filter((f) => i.el[f]),
        ...(control && i.el.selected && !ancestors(i.index).some(selectedControl)
          ? (['selected'] as const)
          : []),
        ...(focused ? (['focused'] as const) : []),
        ...(web ? (['web'] as const) : []),
      ],
      ...(loading && { loading }),
    });
    from.push(i.index);
  }
  // the list leaves an echo out, and the tree as `read_screen raw` gives it keeps it, with a ref a tap takes
  const echoes = all
    ? new Set<number>()
    : echoesOf(out, from, ancestors, (i) => at(i).enabled === false);
  return withoutPiles(
    out.filter((_, n) => !echoes.has(n)),
    from.filter((_, n) => !echoes.has(n)),
    ancestors,
  );
}
