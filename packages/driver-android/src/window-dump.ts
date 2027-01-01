import { DeviceError } from '@appdyno/protocol';

/** What to do about an app in front that does not answer a read. */
export const NOT_ANSWERING =
  'its main thread is busy: read again in a moment; if it stays, the app hangs: its log says on what, and stopping and launching it again ends it';

/** What to do about a read with no window, by what the agent found there: it says what, and no step. */
const NO_WINDOW_HINTS: Partial<Record<string, string>> = {
  'the app in front is not answering': NOT_ANSWERING,
  'the screen is off or locked': 'the power key wakes it; a lock is opened by hand',
};

/** The window of the assistant's sheet, as the system names it whichever app is the assistant. */
const ASSISTANT = /\bVoiceInteractionSession\}/;

/**
 * A failed read, refused again with what to do where it found no window. `focus`: the window with the focus, asked
 * only of a lit screen that gave none to read: the assistant's sheet is the system's and gives a reader nothing, so
 * the app under it read as one that hangs.
 */
export async function noWindowHint(e: unknown, focus: () => Promise<string>): Promise<never> {
  if (!(e instanceof DeviceError) || e.code !== 'NOT_FOUND' || e.hint) throw e;
  const hint = NO_WINDOW_HINTS[e.message.replace(/^no window to read: /, '')];
  if (hint === NOT_ANSWERING && ASSISTANT.test(await focus().catch(() => '')))
    throw new DeviceError(
      e.code,
      "no window to read: the assistant's sheet is in front, which gives no elements",
      // an emulator's assistant listened some 10 s, let a home or back key pressed meanwhile pass in 9 of 10 tries, and
      // then put its own screen in the sheet's place, which a home key closed in 3 of 3
      'read again in a moment: while the assistant listens, some 10 s, it may take no key; then it may open a screen of its own, which reads and which the back key leaves, and the home key closes the sheet or that screen; the app launched again comes back on the screen it was on',
    );
  throw hint ? new DeviceError(e.code, e.message, hint) : e;
}

/**
 * What is true of the phone's own screen now. `dumpsys window` opens with the last ANR's own copy of its state, kept until
 * the next ANR or a reboot, and then gives each display its own focus and keyguard, a mirror's first: a first match there
 * reads a window long gone, or a display with nothing on it. Both go, whatever else is read, as where a line lives changes
 * between releases. Nothing anchors the display's line: a Xiaomi prints it on the end of another.
 */
const OTHER_DISPLAY = '/Display: mDisplayId=[1-9]/,/Display: mDisplayId=0|^WINDOW MANAGER/';
const ITS_OWN = `-e '${OTHER_DISPLAY}{/Display: mDisplayId=0|^WINDOW MANAGER/!d;}'`;
const LIVE_DUMP = `dumpsys window | sed -E -e '/^WINDOW MANAGER LAST ANR/,/^WINDOW MANAGER POLICY/d' ${ITS_OWN}`;

/** The window that has the focus, as it is now. */
export const FOCUS_READ = `${LIVE_DUMP} | grep -m1 mCurrentFocus`;
/** The activity in front, as it is now: it stays the app's while a window of the system's has the focus. */
export const FOCUSED_APP_READ = `dumpsys window displays 2>/dev/null | sed -E ${ITS_OWN} | grep -m1 mFocusedApp`;
/** Whether the keyguard shows, as it is now. */
export const KEYGUARD_READ = `${LIVE_DUMP} | grep -m1 -E 'isKeyguardShowing=|mShowingLockscreen='`;
