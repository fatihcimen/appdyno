import { sleep } from '@appdyno/core';
import { DeviceError, LOCKED_HINT, type ParamsOf, type ResultOf } from '@appdyno/protocol';
import { FREE_RECORDINGS, HOLD_RECORDINGS } from './record.js';
import { KEYGUARD_READ } from './window-dump.js';

/** How long the keyguard gets to bring up its credential's entry, and to go once the passcode is confirmed. */
const ENTRY_MS = 2_000;
const GOES_MS = 5_000;
const LOOK_MS = 250;

type Shell = (command: string) => Promise<string>;
/** The agent's `passcode.type`, past the span's wait: with no keys its check alone. */
type Agent = (params: ParamsOf<'passcode.type'>) => Promise<{ result: ResultOf<'passcode.type'> }>;

/** How the device's lock stands, by the system's own word, in one command with no secret in it. */
export const LOCK_READ = [
  "dumpsys power | grep -m1 'mWakefulness='",
  KEYGUARD_READ,
  'u=$(am get-current-user); echo "user state: $(am get-started-user-state $u)"',
  "dumpsys lock_settings | grep -m1 -iE 'CredentialType'",
].join('; ');

export type LockRead = {
  awake: boolean;
  /** The keyguard is up. */
  showing: boolean;
  /** The user's storage is unlocked: a person has unlocked it once since it started. */
  opened: boolean;
  credential: 'pin' | 'password' | 'pattern' | 'none';
};

/** What `LOCK_READ` says; undefined where any of it is not said in so many words. */
export function lockOf(out: string): LockRead | undefined {
  const showing = /isKeyguardShowing=(true|false)|mShowingLockscreen=(true|false)/.exec(out);
  const user = /user state: (RUNNING_UNLOCKED|RUNNING_LOCKED|RUNNING_UNLOCKING)/.exec(out)?.[1];
  const credential = /CredentialType: (\w+)/i.exec(out)?.[1]?.toLowerCase();
  if (!out.includes('mWakefulness=') || !showing || !user) return undefined;
  if (
    credential !== 'pin' &&
    credential !== 'password' &&
    credential !== 'pattern' &&
    credential !== 'none'
  )
    return undefined;
  return {
    awake: out.includes('mWakefulness=Awake'),
    showing: (showing[1] ?? showing[2]) === 'true',
    opened: user === 'RUNNING_UNLOCKED',
    credential,
  };
}

const locked = (why: string) => new DeviceError('DEVICE_LOCKED', why, LOCKED_HINT);

/** The window with the focus, then every window from the top: its title, whose it is, its type and whether it shows. */
export const WINDOWS_READ =
  "dumpsys window | grep -m1 'mCurrentFocus='; " +
  "dumpsys window windows | grep -E '^  Window #|package=|ty=|^    isVisible='";

/**
 * Window types only the system adds, and the keyboard it bound: its bars, their panels, the keyboard. A launcher may
 * draw the navigation bar (API 37's taskbar), and only by the system's leave.
 */
const SYSTEM_TYPES = new Set([
  'NAVIGATION_BAR',
  'NAVIGATION_BAR_PANEL',
  'STATUS_BAR',
  'INPUT_METHOD',
  'INPUT_METHOD_DIALOG',
]);

/**
 * What `WINDOWS_READ` says shows over the window with the focus, the keyguard's, that is neither the system UI's nor of
 * those types: by its title, or why none can be said; undefined where nothing does.
 */
export function overLock(out: string): string | undefined {
  const focus = /mCurrentFocus=Window\{(\w+) /.exec(out)?.[1];
  if (!focus) return 'no window has the focus';
  for (const block of out.split(/^ {2}Window #\d+ /m).slice(1)) {
    const [, id, title = '?'] = /^Window\{(\w+) u\d+ ([^}]*)\}/.exec(block) ?? [];
    if (id === focus) return undefined;
    const type = / ty=(\w+)/.exec(block)?.[1] ?? '';
    if (!block.includes('isVisible=true') || SYSTEM_TYPES.has(type)) continue;
    if (/package=com\.android\.systemui\s/.test(block)) continue;
    return `${title}, a window of ${/package=(\S+)/.exec(block)?.[1] ?? 'no package said'},`;
  }
  return 'the window with the focus is not among those shown';
}

/** Until `what` holds, looked at every `LOOK_MS` for about `ms`: whether it held. */
async function within(ms: number, what: () => Promise<boolean>) {
  for (let looks = 0; looks < ms / LOOK_MS; looks++) {
    if (await what()) return true;
    await sleep(LOOK_MS);
  }
  return what();
}

/**
 * The saved passcode on an Android device's own keyguard (`Device.typePasscode`). The system says the keyguard is up
 * behind a PIN or a password, and that a person has unlocked the device once since it started; every recording of the
 * device is held between two of its segments, as a frame would show each key, and nothing else may record its screen;
 * the screen is woken and the keyguard asked for its entry; the agent then finds that entry in front, taking keys and
 * showing no wait, and nothing shows over it but the system's own windows. Only then is the passcode read, and the
 * agent types it. A device whose keyguard
 * is not up, read so, is `not locked`, and one that could not be read is refused.
 */
export async function typeOnKeyguard(
  serial: string,
  sh: Shell,
  agent: Agent,
  secret: () => Promise<string>,
) {
  const now = async () => lockOf(await sh(LOCK_READ));
  const ask = async (keys?: string) => (await agent(keys ? { keys } : {})).result;
  const first = await now();
  if (!first) throw locked(`how the lock of ${serial} stands could not be read`);
  if (!first.showing || first.credential === 'none') return 'not locked' as const;
  if (first.credential === 'pattern')
    throw locked(`the lock of ${serial} is a pattern, which a saved passcode cannot type`);
  if (!first.opened)
    throw locked(
      `${serial} has not been unlocked since it started, and a lock screen then is not one to type on: a person unlocks it once`,
    );
  const held = await sh(HOLD_RECORDINGS);
  try {
    if (!held.includes('held'))
      throw locked(
        `something records the screen of ${serial}: the saved passcode is not typed while it does`,
      );
    if (!first.awake) await sh('input keyevent KEYCODE_WAKEUP');
    // a screen just woken may have no window in front for a moment: the agent's last refusal is said if it stays
    let refused: Error | undefined;
    const entry = () =>
      ask().then(
        (r) => r.entry === true,
        (e: unknown) => {
          if (e instanceof Error) refused = e;
          return false;
        },
      );
    if (!(await entry())) {
      await sh('wm dismiss-keyguard');
      if (!(await within(ENTRY_MS, entry)))
        throw (
          refused ??
          locked(`the lock screen of ${serial} did not bring up its PIN or password entry`)
        );
    }
    const over = overLock(await sh(WINDOWS_READ));
    if (over) throw locked(`${over} is over the lock screen of ${serial}`);
    // a lock screen that confirms by itself is gone before Enter, which the agent then holds back: it is asked all the same
    await ask(await secret());
    const gone = await within(GOES_MS, async () => (await now())?.showing === false);
    return gone ? ('unlocked' as const) : ('still locked' as const);
  } finally {
    await sh(FREE_RECORDINGS).catch(() => undefined);
  }
}
