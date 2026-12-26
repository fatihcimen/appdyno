import type { Rect, Screen } from '@appdyno/core';
import type { Point } from '@appdyno/protocol';
import type { Clean } from './answer-summary.js';

/** The scrollables an answer names, of many. */
const SCROLLABLES_SHOWN = 4;

/** What a screen says it scrolls, by where it is: what a finger at `at` lies on, the innermost first, and the rest. */
export function scrollablesAt(screen: Screen, at: Point, clean: Clean) {
  const on = ({ r }: { r: Rect }) =>
    at.x >= r.x && at.x <= r.x + r.width && at.y >= r.y && at.y <= r.y + r.height;
  const all = screen.elements.flatMap((e) =>
    e.scrollable && e.rect && e.visible !== false && e.rect.width > 0 && e.rect.height > 0
      ? [{ e, r: e.rect }]
      : [],
  );
  const named = ({ e, r }: (typeof all)[number]) =>
    `${e.type.split('.').at(-1) ?? e.type}${e.label ? ` ${JSON.stringify(clean(e.label))}` : ''} at ${Math.round(r.x + r.width / 2)},${Math.round(r.y + r.height / 2)}`;
  const elsewhere = all.filter((x) => !on(x));
  return {
    under: all
      .filter(on)
      .sort((a, b) => a.r.width * a.r.height - b.r.width * b.r.height)
      .map(named),
    /** How many lie elsewhere, and the first of them by name; none where none does. */
    elsewhere: elsewhere.length > 0 && {
      count: elsewhere.length === 1 ? 'a scrollable' : `${elsewhere.length} scrollables`,
      named: elsewhere.slice(0, SCROLLABLES_SHOWN).map(named).join('; '),
    },
  };
}

/**
 * What swipes of which none moved anything went over, where nothing under the finger says that it scrolls: no list is at
 * its end there. No more than what the screen says, as cards drawn as one picture turn and say nothing of it. Undefined
 * on a scrollable.
 */
export function nothingScrolls(screen: Screen, at: Point, swipes: number, clean: Clean) {
  const { under, elsewhere } = scrollablesAt(screen, at, clean);
  if (under.length > 0) return undefined;
  const none = `${swipes} swipe${swipes === 1 ? '' : 's'}`;
  return elsewhere
    ? {
        said: `${none} at ${at.x},${at.y} moved nothing, and nothing there says it scrolls; this screen has ${elsewhere.count} elsewhere: ${elsewhere.named}`,
        hint: 'give x and y on the one to move',
      }
    : {
        said: `${none} moved nothing, and nothing on this screen says it scrolls`,
        hint: 'look for it on another screen; where a part does move under a finger, give x and y on it',
      };
}
