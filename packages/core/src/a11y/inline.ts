import type { Rect, UiElement } from '../screen/elements.js';

const WEB = /(^|\.)WebView$/;
const TEXT = /(^|\.)(StaticText|TextView)$/;
/** A link of a page: iOS names it one, and Chrome gives it as a plain view that takes a tap. */
const LINK = /(^|\.)(Link|View)$/;

const wordsOf = (e: UiElement) => (e.text ?? e.label ?? '').trim();

/** Whether `t` stands on the line of `me`, within two of its heights: a footnote may stand between them. */
function besideOnLine(t: Rect, me: Rect) {
  const shared = Math.min(t.y + t.height, me.y + me.height) - Math.max(t.y, me.y);
  const apart = Math.max(t.x - (me.x + me.width), me.x - (t.x + t.width));
  return shared * 2 >= me.height && apart <= me.height * 2;
}

/**
 * Whether the target at `i` is a link in a sentence, whose size its line of text sets: WCAG 2.5.8's inline exception, as
 * far as the tree tells it. In an app, one held by a text of more words than its own. On a web page, one with a text of
 * its own block beside it on its line, as a paragraph's; a link alone in its block, as a list's, is none, nor is one
 * beside a number or a mark.
 */
export function inSentence(els: readonly UiElement[], i: number): boolean {
  const me = els[i];
  if (!me?.clickable || !me.rect || !LINK.test(me.type)) return false;
  const own = wordsOf(me);
  const holder = els[me.parent ?? -1];
  if (holder && TEXT.test(holder.type)) {
    const all = wordsOf(holder);
    return own !== '' && all.length > own.length && all.includes(own);
  }
  const up = (k: number) => els[k]?.parent ?? -1;
  let page = up(i);
  while (page >= 0 && !WEB.test(els[page]?.type ?? '')) page = up(page);
  if (page < 0) return false;
  // out of a wrapper that holds the link alone, as a footnote's
  const beside = (k: number) =>
    els.filter((e, n) => n !== k && e.parent === up(k) && e.visible !== false);
  let at = i;
  while (up(at) !== page && beside(at).length === 0) at = up(at);
  const { rect } = me;
  return beside(at).some(
    (e) =>
      TEXT.test(e.type) &&
      !e.clickable &&
      /\p{L}/u.test(wordsOf(e)) &&
      !!e.rect &&
      besideOnLine(e.rect, rect),
  );
}
