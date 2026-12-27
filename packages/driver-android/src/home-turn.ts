/** The first Android that keeps a locked rotation while the home screen is in front, and writes it again after. */
const KEEPS_FROM = 34;

/** What is in front, and the home app, a line each after the release. */
const ASK_HOME = [
  'getprop ro.build.version.sdk',
  'dumpsys window displays 2>/dev/null | grep -m 1 mFocusedApp',
  'cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME | tail -n 1',
].join('; ');

/**
 * Leaves the home screen for a moment: a page of Settings in a task of its own, which is out of Recents, is not animated
 * and is gone once left, so a person's own Settings stays as it was. Auto-rotate goes on first, as the system writes the
 * rotation it kept only over a locked screen. The page is waited for (`-W`) and shows for most of a second: the
 * system writes what it kept once the page is in front, and where an app's stop had only just brought the home screen, it
 * wrote it after a put that did not wait, 7 times of 81 on an emulator. It is opened twice, as the system now and then
 * misses that the home screen was left, 3 times of 78, with nothing in what it says of itself to tell by, and looks again
 * at each page. `timeout`, as such a start has no end of its own.
 */
const LEAVE =
  'settings put system accelerometer_rotation 1; for n in 1 2; do timeout 5 am start -W -f 0x58810000 -a android.settings.DATE_SETTINGS >/dev/null 2>&1; done';

/**
 * Back to the home screen from that page, where the page is still what is in front: an app that opened meanwhile, a
 * person's or the next session's, was sent behind the home screen, and its start, waited for, never ended.
 */
const HOME_AGAIN =
  'case "$(dumpsys window displays 2>/dev/null | grep -m 1 mFocusedApp)" in *" com.android.settings/"*) input keyevent HOME;; esac';

/**
 * `puts`, which put a locked screen's rotation back, in words that hold. The home screen stands upright whatever the lock
 * says: as it comes in front, Android 14 and later keep the lock's rotation, and write it over any put since once an app
 * opens. A turn put back after its app was stopped so came back with the next app, on a device that read as put back.
 */
export async function putUnderHome(sh: (command: string) => Promise<string>, puts: string) {
  const [sdk = '', front = '', home = ''] = (await sh(ASK_HOME)).split('\n').map((l) => l.trim());
  const app = home.split('/')[0];
  const under = Number(sdk) >= KEEPS_FROM && app && front.includes(` ${app}/`);
  await sh(under ? `${LEAVE}; ${puts}; ${HOME_AGAIN}` : puts);
}
