import { measureClock, type Device } from '@appdyno/core';

/** How long what was measured of a clock holds: a device sets its own anew now and then. */
const HOLDS_MS = 5 * 60_000;
/** Each takes some 25 ms on a phone: the quickest of these is within about 15 ms. */
const READS = 4;

/**
 * A device's clock against this Mac's, which a person's touches, the agents' calls and the readings are timed by: an
 * emulator's was 480 ms behind and a phone's 350, so that a crash stood before the touch that made it.
 */
function clockOf({ passive }: Device) {
  let measured: { at: number; ahead: Promise<number> } | undefined;
  const stamps = new Map<number, number>();

  /** How far it is ahead of this Mac's, in ms: none for a device that cannot say it cheaply, as an iPhone. */
  const ahead = (): Promise<number> => {
    if (!passive) return Promise.resolve(0);
    if (!measured || Date.now() - measured.at > HOLDS_MS) {
      const read = measureClock(() => passive.wallClock(), Date.now, READS);
      const offset = read.then(
        (r) => Math.round(r.offsetMs),
        () => 0,
      );
      measured = { at: Date.now(), ahead: offset };
    }
    return measured.ahead;
  };

  return {
    ahead,
    /** A stamp of the device's as this Mac's clock has it, the same each time: one crash is told by more than one reader. */
    async stamp(at: number): Promise<number> {
      const now = stamps.get(at) ?? at - (await ahead());
      stamps.set(at, now);
      return now;
    },
  };
}

const clocks = new WeakMap<object, ReturnType<typeof clockOf>>();

/** One for a device, whoever asks. */
export function deviceClock(device: Device) {
  const known = clocks.get(device) ?? clockOf(device);
  clocks.set(device, known);
  return known;
}
