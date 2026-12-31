import { NODE_FLAGS, type Point, type Tree } from '@appdyno/protocol';

export type Node = Tree['nodes'][number];

export const contains = (n: Node, p: Point) =>
  p.x >= n.b[0] && p.x <= n.b[2] && p.y >= n.b[1] && p.y <= n.b[3];

export const clickable = (n: Node) => (n.f & NODE_FLAGS.clickable) !== 0;

export const area = (n: Node) => (n.b[2] - n.b[0]) * (n.b[3] - n.b[1]);

/** The window a finger coming down at `p` reaches, as the system routes it: the top one there. */
export const windowAt = (tree: Tree, p: Point) =>
  tree.windows
    .map((win, i) => ({ win, i }))
    .filter(({ win }) => p.x >= win.b[0] && p.x <= win.b[2] && p.y >= win.b[1] && p.y <= win.b[3])
    .sort((a, b) => b.win.layer - a.win.layer)[0]?.i;

/** Words as compared: no case nor accent, Turkish's dotless i an i, one space between, no closing mark. */
export const plain = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i')
    .replace(/[‘’]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[\s.…?!:]+$/, '')
    .trim();

/** The app a key or typed text goes to: the window with the focus, else the top one of an app. */
export const focusedApp = (tree: Tree) =>
  (
    tree.windows.find((w) => w.focused) ??
    tree.windows.filter((w) => w.type === 1).sort((a, b) => b.layer - a.layer)[0]
  )?.pkg;
