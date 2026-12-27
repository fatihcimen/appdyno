import { must } from '../must.js';
import { parting } from './drawn.js';
import { familyOf, type UiElement } from './elements.js';
import type { ScreenElement } from './model.js';
import type { PlatformScreen } from './port.js';

/** A web page's block as one line: its texts and links in the order the page has them. */
export type Paragraph = {
  /** Each text and link by its ref, and whether a space stands before it on the page. */
  words: { ref: string; space: boolean }[];
  /** Every element the line says, its words among them: a link's own text, a wrapper around a footnote. */
  members: string[];
};

/** What a screen's web content says otherwise than an element to a line. */
export type Prose = {
  paragraphs: Paragraph[];
  /** What says nothing a line of its own would: a landmark around what it holds, a heading's own text. */
  held: string[];
  /** The page's listed elements in the order the page has them, which the list's breadth-first order is not. */
  order?: string[];
};

/** Fewer words than this are said as their own lines. */
const MIN_WORDS = 2;

/** What part a node takes in its block's line. */
type Part = 'word' | 'link' | 'note' | 'wrap' | 'none' | 'block';

/** A text that ends its line where it wraps, or one that starts a clause, takes no space there. */
const OPENS = /[-–—/([{“‘«]$/u;
const CLOSES = /^[.,;:!?)\]}%”’»]/u;
/** Two words further apart than this, in tap units, on one line, have a space between them. */
const GAP = 2;
/** A table of a page, as Chrome names one on Android. */
const TABLE = '.GridView';

/**
 * A web page read as a person reads it: the texts and links one block of the page holds, side by side in the tree, are
 * one paragraph, in the order the page has them, which the list's breadth-first order is not. A heading, a control,
 * a field and an image are lines of their own, and so is a block that holds blocks: a list is read item by item. A
 * landmark that holds what is listed, and a heading's own text, say nothing more.
 */
export function proseOf(elements: UiElement[], list: ScreenElement[], port: PlatformScreen): Prose {
  const at = new Map(elements.map((e, i) => [e.ref, i] as const));
  const listed = new Map<number, ScreenElement>();
  for (const e of list) {
    const i = at.get(e.ref);
    if (i !== undefined && e.flags.includes('web')) listed.set(i, e);
  }
  if (listed.size === 0) return { paragraphs: [], held: [] };
  const children = new Map<number, number[]>();
  elements.forEach((e, i) => {
    if (e.parent !== undefined) children.set(e.parent, [...(children.get(e.parent) ?? []), i]);
  });
  const kids = (i: number) => children.get(i) ?? [];
  const seen = (el: UiElement) => port.pageWords?.(el) ?? !!el.text?.trim();
  const { descendants } = familyOf(elements);
  const holding = new Map<number, boolean>();
  const holds = (i: number): boolean => {
    let h = holding.get(i);
    if (h === undefined) holding.set(i, (h = listed.has(i) || kids(i).some(holds)));
    return h;
  };
  const parts = new Map<number, Part>();
  const partOf = (i: number): Part => {
    let p = parts.get(i);
    if (p === undefined) parts.set(i, (p = part(i)));
    return p;
  };
  const part = (i: number): Part => {
    if (!holds(i)) return 'none';
    const e = listed.get(i);
    if (e?.role === 'heading') return 'block';
    // a link, or what takes a touch with words of its own, as Chrome gives a link: a nameless one is a control
    if (e?.flags.includes('clickable'))
      return e.role === 'link' || (e.role === 'tappable' && e.label) ? 'link' : 'block';
    if (e && e.role !== 'text') return 'block';
    // rows are read one by one, whatever link or text stands beside their table
    if (elements[i]?.type.endsWith(TABLE)) return 'block';
    // a description of what it stands over, as a title or a language: the words are the text under it
    if (e && !kids(i).some(holds)) return seen(must(elements[i], 'its element')) ? 'word' : 'note';
    return kids(i).every((k) => partOf(k) !== 'block') ? 'wrap' : 'block';
  };
  const said = (i: number) => descendants(i).filter((d) => listed.has(d));
  const paragraphs: Paragraph[] = [];
  const held: number[] = [];
  const flat = (i: number, words: number[], members: number[]) => {
    const p = partOf(i);
    if (p === 'none') return;
    if (listed.has(i)) members.push(i);
    if (p === 'word' || p === 'link') {
      words.push(i);
      members.push(...said(i));
    } else if (p === 'wrap') for (const k of kids(i)) flat(k, words, members);
  };
  const close = (run: number[]) => {
    const words: number[] = [];
    const members: number[] = [];
    for (const k of run) flat(k, words, members);
    if (words.length >= MIN_WORDS)
      paragraphs.push({ words: spaced(words, elements, listed), members: members.map(refOf) });
    // a list's mark beside its one link says nothing beside it; a landmark of words may be all that names a control
    else if (words.length > 0) held.push(...run.filter((k) => partOf(k) === 'note' && mark(k)));
  };
  const refOf = (i: number) => listed.get(i)?.ref ?? '';
  const mark = (i: number) => !/\p{L}/u.test(listed.get(i)?.label ?? '');
  const visit = (c: number) => {
    const e = listed.get(c);
    if (e?.role === 'heading') held.push(...said(c).filter((d) => listed.get(d)?.role === 'text'));
    // what a control holds is said by its line, as a button's own text
    if (e && e.role !== 'text') return;
    if (e && kids(c).some(holds)) held.push(c);
    let run: number[] = [];
    // blocks side by side are each read alone: a run is a paragraph only with a text or a link of the block's own
    const end = () => {
      if (run.some((k) => ['word', 'link', 'note'].includes(partOf(k)))) close(run);
      else for (const k of run) visit(k);
      run = [];
    };
    for (const k of kids(c)) {
      if (partOf(k) === 'block' || below(k, run) || above(k, run)) {
        end();
        visit(k);
      } else if (partOf(k) !== 'none') run.push(k);
    }
    end();
  };
  const wordsOf = (run: number[]) => {
    const words: number[] = [];
    for (const k of run) flat(k, words, []);
    return words;
  };
  // a wrapper of several words that starts on a line below the words before it is a block of its own, as a list in a
  // list's item or a paragraph after bare text; a footnote, a link and a word in another language stay on their line
  const below = (k: number, run: number[]) => {
    if (partOf(k) !== 'wrap') return false;
    const own = wordsOf([k]);
    const first = listed.get(own[0] ?? -1);
    const last = listed.get(wordsOf(run).at(-1) ?? -1);
    return (
      own.length >= MIN_WORDS && !!first && !!last && first.rect.y >= last.rect.y + last.rect.height
    );
  };
  // and what ends above where the words before it begin is no next word of theirs, as the link of a picture's corner
  // after the one of a button under it
  const above = (k: number, run: number[]) => {
    const [first, last] = [wordsOf([k])[0], wordsOf(run).at(-1)].map((w) => listed.get(w ?? -1));
    return !!first && !!last && first.rect.y + first.rect.height <= last.rect.y;
  };
  const order: string[] = [];
  const walk = (i: number) => {
    if (!holds(i)) return;
    if (listed.has(i)) order.push(refOf(i));
    kids(i).forEach(walk);
  };
  elements.forEach((e, i) => {
    if (e.parent === undefined && holds(i)) {
      visit(i);
      walk(i);
    }
  });
  return { paragraphs, held: held.map(refOf), order };
}

/**
 * The words with the spaces between them as the page has them: its texts carry theirs, but where a line wraps the
 * space at its end is gone from them, and a word on a lower line gets one back.
 */
function spaced(words: number[], elements: UiElement[], listed: Map<number, ScreenElement>) {
  const part = parting(elements);
  /** Two words of two cells: what holds both is a row of a table. */
  const cells = (a: number, b: number) => {
    const [side] = part(a, b) ?? [];
    const row = elements[elements[side ?? -1]?.parent ?? -1];
    return (elements[row?.parent ?? -1]?.type ?? '').endsWith(TABLE);
  };
  return words.map((i, n) => {
    const e = listed.get(i);
    const before = n > 0 ? listed.get(words[n - 1] ?? -1) : undefined;
    if (!e || !before) return { ref: e?.ref ?? '', space: false };
    const was = elements[words[n - 1] ?? -1]?.text ?? before.label;
    const now = elements[i]?.text ?? e.label;
    if (/\s$/u.test(was) || /^\s/u.test(now)) return { ref: e.ref, space: true };
    // in cells of their own, whose boxes touch, on a lower line, or with a gap between them on one
    if (cells(words[n - 1] ?? -1, i)) return { ref: e.ref, space: true };
    const apart =
      e.rect.y >= before.rect.y + before.rect.height ||
      e.rect.x > before.rect.x + before.rect.width + GAP;
    return { ref: e.ref, space: apart && !OPENS.test(was) && !CLOSES.test(now.trimStart()) };
  });
}

/** A paragraph's words as one text, spaced as the page has them: what a page's own read of its words is matched with. */
export const paragraphText = (p: Paragraph, byRef: Map<string, ScreenElement>) =>
  p.words
    .map(({ ref, space }, n) => {
      const e = byRef.get(ref);
      return e ? `${n > 0 && space ? ' ' : ''}${e.whole ?? e.label}` : '';
    })
    .join('');
