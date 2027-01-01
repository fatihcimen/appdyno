import { must } from '../must.js';
import { asName, elementLine, onLine, quoted, screenHeader } from './diff.js';
import type { Rect } from './elements.js';
import { cutContext, shownLabel, type ScreenElement } from './model.js';
import type { Paragraph, Prose } from './prose.js';

/** Fewer rows than this save nothing over the line their header takes. */
const MIN_RUN = 3;

/** How much of a long text, cut short in the row and in what it holds, tells that they are the same. */
const MIN_OVERLAP = 12;

const within = (a: Rect, b: Rect) =>
  a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;

const uncut = (s: string) => (s.endsWith('…') ? s.slice(0, -1) : s);

const wordEdge = (c: string | undefined) => !c || !/[\p{L}\p{N}]/u.test(c);

/**
 * `label` holds `part` as whole words, whatever their case: "On" is no part of "Online", and the icon "home" is part of
 * the tab "Home". A long text is cut short in both, so then what the row has left of it must be how the part starts.
 */
function holds(whole: string, of: string) {
  const label = whole.toLowerCase();
  const part = of.toLowerCase();
  const row = uncut(label);
  const own = uncut(part);
  // a row cut short before the end of a part it holds has only how that part starts
  const cut = own !== part || (row !== label && !row.includes(own));
  const at = row.indexOf(cut ? own.slice(0, MIN_OVERLAP) : own);
  // an edge counts only where a letter runs on into another: "[" is a part of "[b]"
  if (at < 0 || !(wordEdge(own[0]) || wordEdge(row[at - 1]))) return false;
  return cut
    ? own.startsWith(row.slice(at))
    : wordEdge(own.at(-1)) || wordEdge(label[at + own.length]);
}

/** A row named twice over ("General General") is said once. */
function once(label: string) {
  const middle = (label.length - 1) / 2;
  return label[middle] === ' ' && label.slice(0, middle) === label.slice(middle + 1)
    ? label.slice(0, middle)
    : label;
}

const clickable = (e: ScreenElement) => e.flags.includes('clickable');

/**
 * What says nothing the row does not: a plain element whose text its label holds, a control of the same
 * name at the same place, where a touch on one is a touch on the other (of a row and its toggle, the row), what the
 * app gives twice at one place,
 * and a plain element named by the words of a plain one inside it, which says them where they are.
 * A control elsewhere in the row stays: it may do something else than the row.
 */
export function insideRows(list: ScreenElement[]): Set<ScreenElement> {
  const around = holders(list);
  const parts = toggleParts(list);
  // a selected tab that takes no touch says its words as one that does
  const rows = list.filter(
    (e) =>
      e.label &&
      (clickable(e) || e.role === 'textField' || e.flags.includes('selected')) &&
      !around.has(e),
  );
  // a web page's words are plain as any: a link's own text is the link's
  const flagsOf = (e: ScreenElement) => e.flags.filter((f) => f !== 'web').join();
  const plain = (e: ScreenElement) =>
    (e.role === 'text' || e.role === 'image') && flagsOf(e) === '';
  // a twin takes the same box: a box around a text at its centre, with its words, is said by that text
  const sameAs = (e: ScreenElement, r: ScreenElement) =>
    r.x === e.x &&
    r.y === e.y &&
    once(r.label) === once(e.label) &&
    !toggleOver(e, r) &&
    (flagsOf(e) === 'clickable'
      ? clickable(r)
      : r.role === e.role &&
        r.flags.join() === e.flags.join() &&
        within(e.rect, r.rect) &&
        within(r.rect, e.rect));
  // a row and its toggle given as two at one place (a Flutter switch tile) are said by the toggle, which has the state
  const toggleOver = (t: ScreenElement, r: ScreenElement) =>
    TOGGLES.has(t.role) && !TOGGLES.has(r.role);
  const saidByToggle = (e: ScreenElement) =>
    flagsOf(e) === 'clickable' &&
    list.some(
      (t) => toggleOver(t, e) && t.x === e.x && t.y === e.y && once(t.label) === once(e.label),
    );
  // a control of a cell's words, or of the words they begin with, over its middle takes the cell's touch, as iOS 27's
  // Settings gives a button in each row, a point off the cell, and a SwiftUI row a button over all of it beside its icon:
  // the cell says it, though it joins its texts with a space more
  const bare = (s: string) => once(s).replace(/\s+/g, '');
  const spaced = (s: string) => once(uncut(s)).replace(/\s+/g, ' ');
  // the cell's words begin with the control's, up to a word's edge: "Add" does not begin "Address book"
  const begins = (cell: string, control: string) => {
    const [c, e] = [spaced(cell), spaced(control)];
    return c.startsWith(e) && wordEdge(c[e.length]);
  };
  const over = (e: ScreenElement, c: ScreenElement) =>
    c.x >= e.rect.x &&
    c.x <= e.rect.x + e.rect.width &&
    c.y >= e.rect.y &&
    c.y <= e.rect.y + e.rect.height;
  const inCell = (e: ScreenElement) =>
    clickable(e) &&
    e.role !== 'cell' &&
    !TOGGLES.has(e.role) &&
    list.some(
      (c) =>
        c.role === 'cell' &&
        clickable(c) &&
        (bare(c.label) === bare(e.label) || begins(c.label, e.label)) &&
        over(e, c) &&
        over(c, e),
    );
  const area = (e: ScreenElement) => e.rect.width * e.rect.height;
  // an alert is named by its title
  const namedByInner = (e: ScreenElement) =>
    list.some(
      (t) => t.label === e.label && plain(t) && area(t) < area(e) && within(t.rect, e.rect),
    );
  return new Set(
    list.filter(
      (e, i) =>
        around.has(e) ||
        parts.has(e) ||
        (e.label && (saidByToggle(e) || inCell(e))) ||
        (e.label &&
          ((plain(e) &&
            (rows.some((r) => within(e.rect, r.rect) && holds(r.label, e.label)) ||
              namedByInner(e))) ||
            list.slice(0, i).some((r) => sameAs(e, r)))),
    ),
  );
}

const TOGGLES = new Set(['switch', 'checkbox']);

/** What a toggle's cell says besides its words: its state as a number, or nothing. */
export const STATE_ONLY = /^\s*(?:\d+\s*)?$/;

/**
 * What a named toggle says of its row, as SwiftUI gives one Toggle as four: the switch inside it that a touch on it goes
 * to (an iOS 26 switch stands 2 past the row), a control of its words inside it, and the cell around it named by its
 * words and its state, as "Bold Text 0".
 */
function toggleParts(list: ScreenElement[]): Set<ScreenElement> {
  const area = (e: ScreenElement) => e.rect.width * e.rect.height;
  const centred = (e: ScreenElement, r: ScreenElement) =>
    e.x >= r.rect.x &&
    e.x <= r.rect.x + r.rect.width &&
    e.y >= r.rect.y &&
    e.y <= r.rect.y + r.rect.height;
  const out = new Set<ScreenElement>();
  for (const t of list.filter((e) => TOGGLES.has(e.role) && e.label)) {
    const inner = list.filter((e) => e !== t && centred(e, t) && area(e) * 2 <= area(t));
    const own = inner.filter((e) => e.role === t.role);
    // its words as a control of their own are its label where it holds its own switch: elsewhere they may do more
    for (const e of own.length ? inner : [])
      if (e.role === t.role || (clickable(e) && once(e.label) === once(t.label))) out.add(e);
    // the cell around it, or on its very box as a SwiftUI Form's row is, named by its words and its state
    for (const c of list)
      if (c.role === 'cell' && area(t) <= area(c) && within(t.rect, c.rect))
        if (holds(c.label, t.label) && STATE_ONLY.test(uncut(c.label).replace(t.label, '')))
          out.add(c);
  }
  return out;
}

/**
 * What only holds what is listed, and says nothing of its own: an element with an id and no words around listed ones,
 * as a view controller's view; a text named by nothing but the words of what it holds, as a grid by its pictures; and
 * a panel that takes a touch, named so around controls of its own, where a touch on its middle is one of theirs.
 */
function holders(list: ScreenElement[]): Set<ScreenElement> {
  const area = (e: ScreenElement) => e.rect.width * e.rect.height;
  const words = (e: ScreenElement) => e.whole ?? e.label;
  return new Set(
    list.filter((e) => {
      const held = list.filter(
        (o) => o !== e && o.label && area(o) < area(e) && within(o.rect, e.rect),
      );
      if (!e.label) return e.role === 'other' && !!e.id && !clickable(e) && held.length > 0;
      const panel = e.role === 'tappable' && held.filter(clickable).length >= 2;
      const text = e.role === 'text' && !clickable(e) && held.length >= 2;
      if (!panel && !text) return false;
      // the longest first: a short name may be a part of a long one
      const rest = held
        .map(words)
        .sort((a, b) => b.length - a.length)
        .reduce((left, w) => left.replaceAll(uncut(w), ''), uncut(words(e)));
      return !/[\p{L}\p{N}]/u.test(rest);
    }),
  );
}

/** An element with an id and no words, that says of itself neither what it is nor that it takes a touch. */
const nameless = (e: ScreenElement) =>
  e.role === 'other' && !e.label && !!e.id && e.flags.length === 0 && !e.loading;

/** The boxes round one icon, as a React Native app's three: one touch for all, said by the one that holds the others. */
function wrapped(list: ScreenElement[]): ScreenElement[] {
  const parts = list.filter(nameless);
  return parts.filter((e, i) =>
    parts.some(
      (o, k) =>
        o !== e &&
        o.x === e.x &&
        o.y === e.y &&
        within(e.rect, o.rect) &&
        // of two of one box the first, which holds the other
        (k < i || !within(o.rect, e.rect)),
    ),
  );
}

const alike = (a: ScreenElement, b: ScreenElement) =>
  !!b.label &&
  a.role === b.role &&
  a.x === b.x &&
  a.flags.join() === b.flags.join() &&
  // a field that holds something says it on a line of its own
  !a.value &&
  !b.value;

/**
 * The screen as an answer says it: what repeats is folded, and only in this text. The list itself stays
 * whole, so `read_screen` with a selector, selectors, refs, diffs and flows still reach every element.
 */
export function renderFolded(
  list: ScreenElement[],
  clean: (s: string) => string = (s) => s,
  { paragraphs, held, order = [] }: Prose = { paragraphs: [], held: [] },
): string {
  const say = (s: string) => once(clean(s));
  // a paragraph is said where the list first has one of what it says
  const said = new Set([...held, ...paragraphs.flatMap((p) => p.members)]);
  const lead = new Map<ScreenElement, Paragraph>();
  for (const p of paragraphs) {
    const first = list.find((e) => p.members.includes(e.ref));
    if (first) lead.set(first, p);
  }
  const unsaid = list.filter((e) => !said.has(e.ref));
  const inside = new Set([...insideRows(unsaid), ...wrapped(unsaid)]);
  // placeholders a screen draws while its words load are said as how many they are
  const loading = list.filter((e) => e.loading).length;
  const listed = list.filter(
    (e) => lead.has(e) || (!said.has(e.ref) && !inside.has(e) && !e.loading),
  );
  // a page's lines in the order the page has them, each in a place a line of the page had: a heading before the
  // paragraph it heads, which the list's breadth-first order puts after it
  const rank = new Map(order.map((ref, k) => [ref, k] as const));
  const rankOf = (e: ScreenElement) => rank.get(lead.get(e)?.members[0] ?? e.ref);
  const page = listed
    .filter((e) => rankOf(e) !== undefined)
    .sort((a, b) => must(rankOf(a), 'a rank') - must(rankOf(b), 'a rank'));
  let next = 0;
  const rows = listed.map((e) => (rankOf(e) === undefined ? e : must(page[next++], 'a page line')));
  const folded = list.length - rows.length - loading + lead.size;
  const named = (e: Pick<ScreenElement, 'role' | 'label'>) => `${e.role} ${e.label}`;
  // a context tells apart what is shown together, and needs few words for that; a nameless element has
  // nothing else to go by. Redacted before it is cut, or part of a secret would stay
  const twins = (e: ScreenElement) => rows.filter((o) => named(o) === named(e));
  // like names with nothing around to tell them apart still differ by the ids the app gave them
  const context = (e: ScreenElement) =>
    e.refContext && (!e.label || twins(e).length > 1)
      ? cutContext(clean(e.refContext))
      : e.label && e.id && !e.refContext && new Set(twins(e).map((o) => o.id)).size > 1
        ? `id=${asName(clean(e.id))}`
        : undefined;
  const line = ({ refContext: _, ...bare }: ScreenElement, told: string | undefined) =>
    elementLine(told ? { ...bare, refContext: told } : bare, say);
  const lines = [
    `${screenHeader(list.length)}${folded ? `; ${folded} folded in, by selector` : ''}${lead.size ? `; ${PARAGRAPH_HEAD}` : ''}`,
    ...(loading
      ? [`${loading} placeholders (loading): their words are not drawn yet; read again`]
      : []),
  ];
  const byRef = new Map(list.map((e) => [e.ref, e] as const));
  const sameId = (e: ScreenElement) => rows.filter((o) => nameless(o) && o.id === e.id);
  for (let i = 0, end: number; i < rows.length; i = end) {
    const first = must(rows[i], 'a row');
    end = i + 1;
    const repeated = nameless(first) ? sameId(first) : [];
    if (repeated.length >= MIN_RUN) {
      const places = repeated.map((e) => `${e.ref} ${e.x},${e.y}`);
      if (repeated[0] === first)
        lines.push(`other "" id=${asName(clean(first.id ?? ''))}: ${places.join('; ')}`);
      continue;
    }
    const p = lead.get(first);
    if (p) {
      lines.push(paragraphLine(p, byRef, clean));
      continue;
    }
    while (
      first.label &&
      end < rows.length &&
      !lead.has(must(rows[end], 'a row')) &&
      alike(first, must(rows[end], 'a row'))
    )
      end++;
    const run = rows.slice(i, end);
    // rows of one context say nothing by it; rows it alone tells apart each keep theirs, in a column of its own
    const told = run.map((e) => context(e));
    const apart = new Set(told).size > 1;
    if (run.length < MIN_RUN) lines.push(...run.map((e, k) => line(e, told[k])));
    else
      lines.push(
        `${[asName(first.role), `x=${first.x}`, ...first.flags].join(' ')}: ref "label" y${apart ? ' — context' : ''}`,
        ...run.map(
          (e, k) =>
            `${e.ref} ${quoted(once(shownLabel(e, clean)))} ${e.y}${apart && told[k] ? ` — ${onLine(told[k])}` : ''}`,
        ),
      );
  }
  return lines.join('\n');
}

/** How the first line says a paragraph's line. */
const PARAGRAPH_HEAD = 'p x,y "words" ref "link": a web paragraph';

/**
 * A paragraph as its line: where it stands, its texts quoted whole in runs, each link by its ref and its words outside
 * them, so a page's words can make up no ref. Each run is hidden of secrets whole, as a label is.
 */
function paragraphLine(
  p: Paragraph,
  byRef: Map<string, ScreenElement>,
  clean: (s: string) => string,
): string {
  const words = p.words.flatMap((w) => {
    const e = byRef.get(w.ref);
    return e ? [{ e, space: w.space }] : [];
  });
  const left = Math.min(...words.map(({ e }) => e.rect.x));
  const top = Math.min(...words.map(({ e }) => e.rect.y));
  const right = Math.max(...words.map(({ e }) => e.rect.x + e.rect.width));
  const bottom = Math.max(...words.map(({ e }) => e.rect.y + e.rect.height));
  const parts: string[] = [];
  let text = '';
  const close = () => {
    if (text) parts.push(quoted(clean(text)));
    text = '';
  };
  for (const { e, space } of words) {
    const all = e.whole ?? e.label;
    if (e.flags.includes('clickable')) {
      close();
      parts.push(`${e.ref} ${quoted(clean(all))}`);
    } else text += `${text && space ? ' ' : ''}${all}`;
  }
  close();
  return `p ${Math.round((left + right) / 2)},${Math.round((top + bottom) / 2)} ${parts.join(' ')}`;
}
