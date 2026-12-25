import { pause, type InputEvent, type Screen } from '@appdyno/core';

/** The least rest between reads: the device has an app to run. */
const GAP_MS = 150;
/** The most rest between reads of a screen that stands still: each read costs the app and the Mac. */
const STILL_MS = 1_000;
/** No read starts this soon after a finger lifts, when the app is answering it. */
const QUIET_MS = 100;
/** How often a follower held back looks again. */
const HELD_MS = 50;

export type FollowPort = {
  read(): Promise<Screen>;
  /** Whether a read may start now: one wakes a dark screen, and a measure's numbers are not to pay for it. */
  may(): boolean;
  /** Whether each change must be seen as it comes, as for steps recorded: a screen that stands still is read as often. */
  closely(): boolean;
  failed(e: Error): void;
};

/**
 * What is on a device's screen, kept up to date beside a person's touches and never in front of them: a touch has
 * gone by the time a screen is asked of this, and nothing a touch waits for is read here. The screen a touch aimed
 * at is the one before it, which no read after the touch can give.
 */
export function followScreen(o: FollowPort) {
  let wanted = false;
  let running: Promise<void> | undefined;
  let newest: { screen: Screen; began: number } | undefined;
  let reading: Promise<Screen | undefined> | undefined;
  let fingerDown = false;
  let lastInput = 0;
  /** When the window last changed the screen itself; `wake` ends the rest after a read. */
  let changedAt = 0;
  let wake: () => void = () => undefined;
  /** The rest after a read: longer each time the screen stands as it was, short again once it moves or is touched. */
  let gap = GAP_MS;

  const readOnce = async () => {
    const began = Date.now();
    reading = o.read().then(
      (screen) => {
        const still = newest?.screen.hash === screen.hash && !o.closely();
        gap = still ? Math.min(STILL_MS, gap * 2) : GAP_MS;
        newest = { screen, began };
        return screen;
      },
      (e: unknown) => {
        o.failed(e instanceof Error ? e : new Error(String(e)));
        return undefined;
      },
    );
    await reading;
    reading = undefined;
    // a slow device reads at most half of the time, but what the window itself or a person changed is read again at once
    if (Math.max(changedAt, lastInput) > began) {
      gap = GAP_MS;
      return;
    }
    await new Promise<void>((done) => {
      const rest = setTimeout(done, Math.max(gap, Date.now() - began));
      wake = () => {
        clearTimeout(rest);
        done();
      };
    });
  };

  const loop = async () => {
    while (wanted) {
      const held = !o.may() || fingerDown || Date.now() - lastInput < QUIET_MS;
      if (held) await pause(HELD_MS);
      else await readOnce();
    }
    running = undefined;
  };

  return {
    /** Reads run while something needs them, and only then. */
    want(on: boolean) {
      wanted = on;
      if (on) running ??= loop();
    },

    /** The window changed the screen, as by a turn: a read slowed by it, or the rest after one, holds the next back no more. */
    changed() {
      changedAt = Date.now();
      gap = GAP_MS;
      wake();
    },

    /** Input came: the next read waits for the hand to leave, and no longer, as the next touch aims at what it moved. */
    touched(e: InputEvent) {
      fingerDown = e.kind === 'touch' && e.p !== 2;
      lastInput = Date.now();
      gap = GAP_MS;
      wake();
    },

    /**
     * What a person sees as this input comes, to be asked in the same tick: the newest read since the last input, else
     * the one under way, as that began before this input took effect, else the newest there is.
     */
    seen: (): Promise<Screen | undefined> => {
      if (newest && newest.began >= lastInput) return Promise.resolve(newest.screen);
      const last = newest?.screen;
      return reading ? reading.then((s) => s ?? last) : Promise.resolve(last);
    },

    latest: () => newest?.screen,

    /** When the read `latest` is from began; 0 with none. */
    latestAt: () => newest?.began ?? 0,

    /** The first screen there is: what a start waits for, and refuses with if a read fails. */
    async first(): Promise<Screen> {
      return newest?.screen ?? o.read();
    },
  };
}
