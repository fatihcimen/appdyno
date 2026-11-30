import { NODE_FLAGS, type Tree } from '@appdyno/protocol';
import { Devicectl } from './devicectl.js';
import { assertBundle } from './simctl.js';

/** The Settings app: a lock screen with no app under test is opened to it, and the phone's own settings are set in it. */
export const SETTINGS = 'com.apple.Preferences';

/** What the phone's lock screen shows, in any language. */
const LOCK_SCREEN = 'lockscreen-date-view';
/**
 * The lock screen's date on the screen in front: a phone of two screens keeps the other's lock screen in the home screen
 * app's read, larger than the one in front, once this one is open.
 */
export function onLock(t: Tree) {
  const [, , right, bottom] = t.windows[0]?.b ?? [0, 0, Infinity, Infinity];
  return t.nodes.some(
    (n) =>
      n.id === LOCK_SCREEN &&
      (n.f & NODE_FLAGS.visible) !== 0 &&
      n.b[2] <= right + 1 &&
      n.b[3] <= bottom + 1,
  );
}
/** What an answer says of a lock screen opened on the way. */
export const LOCK_OPENED = 'its lock screen was up, with no passcode: opened';
export const LOCK_PRESSES = 3;
export const LOCK_GOES_MS = 1_500;

/**
 * An iPhone's lock screen opened where no passcode guards it, by devicectl alone, for code that has no runner yet, as
 * iOS 27 holds the Trust alert back while the lock screen is up: a launch lights a dark screen and opens the lock screen,
 * of `app`, else of Settings, which then stays in front. 'passcode' where one is wanted, which nothing here types;
 * 'opened' says the launch went, as devicectl does not see the lock screen. Home alone left it up on iOS 27.2.1, and the
 * home indicator's swipe up drawn by XCTest left it halfway, taking no touch.
 */
export async function openPhoneLock(udid: string, app = SETTINGS, ctl = new Devicectl(udid)) {
  if ((await ctl.lockState()).passcodeRequired) return 'passcode' as const;
  await ctl.launch(assertBundle(app));
  return 'opened' as const;
}
