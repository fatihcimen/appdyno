import type { Rect } from './elements.js';

/** Less of an element than this on the screen: a hidden pager page or a scrolled-away carousel item. */
const MIN_ON_SCREEN = 0.5;

const shared = (r: Rect, w: Rect) => ({
  iw: Math.min(r.x + r.width, w.x + w.width) - Math.max(r.x, w.x),
  ih: Math.min(r.y + r.height, w.y + w.height) - Math.max(r.y, w.y),
});

export const overlaps = (r: Rect, w: Rect) => {
  const { iw, ih } = shared(r, w);
  return iw > 0 && ih > 0;
};

/** What of `r` lies in `w`, which it overlaps. */
export const partIn = (r: Rect, w: Rect): Rect => {
  const { iw, ih } = shared(r, w);
  return { x: Math.max(r.x, w.x), y: Math.max(r.y, w.y), width: iw, height: ih };
};

/**
 * Whether enough of `r` shows in `w` to be listed: half of it, or, of `content` longer than `w` one way, half of what
 * `w` has room for, as a long text fills the screen with a part of itself. One larger both ways is a backdrop.
 */
export function onScreen(r: Rect, w: Rect, content: () => boolean) {
  const { iw, ih } = shared(r, w);
  const long = r.width > w.width !== r.height > w.height && content();
  const room = long
    ? Math.min(r.width, w.width) * Math.min(r.height, w.height)
    : r.width * r.height;
  return iw > 0 && ih > 0 && (iw * ih) / room >= MIN_ON_SCREEN;
}

/** The middle of an element's box; of what of it shows in `seen` where its own is not in it, as a long text's. */
export function middleIn(r: Rect, seen?: Rect) {
  const middle = ({ x, y, width, height }: Rect) => ({ x: x + width / 2, y: y + height / 2 });
  const own = middle(r);
  const inside =
    !seen ||
    (own.x >= seen.x &&
      own.x <= seen.x + seen.width &&
      own.y >= seen.y &&
      own.y <= seen.y + seen.height);
  return inside || !overlaps(r, seen) ? own : middle(partIn(r, seen));
}
