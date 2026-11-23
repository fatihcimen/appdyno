import { buildScreen, coverPicture, CoverLooks, type Screen } from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import type { Session } from './session.js';

/** Each session's looks: what pictures of its layouts showed a view drawn over the app hides. */
const looks = new WeakMap<Session, CoverLooks>();

function looksOf(s: Session) {
  const known = looks.get(s) ?? new CoverLooks();
  looks.set(s, known);
  return known;
}

/** A session's tree as a screen, with what pictures showed a view drawn over it hides left out. */
export const screenFor = (s: Session, tree: Tree): Screen =>
  buildScreen(
    tree,
    { port: s.device.platformScreen, ...(s.appId && { appId: s.appId }) },
    undefined,
    looksOf(s).blank,
  );

/**
 * `screen`, or where a view as wide as the screen drawn over some of it takes no touch, the screen its picture tells:
 * what shows nothing under that view is left out as covered. Each element is looked at once at its place.
 */
export const lookedUnder = (s: Session, screen: Screen): Promise<Screen> =>
  looksOf(s).look(
    screen,
    () => coverPicture(s.device),
    () => s.screenOf(screen.tree),
  );
