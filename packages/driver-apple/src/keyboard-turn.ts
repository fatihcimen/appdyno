import type { Point, Tree } from '@appdyno/protocol';

/** The element a keyboard's keys are laid out in, docked or in a number pad's popover. */
export const KEY_LAYOUT = 'UIKeyboardLayoutStar Preview';

type Box = [number, number, number, number];

/** Node `i`'s parent, which a read lists before it: none where it does not, as a walk up must end. */
const parentOf = (t: Tree, i: number) => {
  const p = t.nodes[i]?.p ?? -1;
  return p < i ? p : -1;
};
type Way = 'left' | 'right';

/** A box of the screen as it stands upright, where an app turned `way` and `w` by `h` (wide) has it. */
const turned = ([l, t, r, b]: Box, way: Way, w: number, h: number): Box =>
  way === 'left' ? [t, h - r, b, h - l] : [w - b, l, w - t, r];

/** The app's root box, where the app stands wide: what stands upright under it is in the keyboard's windows alone. */
function wideApp(t: Tree) {
  const root = t.nodes[0];
  if (root?.c !== 'Application') return undefined;
  const [w, h] = [root.b[2] - root.b[0], root.b[3] - root.b[1]];
  return w > h ? { w, h } : undefined;
}

/**
 * For each node, the root of the keyboard's part that stands upright under an app turned wide and holds it: a box as
 * tall as the app is wide and narrower than that, none of its ancestors so, that holds keys. A list's content as tall,
 * which holds none, is the app's own.
 */
function uprightParts(t: Tree, w: number) {
  const tall = (i: number) => {
    const b = t.nodes[i]?.b;
    return !!b && i > 0 && Math.abs(b[3] - b[1] - w) <= 1 && b[2] - b[0] < b[3] - b[1];
  };
  const rootOf = (i: number): number | undefined => {
    let top: number | undefined;
    for (let p = i; p >= 0; p = parentOf(t, p)) if (tall(p)) top = p;
    return top;
  };
  const roots = t.nodes.map((_, i) => rootOf(i));
  const keyed = new Set(
    t.nodes.flatMap((n, i) => (/keyboard$/i.test(n.c) || n.id === KEY_LAYOUT ? [roots[i]] : [])),
  );
  return roots.map((r) => (keyed.has(r) ? r : undefined));
}

/**
 * The read with the keyboard's windows in the app's space. Under an app turned wide, iOS gives the keyboard's window, and
 * a number pad's popover, as they stand on the screen upright, on a simulator by its helpers and by the runner alike: an
 * iPad Air's keys at x 3 to 367 and y 0 to 1180 under an app of 1180 by 820, which put the app's left third under the
 * keyboard. The way it stands is the docked keyboard's: from the edge it stands on, the app's bottom. The read itself
 * where nothing stands upright; undefined where something does and nothing tells the way, as a popover's.
 */
export function keyboardStanding(t: Tree): Tree | undefined {
  const app = wideApp(t);
  if (!app) return t;
  const roots = uprightParts(t, app.w);
  if (roots.every((r) => r === undefined)) return t;
  const keys = t.nodes.find((n, i) => roots[i] !== undefined && /keyboard$/i.test(n.c));
  if (!keys || keys.b[3] - keys.b[1] < app.w - 1) return undefined;
  const way: Way = (keys.b[0] + keys.b[2]) / 2 < app.h / 2 ? 'left' : 'right';
  return {
    ...t,
    nodes: t.nodes.map((n, i) =>
      roots[i] === undefined ? n : { ...n, b: turned(n.b, way, app.w, app.h) },
    ),
  };
}

/** Whether node `i` is node `of` or under it. */
const within = (t: Tree, i: number, of: number): boolean =>
  i === of || (i > 0 && within(t, parentOf(t, i), of));

/**
 * Where a touch closes a number pad's popover: on the surround a tap outside it closes it by, away from the popover
 * however it stands, as the read gives no way for it under an app turned wide. None where no popover holds keys.
 */
export function popoverCloser(t: Tree, region: string): Point | undefined {
  const popover = t.nodes.findIndex((n) => n.c === 'Popover');
  const pad = t.nodes.some((n, i) => n.id === KEY_LAYOUT && within(t, i, popover));
  const box = t.nodes[popover]?.b;
  const root = t.nodes[0]?.b;
  if (!box || !pad || !root || !t.nodes.some((n) => n.id === region)) return undefined;
  const [w, h] = [root[2] - root[0], root[3] - root[1]];
  const app = wideApp(t);
  const upright = app && uprightParts(t, app.w)[popover] !== undefined;
  const boxes = upright ? (['left', 'right'] as const).map((way) => turned(box, way, w, h)) : [box];
  const clear = ({ x, y }: Point) =>
    boxes.every(([l, top, r, b]) => x < l - 10 || x > r + 10 || y < top - 10 || y > b + 10);
  const spots = [
    [0.5, 0.85],
    [0.15, 0.85],
    [0.85, 0.85],
    [0.5, 0.5],
    [0.15, 0.5],
    [0.85, 0.5],
  ].map(([x = 0, y = 0]) => ({ x: Math.round(w * x), y: Math.round(h * y) }));
  return spots.find(clear);
}
