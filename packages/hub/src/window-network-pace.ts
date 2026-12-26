import { statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Capture } from '@appdyno/ops';
import type { keptRequests } from './window-network-keep.js';

/** How often a capture's log is looked at for more, while its pane shows: a look reads nothing of it. */
const LOOK_MS = 250;
/** How often it is read though its log did not grow, as what its device is asked beside it may have changed. */
const READ_MS = 3_000;
/** How many times as long as a read took it is left alone after one: a list of thousands costs a tenth of the time. */
const REST = 9;

/**
 * How a capture's folder stands: another mark, another list, as its log grew or its rules were changed. None for one
 * that keeps no log on this Mac, as a Flutter app's own profile.
 */
export function logMark(c: Capture | undefined) {
  const log = c?.handle?.log;
  if (typeof log !== 'string') return undefined;
  const size = statSync(log, { throwIfNoEntry: false })?.size ?? 0;
  const told = statSync(join(dirname(log), 'control.json'), { throwIfNoEntry: false });
  return `${size} ${told?.ino ?? 0} ${told?.mtimeMs ?? 0}`;
}

/** The capture read while the pane shows: as soon as its `mark` is another, and else every 3 s. */
export function pace(read: () => Promise<void>, mark: () => string | undefined) {
  let looking: NodeJS.Timeout | undefined;
  let busy = false;
  const quiet = () => {
    clearInterval(looking);
    looking = undefined;
  };
  const begin = () => {
    quiet();
    let seen = mark();
    let last = performance.now();
    let rest = 0;
    looking = setInterval(() => {
      const since = performance.now() - last;
      const now = mark();
      if (busy || (since < READ_MS && (now === seen || since < rest))) return;
      busy = true;
      seen = now;
      const began = performance.now();
      void read()
        .catch(() => undefined)
        .finally(() => {
          busy = false;
          last = performance.now();
          rest = (last - began) * REST;
        });
    }, LOOK_MS);
  };
  return { quiet, begin };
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
