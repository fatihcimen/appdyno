import type { NetworkVia } from '@appdyno/core';
import { captures, type Capture } from '@appdyno/ops';
import { undoable } from './window-undo.js';

/**
 * A capture a person stopped, begun again as it was: of the same app, by the same way, and with the rules, the speed
 * and what it did with the rest that ended with it. Offered only where any of these did, as Start begins a bare one.
 */
export function startsAgain(
  serial: string,
  was: Capture | undefined,
  start: (via: NetworkVia, bodies: boolean, app: string | undefined) => Promise<void>,
  change: (args: Record<string, unknown>, done: string, picked: boolean) => Promise<void>,
) {
  if (!was) return {};
  const { via, bodies, handle, rules = [], throttle, strict, unmatched } = was;
  const rest = { ...(strict && { strict }), ...(unmatched === 'fail' && { unmatched }) };
  const answers = rules.length > 0 || Object.keys(rest).length > 0;
  if (!answers && !throttle) return {};
  return undoable('networkStop', async () => {
    const app = typeof handle?.app === 'string' ? handle.app : undefined;
    await start(via, bodies === true, app);
    // the start said why it did not
    if (!captures.read(serial)) return;
    // each file a rule answers with is the one it had
    if (answers) await change({ action: 'mock', rules, ...rest }, 'Rules set', true);
    if (throttle) await change({ action: 'throttle', throttle }, 'Speed set', true);
  });
}
