import type { Screen } from '@appdyno/core';

/** A screen that changed is acted on once it has stood still this long, as the Accessibility pane audits it. */
const SETTLED_MS = 1_000;
/** How often it looks at what the window's follower read last. */
const LOOK_MS = 300;

/**
 * What a pane reads again by itself, with no button to press: while on, `changed` is called once for each screen that
 * differs from the one the pane's last read began on and has stood still a while. `busy` holds it back, as a read that
 * runs. The screens are the window's follower's, which reads while the pane wants it.
 */
export function settledScreens(
  latest: (() => Screen | undefined) | undefined,
  changed: () => void,
  busy: () => boolean,
) {
  let readOn: string | undefined;
  /** A read began since it was on: the first screen the follower gives is the one that read began on. */
  let began = false;
  let settled: { hash: string; at: number } | undefined;
  let watching: NodeJS.Timeout | undefined;

  const look = () => {
    const hash = latest?.()?.hash;
    if (!hash) return;
    if (began && readOn === undefined) readOn = hash;
    if (hash !== settled?.hash) {
      settled = { hash, at: Date.now() };
      return;
    }
    if (busy() || hash === readOn || Date.now() - settled.at < SETTLED_MS) return;
    readOn = hash;
    changed();
  };

  return {
    /** A read begins, on the screen shown now. */
    reading() {
      readOn = latest?.()?.hash;
      began = true;
    },
    on(on: boolean) {
      clearInterval(watching);
      watching = undefined;
      settled = undefined;
      began = false;
      readOn = undefined;
      if (!on || !latest) return;
      watching = setInterval(look, LOOK_MS);
      watching.unref();
    },
  };
}
