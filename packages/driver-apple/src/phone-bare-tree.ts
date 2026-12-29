import {
  type InspectedElement,
  type PictureText,
  type PictureWords,
  withPictureText,
} from '@appdyno/core';
import { NODE_FLAGS, type Tree, type WireNode } from '@appdyno/protocol';
import { HOME_SCREEN_APP } from './platform-screen.js';
import { layoutHash } from './simtree.js';

/** Words with their marks and the dot of an i set aside: the picture's scan read `İptal` as `Iptal`, `Ödeme` as `Odeme`. */
export const folded = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/**
 * Where the status bar ends, as a share of the screen's height: 47 of 926 points on an iPhone 13 Pro Max.
 * shortcut: one share for every iPhone (5.1 % there, 5.8 % with a Dynamic Island, 3 % on an SE, whose bar's words still
 * end above this); upgrade if a phone's safe area can be read with nothing installed.
 */
const STATUS_BAR = 0.055;

/**
 * A screen as its picture shows it: each run of words the scan found, at its place, which is near. Where the
 * accessibility walk names an element by those words, the words and the id are the element's: the same words first,
 * else the same once marks are folded. Two runs that only folding makes the same are left as the scan read them, as
 * nothing tells which is the element's.
 */
export function bareTree(o: {
  words: PictureText[];
  walk: InspectedElement[];
  size: { w: number; h: number };
  front: string | undefined;
  level: PictureWords['level'];
  dark: boolean;
  elapsedMs: number;
}): Tree {
  const b: WireNode['b'] = [0, 0, o.size.w, o.size.h];
  const screen: Tree = {
    windows: [
      { type: 1, pkg: o.front ?? HOME_SCREEN_APP, layer: 0, b, active: true, focused: true },
    ],
    nodes: [{ p: -1, w: 0, c: 'Other', b, f: NODE_FLAGS.visible | NODE_FLAGS.enabled }],
    truncated: false,
    elapsedMs: o.elapsedMs,
    hash: '',
  };
  // the status bar is the system's, over every app, and its icons scan as stray letters; a screen on its side has none
  // at its top
  const bar = o.size.w > o.size.h ? 0 : STATUS_BAR;
  const below = o.words.filter((w) => w.y + w.h > bar);
  const seen = withPictureText(screen, below, o.size);
  const runs = seen.nodes.slice(1);
  const named = new Set<WireNode>();
  for (const { caption, identifier } of o.walk) {
    const said = caption.trim();
    const free = runs.filter((n) => !named.has(n));
    const same = free.filter((n) => n.t === said);
    const hits = same.length ? same : free.filter((n) => folded(n.t ?? '') === folded(said));
    const [hit] = hits;
    if (!hit || hits.length > 1) continue;
    named.add(hit);
    hit.t = said;
    if (identifier) hit.id = identifier;
  }
  return {
    ...seen,
    hash: layoutHash(seen.nodes),
    picture: o.level,
    ...(o.dark && { dark: true }),
  };
}
