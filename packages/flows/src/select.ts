import { fold, must, oneOf, selectOn, type Screen, type ScreenElement } from '@appdyno/core';
import type { FlowSelector } from './format.js';

/** The roles both platforms give a control alike; the others (`tappable`, a class name) may not match on another. */
const PORTABLE_ROLE = /^(button|link|switch|checkbox|radio|textField|slider|tab)$/;
/** Android's own views' ids (`android:id/button1` is whichever button a dialog has first): not the app's name for anything. */
const FRAMEWORK_ID = 'android:id/';
/** At most this share of the screen: a tap at any point of it does what a tap at its centre does. */
const POINT_AREA = 0.25;

export type Chosen = { selector: FlowSelector; ambiguous?: number };

/**
 * An id another on the screen shares but for its number (`row0`, `row1`): a list's place for its rows, which a row
 * moved up or down takes from another, and not the name of the thing in it.
 */
const numbered = (list: ScreenElement[], id: string) => {
  const stem = /^(.*\D)\d+$/.exec(id)?.[1];
  return (
    !!stem &&
    list.some((x) => x.id !== id && x.id?.startsWith(stem) && /^\d+$/.test(x.id.slice(stem.length)))
  );
};

/**
 * The selector that names `e` on this screen, judged by the matching replay will use: its id, else its
 * role and text, else its text, whichever alone finds `e`; a list's numbered id after its words. Else the first of
 * them with `e`'s index, and how many it had to choose from. A field's own text is never its name: it changes as it is typed in.
 * `said`: the words it was asked for by. Where these are a part of its own that finds it alone, they are its text: the
 * rest may change by itself, as a search bar's hint does.
 */
export function bestSelector(
  screen: Pick<Screen, 'list' | 'elements' | 'byId'>,
  e: ScreenElement,
  said?: string,
): Chosen {
  const el = screen.elements.find((x) => x.ref === e.ref);
  const id = e.id && !(el?.identifier ?? '').startsWith(FRAMEWORK_ID) ? e.id : undefined;
  const volatile = e.role === 'textField' && !!el?.text;
  const text = e.label && !volatile ? e.label : undefined;
  const part = text && said && fold(said) !== fold(text) ? [said] : [];
  const named: FlowSelector[] = (text ? [...part, text] : []).flatMap((t) => [
    ...(PORTABLE_ROLE.test(e.role) ? [{ role: e.role, text: t }] : []),
    { text: t },
  ]);
  // a row's place is its name only where its words are none, or on others too
  const candidates: FlowSelector[] = !id
    ? named
    : numbered(screen.list, id)
      ? [...named, { id }]
      : [{ id }, ...named];
  const hits = (c: FlowSelector) => selectOn(screen, c);
  // alone as a replay finds it: a control and its own text inside it are one target there, and counted as two, a
  // text that named the control alone gave way to an id on several, picked by an index that another screen shifts.
  // The text is the control's to a touch; a control inside another of the same words is not, and keeps its own name
  const itsOwn = (c: FlowSelector) => {
    const one = oneOf(hits(c));
    const inside = !e.flags.includes('clickable') && hits(c).some((x) => x.ref === e.ref);
    return !!one && (one.ref === e.ref || inside);
  };
  const unique = candidates.find(itsOwn);
  if (unique) return { selector: unique };
  const within = must(
    // a view found by an id of Android's own has no other name
    [
      ...candidates.filter((c) => !c.text || !part.includes(c.text)),
      { role: e.role },
      ...(e.id ? [{ id: e.id }] : []),
    ].find((c) => hits(c).some((x) => x.ref === e.ref)),
    `${e.ref} on the screen it was chosen from`,
  );
  const among = hits(within);
  return {
    selector: { ...within, index: among.findIndex((x) => x.ref === e.ref) },
    ambiguous: among.length,
  };
}

const area = (e: ScreenElement) => e.rect.width * e.rect.height;

/** The smallest element holding a point. */
export const elementUnder = (list: ScreenElement[], p: { x: number; y: number }) =>
  list
    .filter(
      (e) =>
        p.x >= e.rect.x &&
        p.x <= e.rect.x + e.rect.width &&
        p.y >= e.rect.y &&
        p.y <= e.rect.y + e.rect.height &&
        // a touch there reaches a key, which no list holds
        e.role !== 'keyboard',
    )
    .sort((a, b) => area(a) - area(b))[0];

/**
 * The element a point is on, when a tap at its centre would do the same: the smallest one holding it,
 * not a slider (where on it is the point) and not a large area (a pad, a canvas, a map).
 */
export function elementAt(
  list: ScreenElement[],
  p: { x: number; y: number },
  size: { w: number; h: number },
): ScreenElement | undefined {
  const under = elementUnder(list, p);
  if (!under || under.role === 'slider' || area(under) > POINT_AREA * size.w * size.h)
    return undefined;
  return under;
}
