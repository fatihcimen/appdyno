import type { UiElement } from './elements.js';
import { must } from '../must.js';
import { screenElements, type ScreenElement } from './model.js';
import type { ScreenOptions } from './port.js';

/** FNV-1a of `text` in base36, always 7 characters (the 32-bit range): the long form of a ref. */
export function refHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36).padStart(7, '0');
}
/** The short form: the hash's last 4 characters (its low digits spread evenly). */
const short = (text: string) => refHash(text).slice(-4);

/** A count, a price or a time: it says nothing of what stands beside it, and changes by itself. */
const isFigure = (text: string) => !/\p{L}/u.test(text);

const ownText = (e: UiElement) => (e.label || e.text || '').trim();
/** On the screen to be seen: a hidden element, or one of no size, names nothing beside it. */
const shown = (e: UiElement) =>
  e.visible !== false && !!e.rect && e.rect.width > 0 && e.rect.height > 0;

/**
 * What tells element `i` apart from identical ones: the nearest ancestor's text that only it and what it holds say
 * (a product card's name for its "Ekle" button; a row may say its name twice, as itself and in a text inside), else
 * the nearest unique text on its row, else none. Never a position: a scroll moves it, the card's name stays. And never
 * the words of another's row: where its own row's words are hidden, as a first row's under a status bar the app draws
 * behind, the next row's words are the next row's control's, and it has none. A figure names it only where none of its
 * likes stands with it: a carousel's "7/11" beside all of a home's cards told none apart, and their refs changed with
 * each page it turned to by itself.
 */
function contextOf(
  elements: UiElement[],
  i: number,
  unique: Set<string>,
  children: Map<number, number[]>,
  said: Map<string, number[]>,
): string | undefined {
  const at = (n: number) => must(elements[n], `element ${n}`);
  const self = ownText(at(i));
  const below = (n: number): number[] => (children.get(n) ?? []).flatMap((c) => [c, ...below(c)]);
  // a field's placeholder, else its label: its label may be what was typed, as a search field's on iOS
  const named = at(i).editable ? (at(i).placeholder || at(i).label)?.trim() : undefined;
  // its likes, which a text may belong to in its place: the same kind of element with the same id and words
  const twins = elements.flatMap((e, n) =>
    n !== i &&
    shown(e) &&
    e.type === at(i).type &&
    e.identifier === at(i).identifier &&
    ownText(e) === self
      ? [n]
      : [],
  );
  const above = (n: number) => {
    const all = new Set<number>();
    for (let a: number | undefined = n; a !== undefined && !all.has(a); a = at(a).parent)
      all.add(a);
    return all;
  };
  const mine = above(i);
  const theirs = new Set(twins.flatMap((t) => [...above(t)]));
  const onRow = (text: number, control: number) => {
    const [t, c] = [at(text).rect, at(control).rect];
    return (
      !!t && !!c && Math.abs(t.y + t.height / 2 - (c.y + c.height / 2)) <= Math.max(c.height, 20)
    );
  };
  /**
   * Whether a text is a like's and not this element's: held with a like by what does not hold this element, as the
   * words of another row, or, where what first holds them both holds its likes too, as a list whose rows hold nothing
   * of their own, on a like's line and not on this one's.
   */
  const foreign = (n: number) => {
    let a: number | undefined = n;
    for (; a !== undefined && !mine.has(a); a = at(a).parent) if (theirs.has(a)) return true;
    return a !== undefined && theirs.has(a) && !onRow(n, i) && twins.some((t) => onRow(n, t));
  };
  for (let p = at(i).parent; p !== undefined; p = at(p).parent) {
    // the screen's root holds every text: no context of a card
    if (at(p).parent === undefined) break;
    // what a field holds is typed, and a field's ref must not change with another's
    const held = new Set([p, ...below(p)]);
    // what holds another field says the same of both: a field's own name tells it apart
    if (named && [...held].some((n) => n !== i && at(n).editable)) return named;
    const alone = !twins.some((t) => held.has(t));
    const texts = [...held]
      .filter((n) => !at(n).editable && shown(at(n)) && !foreign(n))
      .map((n) => ownText(at(n)))
      .filter((t) => t && t !== self && (said.get(t) ?? []).every((n) => held.has(n)))
      .filter((t) => alone || !isFigure(t));
    // a name rather than a price or a count: those change on the same card
    const text = texts.find((t) => !/\d/.test(t)) ?? texts[0];
    if (text) return text;
  }
  const r = at(i).rect;
  if (!r) return undefined;
  const cy = r.y + r.height / 2;
  const row = elements
    .flatMap((e, n) =>
      e.rect &&
      shown(e) &&
      ownText(e) &&
      ownText(e) !== self &&
      unique.has(ownText(e)) &&
      !(isFigure(ownText(e)) && twins.some((t) => onRow(n, t))) &&
      !foreign(n)
        ? [{ e, rect: e.rect }]
        : [],
    )
    .filter(({ rect }) => Math.abs(rect.y + rect.height / 2 - cy) <= Math.max(r.height, 20))
    .sort((a, b) => Math.abs(a.rect.x - r.x) - Math.abs(b.rect.x - r.x))[0];
  return row ? ownText(row.e) : undefined;
}

/**
 * The tree with stable refs in place of positional ones, so a ref read before an action names the same
 * element after it. A ref is `@` and 4 characters of a hash of what the element is: its role and id when
 * the id is unique on the screen (a price may change under it), else role, id and label, else role and
 * label; an element without either, or one of several identical ones, adds the text that tells it apart
 * (its card's name), so a scroll keeps the ref on the same product and a changed card is a new ref.
 * Identities that still repeat get `-2`, `-3` in tree order; two identities with the same 4 characters
 * both take the 7-character form. Elements the app's screen does not show keep no ref.
 */
export const withStableRefs = (elements: UiElement[], opts: ScreenOptions): UiElement[] =>
  stableRefs(elements, opts).elements;

/**
 * The tree with stable refs, as `withStableRefs` gives it, and `all`, every element with a ref as `screenElements` lists
 * it with `all`, under its stable ref: what a read that needs it takes at no second walk.
 */
export function stableRefs(
  elements: UiElement[],
  opts: ScreenOptions,
): { elements: UiElement[]; all: () => ScreenElement[] } {
  const list = screenElements(elements, opts, true);
  const index = new Map(elements.map((e, i) => [e.ref, i]));
  const children = new Map<number, number[]>();
  elements.forEach((e, i) => {
    if (e.parent !== undefined) children.set(e.parent, [...(children.get(e.parent) ?? []), i]);
  });
  const count = <T>(xs: T[]) => {
    const m = new Map<T, number>();
    for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
    return m;
  };
  const texts = count(
    elements
      .filter((e) => e.rect)
      .map(ownText)
      .filter(Boolean),
  );
  const unique = new Set([...texts].filter(([, n]) => n === 1).map(([t]) => t));
  const said = new Map<string, number[]>();
  elements.forEach((e, n) => {
    if (e.rect && ownText(e)) said.set(ownText(e), [...(said.get(ownText(e)) ?? []), n]);
  });
  const idCount = count(list.flatMap((e) => (e.id ? [e.id] : [])));
  // a field's words are what is typed in it, or a placeholder that may come later: it is named by what is around it
  const field = (e: ScreenElement) => e.role === 'textField';
  const based = list.map((e) => ({
    e,
    base:
      e.id && idCount.get(e.id) === 1
        ? `${e.role}#${e.id}`
        : e.id
          ? `${e.role}#${e.id}"${e.label}"`
          : e.label && !field(e)
            ? `${e.role}"${e.label}"`
            : `${e.role}@`,
  }));
  const repeated = count(based.map(({ base }) => base));
  const keyed = based.map(({ e, base }) => {
    const context =
      (repeated.get(base) ?? 0) > 1 || base.endsWith('@')
        ? contextOf(elements, must(index.get(e.ref), e.ref), unique, children, said)
        : undefined;
    // no context: a nameless element falls back to its path or position name
    const key =
      context !== undefined ? `${base}|${context}` : base.endsWith('@') ? `${base}${e.name}` : base;
    return { e, key, context };
  });
  const shortOwners = new Map<string, Set<string>>();
  for (const { key } of keyed)
    shortOwners.set(short(key), (shortOwners.get(short(key)) ?? new Set()).add(key));
  const seen = new Map<string, number>();
  const byOld = new Map<string, { ref: string; context?: string }>();
  for (const { e, key, context } of keyed) {
    const nth = (seen.get(key) ?? 0) + 1;
    seen.set(key, nth);
    const id = (shortOwners.get(short(key))?.size ?? 0) > 1 ? refHash(key) : short(key);
    byOld.set(e.ref, {
      ref: `@${id}${nth > 1 ? `-${nth}` : ''}`,
      ...(context !== undefined && { context }),
    });
  }
  return {
    elements: elements.map(({ ref, refContext: _old, ...el }) => {
      const stable = ref ? byOld.get(ref) : undefined;
      return stable
        ? { ...el, ref: stable.ref, ...(stable.context && { refContext: stable.context }) }
        : el;
    }),
    all: () => list.map((e) => ({ ...e, ref: byOld.get(e.ref)?.ref ?? e.ref })),
  };
}
