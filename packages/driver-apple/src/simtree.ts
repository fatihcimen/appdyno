import { must } from '@appdyno/core';
import { NODE_FLAGS, type Tree } from '@appdyno/protocol';
import { DISMISS_REGION, HOME_SCREEN_APP } from './platform-screen.js';

type Node = Tree['nodes'][number];

/** XCUI's element types by raw value (the runner's names): a test holds these tables to the runner's. */
export const TYPES =
  'Any Other Application Group Window Sheet Drawer Alert Dialog Button RadioButton RadioGroup CheckBox DisclosureTriangle PopUpButton ComboBox MenuButton ToolbarButton Popover Keyboard Key NavigationBar TabBar TabGroup Toolbar StatusBar Table TableRow TableColumn Outline OutlineRow Browser CollectionView Slider PageIndicator ProgressIndicator ActivityIndicator SegmentedControl Picker PickerWheel Switch Toggle Link Image Icon SearchField ScrollView ScrollBar StaticText TextField SecureTextField DatePicker TextView Menu MenuItem MenuBar MenuBarItem Map WebView IncrementArrow DecrementArrow Timeline RatingIndicator ValueIndicator SplitGroup Splitter RelevanceIndicator ColorWell HelpTag Matte DockItem Ruler RulerMarker Grid LevelIndicator Cell LayoutArea LayoutItem Handle Stepper Tab TouchBar'.split(
    ' ',
  );

/** The accessibility server numbers the first few on its own; from Button on they are XCUI's. */
const SERVER_TYPES: Record<number, string> = { 0: 'Other', 1: 'Application', 2: 'Window' };

export const CLICKABLE = new Set(
  'Button Cell Link Tab MenuItem SegmentedControl Switch Toggle Slider Stepper Picker PickerWheel Key Icon IncrementArrow DecrementArrow RadioButton CheckBox PopUpButton MenuButton DisclosureTriangle PageIndicator'.split(
    ' ',
  ),
);

export const EDITABLE = new Set(['TextField', 'SecureTextField', 'SearchField', 'TextView']);

export const SCROLLABLE = new Set(['ScrollView', 'Table', 'CollectionView', 'WebView']);

export const CHECKABLE = new Set(['Switch', 'Toggle', 'CheckBox']);

export const SCROLLERS = new Set(['ScrollView', 'Table', 'CollectionView', 'WebView', 'TextView']);

const F = NODE_FLAGS;

const TRAIT_SELECTED = 1n << 3n;

const TRAIT_NOT_ENABLED = 1n << 8n;

const TRAIT_EDITING = 1n << 21n;

/** What takes typing says so: Reminders' title and notes, text views, have it; a footer of Settings, one too, has not. */
const TRAIT_TEXT_ENTRY = 1n << 18n;

/** A node as the helper sends it. */
export type RawAx = {
  /** Automation type. */
  a?: number;
  /** The view's class. */
  e?: string;
  l?: string;
  v?: string | number | boolean;
  h?: string;
  i?: string;
  /** x, y, width, height. */
  f?: number[];
  /** The traits word in decimal: 64 bits, past a JSON number. */
  t?: string;
  /** A process's content ends here. */
  r?: number | boolean;
  n?: number | boolean;
  k?: RawAx[];
  cut?: boolean;
};

export const shown = (n: Node) => (n.f & F.visible) !== 0 && n.b[2] > n.b[0] && n.b[3] > n.b[1];

const interactive = (n: Node) =>
  (n.f & (F.clickable | F.editable | F.checkable | F.scrollable)) !== 0;

export const plainText = (n: Node) => !interactive(n) && !!(n.t ?? n.d);

/** The layout digest the runner computes (RunnerCore's `layoutHash`). */
export function layoutHash(nodes: Node[]): string {
  let h = 0xcbf29ce484222325n;
  const mix = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      h ^= BigInt(s.charCodeAt(i));
      h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
    }
  };
  for (const n of nodes) {
    if (!shown(n)) continue;
    mix(n.c);
    mix('#');
    mix(n.id ?? '');
    mix(plainText(n) ? `@${n.b[1]},${n.b[3]}` : `@${n.b[0]},${n.b[1]},${n.b[2]},${n.b[3]}`);
    mix(';');
  }
  return h.toString(16);
}

export const TOLERANCE = 4;

/** The same layout (RunnerCore's `sameLayout`). */
export function sameLayout(a: Node[], b: Node[]): boolean {
  const x = a.filter(shown);
  const y = b.filter(shown);
  if (x.length !== y.length) return false;
  const near = (u: number, v: number) => Math.abs(u - v) <= TOLERANCE;
  return x.every((p, i) => {
    const q = must(y[i], 'a node');
    return (
      p.c === q.c &&
      p.id === q.id &&
      near(p.b[1], q.b[1]) &&
      near(p.b[3], q.b[3]) &&
      (plainText(p) || (near(p.b[0], q.b[0]) && near(p.b[2], q.b[2])))
    );
  });
}

/**
 * The same screen for a person or a tool: what can be named or acted on, each within the tolerance of its
 * place, in any order. The system's nameless views (glass, scroll edge effects) keep coming and going after
 * a transition, a floating search bar moves between levels of the tree, and neither shows in an answer.
 */
export const meant = (n: Node) =>
  shown(n) && (interactive(n) || !!(n.id ?? n.d ?? n.t) || n.c !== 'Other');

export function sameContent(a: Node[], b: Node[]): boolean {
  const x = a.filter(meant);
  const y = b.filter(meant);
  if (x.length !== y.length) return false;
  const near = (u: number, v: number) => Math.abs(u - v) <= TOLERANCE;
  const key = (n: Node) => `${n.c}#${n.id ?? ''}`;
  const left = new Map<string, Node[]>();
  for (const q of y) left.set(key(q), [...(left.get(key(q)) ?? []), q]);
  return x.every((p) => {
    const same = left.get(key(p));
    const i =
      same?.findIndex(
        (q) =>
          near(p.b[1], q.b[1]) &&
          near(p.b[3], q.b[3]) &&
          (plainText(p) || (near(p.b[0], q.b[0]) && near(p.b[2], q.b[2]))),
      ) ?? -1;
    if (!same || i < 0) return false;
    same.splice(i, 1);
    return true;
  });
}

/** A scroll bar's value: a percentage as the system's language writes it ("0%", "%0", "0 %", "٪٠"). */
const PERCENT = /^(?:[%٪％]\s*\p{Nd}+|\p{Nd}+\s*[%٪％])$/u;
const percentage = (s: string | undefined) => !!s && PERCENT.test(s.trim());

/** A scroll view's bars: told by their shape and value (RunnerCore's `scrollIndicators`). */
export function scrollIndicators(nodes: Node[]): number[] {
  const named = nodes.map(() => false);
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = must(nodes[i], 'a node');
    if ((n.id !== undefined || n.d !== undefined || named[i]) && n.p >= 0 && n.p < i)
      named[n.p] = true;
  }
  const inScroller = (i: number): boolean => {
    const p = must(nodes[i], 'a node').p;
    return p >= 0 && p < i && (SCROLLERS.has(must(nodes[p], 'a parent').c) || inScroller(p));
  };
  return nodes.flatMap((n, i) => {
    if (n.c !== 'Other' || n.id !== undefined || named[i] || n.p < 0) return [];
    const w = n.b[2] - n.b[0];
    const h = n.b[3] - n.b[1];
    if (percentage(n.t) && ((w > 0 && w <= 40) || (h > 0 && h <= 40)) && inScroller(i)) return [i];
    const p = must(nodes[n.p], 'a parent');
    if (!SCROLLERS.has(p.c)) return [];
    const pw = p.b[2] - p.b[0];
    const ph = p.b[3] - p.b[1];
    const vertical = w > 0 && w <= 40 && h * 2 >= ph && Math.abs(p.b[2] - n.b[2]) <= 40;
    const horizontal = h > 0 && h <= 40 && w * 2 >= pw && Math.abs(p.b[3] - n.b[3]) <= 40;
    return vertical || horizontal ? [i] : [];
  });
}

/** A toolbar as large as the screen is the system's container, no bar (RunnerCore's `containerBars`). */
export const containerBars = (nodes: Node[], screen: { w: number; h: number }): number[] =>
  nodes.flatMap((n, i) =>
    n.c === 'Toolbar' && n.b[2] - n.b[0] >= screen.w && n.b[3] - n.b[1] >= screen.h ? [i] : [],
  );

const nonEmpty = (s: string | undefined) => (s ? s : undefined);

/** One node, as the runner builds it from XCUI's snapshot (`Device.node`). */
function toNode(raw: RawAx, parent: number, screen: { w: number; h: number }): Node {
  const [x = 0, y = 0, w = 0, h = 0] = raw.f ?? [];
  const b = [Math.round(x), Math.round(y), Math.round(x + w), Math.round(y + h)] as Node['b'];
  const a = raw.a ?? 0;
  const c = SERVER_TYPES[a] ?? TYPES[a] ?? `Type${a}`;
  const traits = BigInt(raw.t ?? '0');
  const value =
    raw.v === undefined ? undefined : raw.v === true ? '1' : raw.v === false ? '0' : String(raw.v);
  let f = 0;
  if (w > 0 && h > 0 && x < screen.w && y < screen.h && x + w > 0 && y + h > 0) f |= F.visible;
  if (CLICKABLE.has(c)) f |= F.clickable;
  // a text view takes typing only where it says so, as one that only shows its words is a text view too
  const editable =
    EDITABLE.has(c) && (c !== 'TextView' || (traits & (TRAIT_TEXT_ENTRY | TRAIT_EDITING)) !== 0n);
  if (editable) f |= F.editable | F.focusable;
  if (raw.n || (editable && traits & TRAIT_EDITING)) f |= F.focused;
  if (!(traits & TRAIT_NOT_ENABLED)) f |= F.enabled;
  if (traits & TRAIT_SELECTED) f |= F.selected;
  if (SCROLLABLE.has(c)) f |= F.scrollable;
  if (c === 'SecureTextField') f |= F.password;
  if (CHECKABLE.has(c)) {
    f |= F.checkable;
    if (value === '1') f |= F.checked;
  }
  const hint = nonEmpty(raw.h);
  const text = value === hint ? undefined : nonEmpty(value);
  // the app itself is the screen, not an element of it
  const label = c === 'Application' ? undefined : nonEmpty(raw.l);
  const id = nonEmpty(raw.i);
  return {
    p: parent,
    w: 0,
    c,
    b,
    f,
    ...(id !== undefined && { id }),
    ...(text !== undefined && { t: text }),
    ...(label !== undefined && { d: label }),
    ...(hint !== undefined && { h: hint }),
  };
}

/** A system alert's words and buttons, at their centres: what a link's "Open in …?" needs to be answered. */
export type Prompt = { words: string[]; buttons: { label: string; x: number; y: number }[] };

export type Refusal = { refused: string; prompt?: Prompt };

function promptOf(raw: RawAx, screen: { w: number; h: number }): Prompt {
  const prompt: Prompt = { words: [], buttons: [] };
  const queue = [raw];
  for (const r of queue) {
    const n = toNode(r, -1, screen);
    const label = n.d ?? n.t;
    if (n.c === 'Button' && label)
      prompt.buttons.push({ label, x: (n.b[0] + n.b[2]) / 2, y: (n.b[1] + n.b[3]) / 2 });
    else if (n.c === 'StaticText' && label) prompt.words.push(label);
    queue.push(...(r.k ?? []));
  }
  return prompt;
}

export type DirectRead = {
  tree: Tree;
  busy: boolean;
  copies: boolean;
  /** The home screen read past a widget: what the widget holds only the runner can read. */
  partial?: boolean;
};

const copyKey = (n: Node) => `${n.c}#${n.id ?? ''}@${n.b.join(',')}`;

/**
 * What the runner decided about a screen's repeated controls, seen in its read of the same screen: the
 * copies it left out as out of reach, by their place among the nodes. Undefined when the reads are not of the same
 * screen.
 */
export function learnCopies(direct: Tree, runner: Tree): Set<number> | undefined {
  if (direct.nodes.length !== runner.nodes.length) return undefined;
  const hidden = new Set<number>();
  for (let i = 0; i < direct.nodes.length; i++) {
    const a = must(direct.nodes[i], 'a node');
    const b = must(runner.nodes[i], 'a node');
    if (a.c !== b.c || a.id !== b.id) return undefined;
    if ((a.f & F.visible) !== 0 && (b.f & F.visible) === 0) hidden.add(i);
  }
  return hidden;
}

/** The tree with those copies left out, as the runner's would have them. */
export function withoutCopies(t: Tree, hidden: Set<number>): Tree {
  if (!hidden.size) return t;
  const nodes = t.nodes.map((n, i) => (hidden.has(i) ? { ...n, f: n.f & ~F.visible } : n));
  return { ...t, nodes, hash: layoutHash(nodes) };
}

/**
 * The helper's tree in the runner's shape: nodes breadth first, flags as XCUI gives them, so refs and
 * diffs do not depend on who read. Refused when it would not say the same as the runner: content of
 * another process on screen, as a web view's page is from the moment the view shows (but for a widget on the home screen, which is `partial`), or an alert. `copies`: a control found twice at different places, and only XCUI
 * can tell which one a tap reaches (`learnCopies`).
 */
export function toTree(
  raw: RawAx,
  bundle: string,
  screen: { w: number; h: number },
  elapsedMs: number,
): DirectRead | Refusal {
  const nodes: Node[] = [];
  const queue: [RawAx, number][] = [[raw, -1]];
  let busy = false;
  let truncated = false;
  let partial = false;
  // what each node adds to the queue is walked too
  for (const [r, parent] of queue) {
    const n = toNode(r, parent, screen);
    // a web view's page is another process's, which joins its tree seconds after the view shows (2 to 3 s, iOS 27.2)
    if ((r.r || n.c === 'WebView') && (n.f & F.visible) !== 0) {
      // what fills the screen is what it shows, as Spotlight does; a widget beside the icons is no reason for a runner
      const [, , w = 0, h = 0] = r.f ?? [];
      if (bundle !== HOME_SCREEN_APP || w * h >= (screen.w * screen.h) / 2)
        return { refused: 'remote-content' };
      partial = true;
    }
    // XCUI makes an Alert of it and leaves out what it covers; the settle has to see it as one
    if (r.e?.includes('AlertController')) return { refused: 'alert', prompt: promptOf(r, screen) };
    if (n.c === 'ActivityIndicator' && (n.f & F.visible) !== 0) busy = true;
    if (r.cut) truncated = true;
    const index = nodes.push(n) - 1;
    for (const k of r.k ?? []) queue.push([k, index]);
  }
  for (const i of [...scrollIndicators(nodes), ...containerBars(nodes, screen)])
    must(nodes[i], 'a node').f &= ~F.visible;
  const places = new Map<string, string[]>();
  for (const n of nodes)
    if (n.id !== undefined && (n.f & F.visible) !== 0) {
      const key = `${n.c}#${n.id}`;
      places.set(key, [...(places.get(key) ?? []), n.b.join()]);
    }
  return {
    busy,
    ...(partial && { partial }),
    // at one place a touch has nothing to choose; an id repeated more is a list's rows; and on the home screen a
    // widget and its app's icon are two things to tap, each opening the app
    copies:
      bundle !== HOME_SCREEN_APP &&
      [...places.values()].some(
        (at) => (at.length === 2 || at.length === 3) && new Set(at).size > 1,
      ),
    tree: {
      windows: [
        {
          type: 1,
          pkg: bundle,
          layer: 0,
          b: nodes[0]?.b ?? [0, 0, 0, 0],
          active: true,
          focused: true,
        },
      ],
      nodes,
      truncated,
      elapsedMs,
      hash: layoutHash(nodes),
    },
  };
}

/** Does the helper's read say what the runner's says? Layout and names of everything shown. */
export function sameTree(a: Tree, b: Tree): boolean {
  if (!sameLayout(a.nodes, b.nodes)) return false;
  const x = a.nodes.filter(shown);
  const y = b.nodes.filter(shown);
  // a clock or a counter on screen moves between the two reads
  const off = x.filter((n, i) => {
    const m = must(y[i], 'a node');
    return n.d !== m.d || n.t !== m.t;
  }).length;
  return off <= x.length * 0.2;
}

/**
 * What sticks out over the side of the screen and has a name: during a push the old page does, drawn part
 * way out, with no change in the tree until it goes (the app's own animation reports say nothing of it).
 */
export function stickingOut(nodes: Node[], width: number): Set<string> {
  return new Set(
    nodes
      // over one side only: what spans the whole screen (a dimming overlay) is not on its way anywhere
      .filter((n) => shown(n) && !!(n.id ?? n.d ?? n.t) && n.b[0] < 0 !== n.b[2] > width)
      .map(copyKey),
  );
}

/**
 * The page a push is leaving, still read beside the new one: the old page's own elements a third of the screen to the
 * left of where they stood, at the same height and size. A SwiftUI push at load 17 was read so with the new page in
 * place, nothing over the side, and the old page left the tree after.
 */
export function leftBehind(before: Node[], now: Node[], width: number): boolean {
  const named = (n: Node) => shown(n) && !!(n.id ?? n.d ?? n.t);
  const name = (n: Node) => `${n.c}#${n.id ?? ''}#${n.d ?? n.t ?? ''}`;
  const was = before.filter(named);
  return now.filter(named).some((n) =>
    was.some((p) => {
      const aside = (p.b[0] - n.b[0]) / width;
      return (
        name(p) === name(n) &&
        Math.abs(p.b[1] - n.b[1]) <= 2 &&
        Math.abs(p.b[2] - p.b[0] - (n.b[2] - n.b[0])) <= 2 &&
        aside >= 0.2 &&
        aside <= 0.45
      );
    }),
  );
}

/**
 * A popover on its way out (RunnerCore's `popoverClosing`): the surround a tap outside it closes it by, gone, and the
 * popover drawn on, as a menu of NetNewsWire's stays a second after its item's touch, iOS 27.2: what the item does
 * comes once it has gone.
 */
export function popoverClosing(before: Node[], now: Node[]): boolean {
  return surrounded(before) && !surrounded(now) && now.some((n) => n.c === 'Popover' && shown(n));
}

/** A popover's surround is shown (RunnerCore's `surrounded`): a tap outside the popover is on it, and closes it. */
export const surrounded = (nodes: Node[]) => nodes.some((n) => n.id === DISMISS_REGION && shown(n));

/** At most so many named in a web view: its page is yet to come, or a placeholder stands in its place. */
const PAGE_TO_COME = 2;

/**
 * A web view a touch brought up whose page has yet to come (RunnerCore's `pageToCome`): none was shown before, and it names
 * next to nothing now, as NetNewsWire's "No selection" a second before the article (4 of 6 first articles, iOS 27.2),
 * or a page the tree has not joined yet.
 */
export function pageToCome(before: Node[], now: Node[]): boolean {
  const web = (n: Node) => n.c === 'WebView' && shown(n);
  const at = now.findIndex(web);
  if (at < 0 || before.some(web)) return false;
  const inWeb = (i: number): boolean => {
    const p = must(now[i], 'a node').p;
    return p === at || (p > at && p < i && inWeb(p));
  };
  return (
    now.filter((n, i) => i > at && shown(n) && !!(n.d ?? n.t) && inWeb(i)).length <= PAGE_TO_COME
  );
}

/** A point on the keyboard: another process may draw it, and its touches are not the app's to report. */
export function onKeyboard(nodes: Node[], x: number, y: number): boolean {
  return nodes.some(
    (n) =>
      (n.c === 'Keyboard' || n.c === 'Key') &&
      shown(n) &&
      x >= n.b[0] &&
      x < n.b[2] &&
      y >= n.b[1] &&
      y < n.b[3],
  );
}

export { actionable, hasAlert } from '@appdyno/core';
