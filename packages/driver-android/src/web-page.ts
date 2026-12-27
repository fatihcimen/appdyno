import { must } from '@appdyno/core';
import { NODE_FLAGS, type Tree } from '@appdyno/protocol';

type Node = Tree['nodes'][number];

/** At most so many named in a web view: its page is yet to come, unless one of them is a paragraph. */
const PAGE_TO_COME = 2;

/** So many characters are no title and no placeholder's words, but a page's own: all there is to an episode's notes. */
const PARAGRAPH = 60;

/** A web view by its class: Android's own, Chrome's, and GeckoView's, which gives its page's root that class too. */
const WEB_VIEW = /(^|\.)WebView$/;

/**
 * How many the first web view shown over half the screen or more names inside it, its own words, the page's title, aside,
 * more than a page to come has where one is a paragraph; undefined where none is. The screen is the largest window's root.
 * `unread`: the app did not give all the nodes it said there are. One as large that holds nothing then held the web view:
 * a phone's news page, there in the picture, had only the frame around it in the tree.
 */
function pageNamed(nodes: Node[], unread = false): number | undefined {
  const area = ([l = 0, t = 0, r = 0, b = 0]: number[]) => (r - l) * (b - t);
  const screen = Math.max(0, ...nodes.filter((n) => n.p < 0).map((n) => area(n.b)));
  const large = (n: Node) => (n.f & NODE_FLAGS.visible) !== 0 && area(n.b) * 2 >= screen;
  const at = nodes.findIndex((n) => WEB_VIEW.test(n.c) && large(n));
  if (at < 0) {
    if (!unread) return undefined;
    const holding = new Set(nodes.map((n) => n.p));
    return nodes.some((n, i) => large(n) && !holding.has(i)) ? 0 : undefined;
  }
  const inWeb = (i: number): boolean => {
    const p = must(nodes[i], 'a node').p;
    return p === at || (p > at && p < i && inWeb(p));
  };
  const words = nodes.flatMap((n, i) => (i > at && inWeb(i) && (n.d?.trim() || n.t?.trim())) || []);
  return words.some((w) => w.length >= PARAGRAPH) ? Infinity : words.length;
}

/**
 * A web view a link or a launch brought up whose page has yet to come, as iOS's: it names next to nothing now, and none
 * was shown before or the one before had a page, as an app's article view a link opened on a phone, empty, its page a
 * moment later. A web view a corner of the screen holds, as an advertisement's, is no page. `unread`: of `now`, as above.
 */
export function pageToCome(before: Node[], now: Node[], unread = false): boolean {
  const named = pageNamed(now, unread);
  const was = pageNamed(before);
  return named !== undefined && named <= PAGE_TO_COME && (was === undefined || was > PAGE_TO_COME);
}
