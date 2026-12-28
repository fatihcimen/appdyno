import { execFileSync } from 'node:child_process';

const PICTURE = { maxBuffer: 1 << 26, timeout: 30_000 };

/**
 * What an Android device says of the display its apps are on. A phone that folds lists the panels it has first, and the
 * first of those may be the one switched off: its refresh and its picture are not what a person sees.
 */
function shownDisplay(serial: string, adb: string) {
  const said = execFileSync(adb, ['-s', serial, 'shell', 'dumpsys display'], PICTURE).toString();
  return /^\s*mOverrideDisplayInfo=(.*\bdisplayId 0\b.*)$/m.exec(said)?.[1] ?? '';
}

/** One refresh of that display, in ms, as a phone may run at 90 or 120 Hz. */
export function refreshMs(serial: string) {
  const hz = Number(/renderFrameRate ([\d.]+)/.exec(shownDisplay(serial, 'adb'))?.[1]);
  if (!(hz > 0)) throw new Error('the device names no refresh for the display its apps are on');
  return 1_000 / hz;
}

/** The device's own PNG of that display, named: `screencap` left to choose writes a warning before the picture. */
export function ownPicture(serial: string, adb = 'adb') {
  const id = /uniqueId "local:(\d+)"/.exec(shownDisplay(serial, adb))?.[1];
  const which = id ? ['-d', id] : [];
  return execFileSync(adb, ['-s', serial, 'exec-out', 'screencap', '-p', ...which], PICTURE);
}
