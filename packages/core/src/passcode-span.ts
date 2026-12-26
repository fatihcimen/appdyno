/**
 * The span on a device from before its lock screen is woken until the saved passcode's try has ended: no picture of the
 * screen is taken in it by any call, as a key pressed on a lock screen shows in a picture.
 */
const spans = new Map<string, Promise<unknown>>();

/** `run` with the span on for `serial`, from before it begins and until it has ended, however it ends. */
export async function typingPasscode<T>(serial: string, run: () => Promise<T>): Promise<T> {
  let end!: () => void;
  const span = new Promise<void>((resolve) => (end = resolve));
  spans.set(serial, span);
  try {
    return await run();
  } finally {
    if (spans.get(serial) === span) spans.delete(serial);
    end();
  }
}

/** Waits out a span on `serial`, if one is on: a picture taken after this shows no key of it. */
export async function pastPasscode(serial: string) {
  for (let s = spans.get(serial); s; s = spans.get(serial)) await s;
}
