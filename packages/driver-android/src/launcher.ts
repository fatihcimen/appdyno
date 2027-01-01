import { DeviceError } from '@appdyno/protocol';
import { assertPkg, shq, type Adb } from './adb.js';

const LAUNCHER = '-a android.intent.action.MAIN -c android.intent.category.LAUNCHER';

/**
 * The activity a tap on the app's icon starts. An app with two (a debug build's LeakCanary adds its own) resolves to
 * the system's chooser, which starts no app: the first of its own is taken, the one its manifest names first.
 */
export async function launcherOf(sh: (command: string) => Promise<string>, pkg: string) {
  const mine = (out: string) =>
    out
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith(`${pkg}/`));
  const [resolved] = mine(
    await sh(`cmd package resolve-activity --brief ${LAUNCHER} ${assertPkg(pkg)}`),
  );
  const found =
    resolved ?? mine(await sh(`cmd package query-activities --brief ${LAUNCHER} ${pkg}`))[0];
  if (found) return found;
  // which of the two is asked only here: a start that finds its activity pays nothing for it
  if (!(await sh(`pm path ${pkg}`)).includes('package:'))
    throw new DeviceError('APP_NOT_RUNNING', `${pkg} is not installed`);
  // one turned off resolves to nothing either: the list holds every app whose name has these words in it
  const off = await sh(`pm list packages -d ${pkg}`);
  if (off.split(/\r?\n/).includes(`package:${pkg}`))
    throw new DeviceError(
      'APP_NOT_RUNNING',
      `${pkg} is installed, but turned off on this device`,
      "a person turns it on in the device's Settings, under Apps",
    );
  throw new DeviceError(
    'APP_NOT_RUNNING',
    `${pkg} is installed, but the system resolves no launcher activity for it`,
    'an app that has one on its icon is installed broken: install it again',
  );
}

/**
 * `am start`'s `-n` with the app's launcher activity, quoted for the device's shell: the name is what the device said
 * of an app, and goes into a command line. With the launcher's action and category, as an icon's tap sends: Android 16
 * blocks an intent its filter does not match from an app that asks so, a bare `-n` with it ("does not exist").
 */
export const launcherArg = async (sh: (command: string) => Promise<string>, pkg: string) =>
  `${LAUNCHER} -n ${shq(await launcherOf(sh, pkg))}`;

/**
 * Whether the system keeps a task of the app, which a launch brings back: an app closed from the recent apps has none,
 * and a job of its own may have started its process again since. Unknown where the system lists no task.
 */
export async function hasTask(
  adb: Pick<Adb, 'exec'>,
  serial: string,
  app: string,
): Promise<boolean> {
  const said = await adb.exec(serial, 'am stack list 2>&1');
  const tasks = [...said.matchAll(/^\s*taskId=\d+: ([^/\s]+)/gm)].map((m) => m[1]);
  if (!tasks.length) throw new DeviceError('UNSUPPORTED', 'the system listed no tasks');
  return tasks.includes(app);
}
