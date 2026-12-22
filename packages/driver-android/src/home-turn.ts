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
 * and is gone once left, so a person's own Settings stays as it was. 84 ms on an emulator, with no frame of it drawn.
 * Auto-rotate goes on first, as the system writes the rotation it kept only over a locked screen.
 */
const LEAVE =
  'settings put system accelerometer_rotation 1; am start -f 0x58810000 -a android.settings.DATE_SETTINGS >/dev/null 2>&1';

/**
 * `puts`, which put a locked screen's rotation back, in words that hold. The home screen stands upright whatever the lock
 * says: as it comes in front, Android 14 and later keep the lock's rotation, and write it over any put since once an app
 * opens. A turn put back after its app was stopped so came back with the next app, on a device that read as put back.
 */
export async function putUnderHome(sh: (command: string) => Promise<string>, puts: string) {
  const [sdk = '', front = '', home = ''] = (await sh(ASK_HOME)).split('\n').map((l) => l.trim());
  const app = home.split('/')[0];
  const under = Number(sdk) >= KEEPS_FROM && app && front.includes(` ${app}/`);
  await sh(under ? `${LEAVE}; ${puts}; input keyevent HOME` : puts);
}
