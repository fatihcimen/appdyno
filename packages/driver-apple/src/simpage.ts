import { must } from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import { percentage, shown } from './simtree.js';

type Node = Tree['nodes'][number];

/** At most so many named in a web view: its page is yet to come, or a placeholder stands in its place. */
const PAGE_TO_COME = 2;

/**
 * What the first web view shown over half the screen or more names, on the screen or past it, but for its scroll
 * bars; undefined where none is (RunnerCore's `pageNamed`). A page holds what is scrolled out of sight too, so one
 * scrolled to a picture still names its words, where one not in the tree yet names none.
 */
function pageNamed(nodes: Node[]): number | undefined {
  const area = ([l = 0, t = 0, r = 0, b = 0]: number[]) => (r - l) * (b - t);
  const screen = area(nodes[0]?.b ?? []);
  const at = nodes.findIndex((n) => n.c === 'WebView' && shown(n) && area(n.b) * 2 >= screen);
  if (at < 0) return undefined;
  const inWeb = (i: number): boolean => {
    const p = must(nodes[i], 'a node').p;
    return p === at || (p > at && p < i && inWeb(p));
  };
  return nodes.filter((n, i) => i > at && !!(n.d ?? n.t) && !percentage(n.t) && inWeb(i)).length;
}

/**
 * A web view an action brought up whose page has yet to come (RunnerCore's `pageToCome`): it names next to nothing now,
 * and none was shown before or the one before had a page, as NetNewsWire's "No selection" a second before the article
 * (4 of 6 first articles, iOS 27.2), or an encyclopedia app's next article, 5 to 7 s after a link to it (iOS 27.2). A
 * web view a corner of the screen holds, as an advertisement's, is no page.
 */
export function pageToCome(before: Node[], now: Node[]): boolean {
  const named = pageNamed(now);
  const was = pageNamed(before);
  return named !== undefined && named <= PAGE_TO_COME && (was === undefined || was > PAGE_TO_COME);
}
