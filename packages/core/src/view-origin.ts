import type { ViewTree } from './device-views.js';
import type { Framework } from './framework-label.js';
import { must } from './must.js';
import type { Rect } from './screen/elements.js';
import { shownViews } from './view-lines.js';

/** A view whose place is this much of an element's, by what they share over what they cover, is the element's view. */
const SAME = 0.8;

const shared = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
const alike = (a: Rect, b: Rect) => {
  const both = shared(a, b);
  const all = a.width * a.height + b.width * b.height - both;
  return all > 0 ? both / all : 0;
};

/**
 * The view an element at `rect` is: of the views shown whose clip, else whose place, holds the rect's centre, the one
 * whose place is most the rect's where one is at least 0.8 of it, else the deepest in the tree; of two alike, the one
 * drawn later. Never a modifier or a bare layer, which the views' lines leave out: the view they belong to answers.
 */
export function nodeFor(tree: ViewTree, rect: Rect): number | undefined {
  const shown = shownViews(tree);
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  const levels: number[] = [];
  let best: { at: number; like: number; level: number } | undefined;
  tree.views.forEach((v, at) => {
    const level = v.parent === undefined ? 0 : must(levels[v.parent], 'a parent') + 1;
    levels[at] = level;
    const box = v.clip ?? v.rect;
    if (!shown[at] || x < box.x || x >= box.x + box.width || y < box.y || y >= box.y + box.height)
      return;
    const like = alike(v.rect, rect) >= SAME ? alike(v.rect, rect) : 0;
    if (!best || like > best.like || (like === best.like && (like > 0 || level >= best.level)))
      best = { at, like, level };
  });
  return best?.at;
}

/** Whose API the app changes the element at `rect` through, by the view it is; undefined where no view says. */
export const originAt = (tree: ViewTree, rect: Rect): Framework | undefined => {
  const at = nodeFor(tree, rect);
  return at === undefined ? undefined : tree.views[at]?.origin;
};
