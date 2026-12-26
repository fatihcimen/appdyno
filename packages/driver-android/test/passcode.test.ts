import { DeviceError } from '@appdyno/protocol';
import { describe, expect, it, vi } from 'vitest';
import { LOCK_READ, lockOf, overLock, typeOnKeyguard, WINDOWS_READ } from '../src/passcode.js';
import { FREE_RECORDINGS, HOLD_RECORDINGS } from '../src/record.js';

// the waits for the entry and for the keyguard to go are a real device's: none here
vi.mock(import('@appdyno/core'), async (actual) => ({
  ...(await actual()),
  sleep: () => Promise.resolve(),
}));

const read = ({
  awake = true,
  showing = true,
  user = 'RUNNING_UNLOCKED',
  credential = 'PIN',
} = {}) =>
  [
    `  mWakefulness=${awake ? 'Awake' : 'Asleep'}`,
    `    isKeyguardShowing=${String(showing)}`,
    `user state: ${user}`,
    `CredentialType: ${credential}`,
  ].join('\n');

/** A device behind `right`, as its shell and agent answer; what was sent to it, in order, keys by their count. */
function device(
  right: string,
  over: {
    lock?: Parameters<typeof read>[0];
    held?: string;
    entry?: 'up' | 'by dismiss' | 'never';
    refusal?: DeviceError;
    confirmed?: boolean;
    windows?: string;
  } = {},
) {
  const sent: string[] = [];
  let showing = over.lock?.showing ?? true;
  let entry = over.entry === 'up';
  const sh = (command: string) => {
    if (command === LOCK_READ) return Promise.resolve(read({ ...over.lock, showing }));
    if (command === WINDOWS_READ) return Promise.resolve(over.windows ?? KEYGUARD_WINDOWS);
    sent.push(
      command === HOLD_RECORDINGS ? 'hold' : command === FREE_RECORDINGS ? 'free' : command,
    );
    if (command === 'wm dismiss-keyguard') entry = over.entry !== 'never';
    return Promise.resolve(command === HOLD_RECORDINGS ? (over.held ?? 'held\n') : '');
  };
  const answer = (result: { entry?: boolean; confirmed?: boolean }) => Promise.resolve({ result });
  const agent = ({ keys }: { keys?: string }) => {
    if (over.refusal) return Promise.reject(over.refusal);
    if (keys === undefined) return answer({ entry });
    sent.push(`keys ${String(keys.length)}`);
    // a lock screen that confirms by itself opens on the right one with no Enter
    if (keys === right) showing = false;
    return answer({ confirmed: over.confirmed ?? true });
  };
  return { sh, agent, sent };
}

const asked = () => vi.fn(() => Promise.resolve('482915'));

/** What `WINDOWS_READ` read on API 37's emulator at its PIN's bouncer: the launcher draws the navigation bar. */
const KEYGUARD_WINDOWS = `  mCurrentFocus=Window{46f08e9 u0 NotificationShade}
  Window #0 Window{e9466f2 u0 ScreenDecorOverlayBottom}:
    mOwnerUid=10199 showForAllUsers=true package=com.android.systemui appop=NONE
    mAttrs={(0,0)(fillxwrap) gr=BOTTOM CENTER_VERTICAL sim={adjust=pan} layoutInDisplayCutoutMode=always ty=NAVIGATION_BAR_PANEL fmt=TRANSLUCENT
    mViewVisibility=0x0 mHaveFrame=true mObscured=false
    isVisible=true
  Window #1 Window{efb76bd u0 DisplayBackGestureHandler 0}:
    mOwnerUid=10199 showForAllUsers=true package=com.android.systemui appop=NONE
    mAttrs={(0,0)(276x704) sim={adjust=pan} ty=NAVIGATION_BAR_PANEL fmt=TRANSLUCENT
    mViewVisibility=0x8 mHaveFrame=true mObscured=false
    isVisible=false
  Window #2 Window{6632d92 u0 Taskbar}:
    mOwnerUid=10198 showForAllUsers=true package=com.google.android.apps.nexuslauncher appop=NONE
    mAttrs={(0,0)(fillx63) gr=BOTTOM CENTER_VERTICAL sim={adjust=nothing} layoutInDisplayCutoutMode=always ty=NAVIGATION_BAR fmt=TRANSLUCENT receive insets ignoring z-order
    mViewVisibility=0x0 mHaveFrame=true mObscured=false
    isVisible=true
  Window #3 Window{46f08e9 u0 NotificationShade}:
    mOwnerUid=10199 showForAllUsers=true package=com.android.systemui appop=NONE
    mAttrs={(0,0)(fillxfill) gr=TOP CENTER_VERTICAL sim={adjust=pan} layoutInDisplayCutoutMode=always ty=NOTIFICATION_SHADE fmt=TRANSLUCENT
    mViewVisibility=0x0 mHaveFrame=true mObscured=false
    isVisible=true
  Window #4 Window{ba730b0 u0 StatusBar}:
    mOwnerUid=10199 showForAllUsers=true package=com.android.systemui appop=NONE
    mAttrs={(0,0)(fillx128) gr=TOP CENTER_VERTICAL sim={adjust=pan} layoutInDisplayCutoutMode=always ty=STATUS_BAR fmt=TRANSLUCENT
    mViewVisibility=0x0 mHaveFrame=true mObscured=false
    isVisible=true
`;

/** An app's overlay shown over the keyguard. */
const OVERLAID = KEYGUARD_WINDOWS.replace(
  '  Window #0 ',
  `  Window #0 Window{abc123 u0 dev.example.overlay}:
    mOwnerUid=10250 showForAllUsers=false package=dev.example appop=SYSTEM_ALERT_WINDOW
    mAttrs={(0,0)(fillxfill) sim={adjust=pan} ty=APPLICATION_OVERLAY fmt=TRANSLUCENT
    mViewVisibility=0x0 mHaveFrame=true mObscured=false
    isVisible=true
  Window #9 `,
);

describe('what shows over the keyguard', () => {
  it("is nothing but the system UI's and the windows only the system adds, a launcher's navigation bar among them", () => {
    expect(overLock(KEYGUARD_WINDOWS)).toBeUndefined();
  });

  it("is an app's window shown over it, named, and one hidden is none", () => {
    expect(overLock(OVERLAID)).toBe('dev.example.overlay, a window of dev.example,');
    expect(overLock(OVERLAID.replace('isVisible=true', 'isVisible=false'))).toBeUndefined();
  });

  it('is said where the window with the focus is not read, or not found', () => {
    expect(overLock(KEYGUARD_WINDOWS.replace(/^.*mCurrentFocus.*$/m, ''))).toBe(
      'no window has the focus',
    );
    expect(
      overLock(
        KEYGUARD_WINDOWS.replace('Window{46f08e9 u0 NotificationShade}:', 'Window{1 u0 X}:'),
      ),
    ).toBe('the window with the focus is not among those shown');
  });
});

describe('what the system says of the lock', () => {
  it('is read in so many words, and nothing it does not say is guessed', () => {
    expect(lockOf(read())).toEqual({
      awake: true,
      showing: true,
      opened: true,
      credential: 'pin',
    });
    expect(lockOf(read({ awake: false, user: 'RUNNING_LOCKED', credential: 'Password' }))).toEqual({
      awake: false,
      showing: true,
      opened: false,
      credential: 'password',
    });
    expect(lockOf(read({ credential: 'SomethingNew' }))).toBeUndefined();
    expect(lockOf(read().replace(/user state.*/, 'user state: '))).toBeUndefined();
    expect(lockOf('')).toBeUndefined();
  });

  it('is read by one command with nothing of the passcode in it', () => {
    expect(LOCK_READ).not.toMatch(/\d{4}/);
  });
});

describe('typing the saved passcode on an Android keyguard', () => {
  it('holds recordings, wakes it, brings up the entry, reads the passcode only then, and frees them', async () => {
    const d = device('482915', { lock: { awake: false }, entry: 'by dismiss' });
    const secret = asked();
    expect(await typeOnKeyguard('emulator-5554', d.sh, d.agent, secret)).toBe('unlocked');
    expect(d.sent).toEqual([
      'hold',
      'input keyevent KEYCODE_WAKEUP',
      'wm dismiss-keyguard',
      'keys 6',
      'free',
    ]);
    expect(secret).toHaveBeenCalledOnce();
  });

  it('says a wrong one left it locked, and frees the recordings', async () => {
    const d = device('000000', { entry: 'up' });
    expect(await typeOnKeyguard('emulator-5554', d.sh, d.agent, asked())).toBe('still locked');
    expect(d.sent).toEqual(['hold', 'keys 6', 'free']);
  });

  it('asks the keyguard after a confirm the agent held back, as one that confirms by itself is gone by then', async () => {
    const wrong = device('000000', { entry: 'up', confirmed: false });
    expect(await typeOnKeyguard('emulator-5554', wrong.sh, wrong.agent, asked())).toBe(
      'still locked',
    );
    const right = device('482915', { entry: 'up', confirmed: false });
    expect(await typeOnKeyguard('emulator-5554', right.sh, right.agent, asked())).toBe('unlocked');
  });

  it.each([
    ['no keyguard is up', { showing: false }],
    ['it has no credential', { credential: 'None' }],
  ])('types nothing and reads no passcode where %s', async (_, lock) => {
    const d = device('482915', { lock });
    const secret = asked();
    expect(await typeOnKeyguard('emulator-5554', d.sh, d.agent, secret)).toBe('not locked');
    expect(secret).not.toHaveBeenCalled();
    expect(d.sent).toEqual([]);
  });

  it.each([
    ['the lock is a pattern', { lock: { credential: 'Pattern' } }, /is a pattern/],
    [
      'it has not been unlocked since it started',
      { lock: { user: 'RUNNING_LOCKED' } },
      /has not been unlocked since it started/,
    ],
    ['something else records its screen', { held: 'still\n' }, /something records the screen/],
    [
      'no entry comes up',
      { entry: 'never' as const },
      /did not bring up its PIN or password entry/,
    ],
    [
      'the agent finds no lock screen in front',
      { refusal: new DeviceError('DEVICE_LOCKED', 'another window is over the lock screen') },
      /another window is over the lock screen/,
    ],
    [
      'the lock screen says to wait',
      {
        refusal: new DeviceError(
          'DEVICE_LOCKED',
          'its lock screen says to wait before another try',
        ),
      },
      /says to wait/,
    ],
  ])('refuses before the passcode is read where %s', async (_, over, said) => {
    const d = device('482915', over);
    const secret = asked();
    await expect(typeOnKeyguard('emulator-5554', d.sh, d.agent, secret)).rejects.toThrow(said);
    expect(secret).not.toHaveBeenCalled();
    expect(d.sent.filter((s) => s.startsWith('keys'))).toEqual([]);
    // what was held is let go
    if (d.sent.includes('hold')) expect(d.sent.at(-1)).toBe('free');
  });

  it('refuses a lock it cannot read, rather than take it as open', async () => {
    const d = device('482915');
    const sh = (c: string) => (c === LOCK_READ ? Promise.resolve('') : d.sh(c));
    await expect(typeOnKeyguard('emulator-5554', sh, d.agent, asked())).rejects.toThrow(
      /could not be read/,
    );
  });
});
