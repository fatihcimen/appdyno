import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { sleep } from '@appdyno/core';
import { DeviceError, LOCKED_HINT } from '@appdyno/protocol';

/** How long Home takes to bring up the lock screen's keypad. */
const KEYPAD_MS = 1_000;
/** How long the phone is asked whether it opened after the last key, and how often. */
const OPENS_MS = 5_000;
const ASK_MS = 500;

/** What typing the saved passcode on an iPhone goes through. */
export type PhoneLock = {
  /** Whether the phone wants its passcode, in `devicectl`'s own words: undefined where they say neither. */
  wanted(): Promise<boolean | undefined>;
  /** Whether a recording of the phone runs now, in any process of this Mac. */
  recorded(): Promise<boolean>;
  /** The runner's check: whether the lock screen's keypad is up; refused where the lock screen is not in front. */
  entry(): Promise<boolean>;
  /** Home, pressed by the runner. */
  home(): Promise<void>;
  /** The keys pressed on the keypad by the runner: false where it did not press the last, which confirms. */
  type(keys: string): Promise<boolean>;
};

const locked = (why: string) => new DeviceError('DEVICE_LOCKED', why, LOCKED_HINT);

/**
 * The saved passcode on an iPhone's own lock screen, by its runner (`Device.typePasscode`). The phone wants its
 * passcode by `devicectl`, no recording of it runs, as a frame would show each key pressed, and the runner finds its
 * lock screen in front with its keypad, which Home brings up. Only then is the passcode read, and the phone then asked
 * until it opens.
 */
export async function typeOnPhone(serial: string, lock: PhoneLock, secret: () => Promise<string>) {
  const wanted = await lock.wanted();
  if (wanted === undefined)
    throw locked(`devicectl did not say whether ${serial} wants its passcode`);
  if (!wanted) return 'not locked' as const;
  if (await lock.recorded())
    throw locked(
      `a recording of ${serial} runs, whose frames would show each key: the saved passcode is not typed while one does`,
    );
  if (!(await lock.entry())) {
    await lock.home();
    await sleep(KEYPAD_MS);
    if (!(await lock.entry()))
      throw locked(`the lock screen of ${serial} did not bring up its keypad`);
  }
  if (!(await lock.type(await secret()))) return 'still locked' as const;
  for (let asked = 0; asked < OPENS_MS / ASK_MS; asked++) {
    await sleep(ASK_MS);
    if ((await lock.wanted()) === false) return 'unlocked' as const;
  }
  return 'still locked' as const;
}

const exec = promisify(execFile);

/**
 * Whether a recording of the phone runs on this Mac, by its stream (`appdyno mirror --headless`) or by `devicectl`;
 * one that cannot be looked for is taken to run.
 */
export const phoneRecorded = (udid: string) => {
  const id = udid.replace(/[^\w-]/g, '.');
  return exec('pgrep', [
    '-f',
    `mirror --device ${id} --headless|screen-record --device ${id}`,
  ]).then(
    () => true,
    (e: unknown) => (e as { code?: unknown }).code !== 1,
  );
};
