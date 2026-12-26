import type { Capture } from '@appdyno/ops';
import type { keptRequests } from './window-network-keep.js';

/** How often a probe's or appdyno's proxy's requests are read while the pane shows: each writes them to a file on this Mac. */
const PROBE_LOOK_MS = 3_000;
/** And while a rule holds what it takes: a person sees a held request with most of its time left to edit it. */
const HOLD_LOOK_MS = 1_000;
/** Whether a capture's rules hold what they take, by their lines. */
const holding = (c: Capture | undefined) =>
  c?.rules?.some((l) => /(^| )hold( |=|$)/.test(l)) === true;

/** The capture read again and again while the pane shows, faster while a rule holds requests. */
export function pace(read: () => Promise<void>) {
  let looking: NodeJS.Timeout | undefined;
  let every = PROBE_LOOK_MS;
  const paceOf = (c: Capture) => (holding(c) ? HOLD_LOOK_MS : PROBE_LOOK_MS);
  const quiet = () => {
    clearInterval(looking);
    looking = undefined;
  };
  const begin = (c: Capture) => {
    quiet();
    every = paceOf(c);
    looking = setInterval(() => void read(), every);
  };
  return {
    quiet,
    begin,
    /** A hold rule set or taken out since the pane began to look changes how often it is read. */
    keep: (c: Capture) => {
      if (looking && paceOf(c) !== every) begin(c);
    },
  };
}

/**
 * Where a person cleared the list, which a read begins after: a request of the capture it was cleared in alone, as the
 * next one numbers its own anew.
 */
export function clearedList(keeps: ReturnType<typeof keptRequests>) {
  let cleared: { since: number | undefined; id: number } | undefined;
  const to = (since: number | undefined) => (cleared?.since === since ? cleared?.id : undefined);
  return {
    to,
    /** Whether a request is one the list of that capture has or had, as those before a clear are not. */
    lists: (since: number | undefined) => (id: number) => {
      const last = to(since);
      return last === undefined || id > last || keeps.stays(id);
    },
    at: (since: number | undefined, id: number) => {
      cleared = { since, id };
    },
    forget: () => {
      cleared = undefined;
    },
  };
}
