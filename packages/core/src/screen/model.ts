import { must } from '../must.js';
import { familyOf, type Rect, type UiElement } from './elements.js';
import type { PlatformScreen, ScreenOptions } from './port.js';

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

/** Less of an element than this on the screen: a hidden pager page or a scrolled-away carousel item. */
const MIN_ON_SCREEN = 0.5;
const MAX_LABEL = 60;
const MAX_CONTEXT = 40;

export const bare = (type: string) => {
  const t = type.toLowerCase();
  const name = t.slice(t.lastIndexOf('.') + 1);
  return name.startsWith('xcuielementtype') ? name.slice('xcuielementtype'.length) : name;
};
const isWebView = (type: string) => /^web.?view$/.test(bare(type));
/** `com.android.systemui:id/clock` → `com.android.systemui`. */
export const packageOf = (id: string | undefined) => /^([A-Za-z][\w.]*):id\//.exec(id ?? '')?.[1];
const ownName = (el: UiElement) => (el.label || el.text || '').trim();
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

const shared = (r: Rect, w: Rect) => ({
  iw: Math.min(r.x + r.width, w.x + w.width) - Math.max(r.x, w.x),
  ih: Math.min(r.y + r.height, w.y + w.height) - Math.max(r.y, w.y),
});

const overlaps = (r: Rect, w: Rect) => {
  const { iw, ih } = shared(r, w);
  return iw > 0 && ih > 0;
};

const onScreen = (r: Rect, w: Rect) => {
  const { iw, ih } = shared(r, w);
  return iw > 0 && ih > 0 && (iw * ih) / (r.width * r.height) >= MIN_ON_SCREEN;
};

/**
 * The app's part of the tree: what the platform says is none of the app's goes, with what it holds but
 * for what carries the app's own id. Elements mostly off the screen are left out.
 */
function appTree(elements: UiElement[], opts: ScreenOptions) {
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
  // sheet or a cover over that screen is another's
  const shownIn = (i: number) => {
    const up = bars.length ? family.ancestors(i) : [];
    const bar = bars.find((b) => i !== b.i && up.includes(b.parent) && !up.includes(b.i));
    return bar ? below(bar.rect.y + bar.rect.height) : seen;
  };
  // what an element wholly off the screen holds is off it too, wherever the tree places it, as iOS 27.2 puts the texts
  // of a table's rows below the screen at its top
  const off = new Set<number>();
  elements.forEach((el, i) => {
    const r = el.rect;
    const outside = !!win && !!r && r.width > 0 && r.height > 0 && !overlaps(r, win);
    if (outside || (el.parent !== undefined && off.has(el.parent))) off.add(i);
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
    if (el.visible === false || (shown && !onScreen(el.rect, shown))) return;
    const type = bare(el.type);
    const known = ROLES[type];
    const role =
      known === 'image' && el.clickable
        ? 'button'
        : // what takes typing is a field whatever its type is called, as a web page's text area
          (known ?? (el.editable ? 'textField' : el.clickable ? ('tappable' as const) : undefined));
    const { x, y, width, height } = el.rect;
    items.set(index, { el, index, type, role, r: { x, y, w: width, h: height } });
  });

  const descendants = (i: number): Item[] =>
    family.descendants(i).flatMap((d) => items.get(d) ?? []);
  const { ancestors } = family;
  // an icon and the text beside it often carry the same words: one right after the same, joined, is said once; a value
  // with no letter or of one character, as a score of 3 to 3, is each one's own
  const nameOf = (i: Item) =>
    ownName(i.el) ||
    descendants(i.index)
      .map((d) => ownName(d.el))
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
  flags: ('clickable' | 'checked' | 'focused' | 'web')[];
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
 * every app element with a ref.
 */
export function screenElements(
  elements: UiElement[],
  opts: ScreenOptions,
  all = false,
): ScreenElement[] {
  const { items, nameOf, ancestors, descendants, win } = appTree(elements, opts);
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
    const words = named || (control ? nameOf(i) : ownName(i.el));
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
    const x = Math.round(i.r.x + i.r.w / 2);
    const y = Math.round(i.r.y + i.r.h / 2);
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

/**
 * As many elements as this at one point, none inside another, are rows not laid out yet, piled where their list begins
 * at places nothing is: none of them is on the screen.
 */
const PILED = 4;
/** Two centres this close, in tap units, are one point. */
const ONE_POINT = 4;

/** The mark at the end of a row of iOS 27's Settings, a button the system has turned off. */
const ROW_MARK = 'chevron';

/**
 * A nameless control inside a named one that takes the same touch, as the icon of a button: the named one is the
 * target, and the icon listed beside it, `button ""` at the same point, is only another line to read. So is a row's
 * mark that takes no touch of its own (`off`), where a touch reaches the row, and a nameless control that takes the very
 * box of a named one, wherever it is in the tree. A field, and what is checked or has the focus, stays.
 */
function echoesOf(
  out: ScreenElement[],
  from: number[],
  ancestors: (i: number) => number[],
  off: (i: number) => boolean,
) {
  const named = new Map<number, ScreenElement>();
  const box = (e: ScreenElement) => `${e.rect.x},${e.rect.y},${e.rect.width},${e.rect.height}`;
  const boxes = new Set<string>();
  out.forEach((e, n) => {
    if (!e.label || !e.flags.includes('clickable')) return;
    named.set(must(from[n], 'its element'), e);
    boxes.add(box(e));
  });
  const echoes = new Set<number>();
  out.forEach((e, n) => {
    const at = must(from[n], 'its element');
    const mark = e.role === 'button' && e.label === ROW_MARK && !e.id && off(at);
    if (
      !mark &&
      (e.label ||
        e.id ||
        e.role === 'textField' ||
        e.flags.includes('checked') ||
        e.flags.includes('focused'))
    )
      return;
    // or one beside it in the tree that takes the very box, as a React Native app draws its touchable apart from its button
    const twin = !mark && e.flags.includes('clickable') && boxes.has(box(e));
    const over =
      twin ||
      ancestors(at).some((a) => {
        const p = named.get(a);
        return (
          !!p && (mark || (Math.abs(p.x - e.x) <= ONE_POINT && Math.abs(p.y - e.y) <= ONE_POINT))
        );
      });
    if (over) echoes.add(n);
  });
  return echoes;
}

function withoutPiles(out: ScreenElement[], from: number[], ancestors: (i: number) => number[]) {
  const key = (e: ScreenElement) => `${Math.round(e.x / ONE_POINT)},${Math.round(e.y / ONE_POINT)}`;
  const at = new Map<string, number[]>();
  out.forEach((e, n) => at.set(key(e), [...(at.get(key(e)) ?? []), n]));
  const piled = new Set<number>();
  for (const here of at.values()) {
    const which = new Set(here.map((n) => from[n]));
    const apart = here.filter(
      (n) => !ancestors(must(from[n], 'its element')).some((a) => which.has(a)),
    );
    if (apart.length >= PILED) for (const n of here) piled.add(n);
  }
  return piled.size ? out.filter((_, n) => !piled.has(n)) : out;
}
