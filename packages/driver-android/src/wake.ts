import { sleep } from '@appdyno/core';
import { DeviceError, LOCKED_HINT } from '@appdyno/protocol';
import { FOCUS_READ, KEYGUARD_READ } from './window-dump.js';

/** How long a phone just woken gets for its focus to hold, and how long it must hold. */
const WAKE_FOCUS_MS = 5_000;
const WAKE_STEADY_MS = 600;

type Shell = (command: string) => Promise<string>;

/**
 * A key no app has a use for. Android counts it as a person's, so a lit screen's timeout starts again with it, as with
 * neither KEYCODE_WAKEUP, a read nor an app's start: a phone whose 60 s had 2 s left went dark in a measure or a watch.
 */
const STAY_LIT = 'input keyevent 0';
const WAKE = 'input keyevent KEYCODE_WAKEUP';

/** A dark screen lit, or a lit one's timeout started again, in one round trip. */
export const LIGHT = `case "$(dumpsys power 2>/dev/null | grep -m1 'mWakefulness=')" in *=Awake*) ${STAY_LIT};; *) ${WAKE};; esac`;

/**
 * A screen that went dark or locked comes back: wake it, dismiss a keyguard without a credential, and
 * swipe it up when dismissing did not work. One lit already stays so for the whole of its timeout. Says what it did; a
 * locked device with a PIN stays locked.
 */
export async function wakeScreen(
  shell: Shell,
  screen: () => { w: number; h: number } | undefined,
): Promise<{ woke: boolean; unlocked: boolean; locked: boolean }> {
  const state = async () => {
    const out = await shell(`dumpsys power | grep -m1 'mWakefulness='; ${KEYGUARD_READ}`);
    return {
      awake: out.includes('mWakefulness=Awake'),
      locked: /isKeyguardShowing=true|mShowingLockscreen=true/.test(out),
    };
  };
  let s = await state();
  let woke = false;
  let unlocked = false;
  if (!s.awake) {
    await shell(WAKE);
    await sleep(400);
    woke = true;
    s = await state();
  }
  if (s.locked) {
    await shell('wm dismiss-keyguard');
    await sleep(600);
    s = await state();
    if (s.locked) {
      const w = screen() ?? { w: 1080, h: 2400 };
      await shell(
        `input swipe ${Math.round(w.w / 2)} ${Math.round(w.h * 0.9)} ${Math.round(w.w / 2)} ${Math.round(w.h * 0.3)} 250`,
      );
      await sleep(600);
      s = await state();
    }
    unlocked = !s.locked;
  } else if (!woke) await shell(STAY_LIT);
  if (woke || unlocked) await focusSteady(shell);
  return { woke, unlocked, locked: s.locked };
}

/**
 * A phone just woken has the app on its screen before the app can take a touch: a Xiaomi passes through no focus
 * and its launcher, and a touch meanwhile reaches no window. Until the focus has held for a moment. `held`: a focus
 * there already, whose loss is a screen gone dark or a window gone, said at once (false) and not waited out.
 */
export async function focusSteady(shell: Shell, held = false) {
  const end = Date.now() + WAKE_FOCUS_MS;
  let last = '';
  let since = Date.now();
  while (Date.now() < end) {
    const focus = await currentFocus(shell);
    if (!focus && held) return false;
    if (!focus || focus !== last) {
      last = focus;
      since = Date.now();
    } else if (Date.now() - since >= WAKE_STEADY_MS) return true;
    await sleep(150);
  }
  return true;
}

/** What a screen locked behind a credential says: no tool can answer it. */
export const lockedError = (serial: string) =>
  new DeviceError(
    'DEVICE_LOCKED',
    `${serial} is locked behind its PIN, pattern or password`,
    LOCKED_HINT,
  );

/** The window that has the focus; none between windows and on a dark screen. */
export async function currentFocus(shell: Shell): Promise<string> {
  const focus = /mCurrentFocus=(.*)/.exec(await shell(FOCUS_READ))?.[1];
  return focus === undefined || focus === 'null' ? '' : focus;
}
