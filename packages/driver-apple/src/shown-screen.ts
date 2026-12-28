import type { Hello, Tree } from '@appdyno/protocol';

const upright = (a: number, b: number) => ({ w: Math.min(a, b), h: Math.max(a, b) });

/**
 * The size of the screen an app was read on, upright. It is the hello's, but on an iPhone Duo opened or closed since,
 * whose runner goes on: an iPhone's app has the frame of its screen, so one larger or smaller on both sides is on the
 * other display. An iPad's app may stand smaller than its screen, and tells nothing of it.
 */
export function ownScreen({ model, screen }: Pick<Hello, 'model' | 'screen'>, read?: Tree) {
  const own = { w: screen.w, h: screen.h };
  const [left, top, right, bottom] = read?.windows[0]?.b ?? [0, 0, 0, 0];
  const shown = upright(right - left, bottom - top);
  if (model.startsWith('iPad') || shown.w <= 0) return own;
  const { w, h } = upright(own.w, own.h);
  const larger = shown.w > w + 1 && shown.h > h + 1;
  const smaller = shown.w < w - 1 && shown.h < h - 1;
  return larger || smaller ? shown : own;
}
