import { subscribe } from 'node:diagnostics_channel';
import { afterEach, expect } from 'vitest';

/**
 * Every suite on a device, by the config: a read that loses its agent starts another and tries again, so a suite passes
 * over it, as mirror.iphone read 14 of 14 while its runner died on every run. An agent is known to be lost at the next
 * connect, so the test that fails may be the one after, and one lost by a file's last call goes unheard. A process
 * started here has its own, which a suite does not hear.
 */
let lost: unknown[] = [];
let meant = 0;

subscribe('appdyno.agent.lost', (m) => {
  if (meant > 0) meant--;
  else lost.push(m);
});

/**
 * This test ends an agent on purpose: the next one found gone before it ends is what it did. A stop of this process's
 * own (`stopAgent`) is no loss, and is heard as none: it needs no word here.
 */
export const agentMayGo = () => {
  meant++;
};

/** A soak counts each agent lost as a recovery, rather than failing on it: what was heard so far, taken off the list. */
export const takeAgentsLost = () => lost.splice(0).length;

afterEach(() => {
  const gone = lost;
  lost = [];
  // a test's word it did not use goes with it: kept, it would hide the next real loss in the file
  meant = 0;
  expect(gone, 'an agent stopped and a retry hid it').toEqual([]);
});
