import { must } from '../must.js';
import type { ScreenElement } from './model.js';

/**
 * As many elements as this at one point, none inside another, are rows not laid out yet, piled where their list begins
 * at places nothing is: none of them is on the screen.
 */
const PILED = 4;
/** Two centres this close, in tap units, are one point. */
const ONE_POINT = 4;

/** The mark at the end of a row of iOS 27's Settings, a button the system has turned off. */
const ROW_MARK = 'chevron';

/** The count at the end of a label, as a button's "Arrow Loop 12" or "Reply 1.2K". */
const countIn = (label: string) => /(?:^|\s)(\d[\d.,]*[KMB]?)$/i.exec(label)?.[1];

/**
 * A nameless control inside a named one that takes the same touch, as the icon of a button: the named one is the
 * target, and the icon listed beside it, `button ""` at the same point, is only another line to read. So is a row's
 * mark that takes no touch of its own (`off`), where a touch reaches the row, and a nameless control that takes the very
 * box of a named one, wherever it is in the tree. A field, and what is checked or has the focus, stays. A button inside a
 * named one on its very box is that one too, whatever its words, as SwiftUI gives a Button holding a Label: the app names
 * the outer one ("Repost"), the symbol and the text it draws the inner ("Arrow Loop 12"). Its count is the outer's value.
 * One with an id of its own stays, for what names it by that.
 */
export function echoesOf(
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
    const filled =
      e.role === 'button' && e.flags.includes('clickable') && !e.value && !e.id
        ? ancestors(at)
            .map((a) => named.get(a))
            .find((p) => p?.role === 'button' && box(p) === box(e))
        : undefined;
    if (filled) {
      echoes.add(n);
      const count = countIn(e.whole ?? e.label);
      if (count && !filled.value) filled.value = count;
      return;
    }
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

export function withoutPiles(
  out: ScreenElement[],
  from: number[],
  ancestors: (i: number) => number[],
) {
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
