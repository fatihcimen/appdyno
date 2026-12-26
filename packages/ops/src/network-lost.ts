import type { NetworkAnswer } from '@appdyno/core';
import type { Capture, captures as store } from './network-capture.js';

/** An answer with one note more. */
export const noted = (a: NetworkAnswer, m: string) => ({
  ...a,
  note: a.note ? `${a.note}; ${m}` : m,
});

/** Why a list lacks requests for as long as its capture runs, once the way to the proxy was lost. */
const LOST_WAY =
  "the device lost its way to appdyno's proxy for a time (what the app asked for then is not in the list)";

/**
 * An answer that says what its capture lost, `lost` now or as an earlier read found it, which alone was told: the next
 * would take the list for whole.
 */
export function lackingSince(
  captures: typeof store,
  serial: string,
  c: Capture,
  answer: NetworkAnswer,
  lost = answer.lost,
) {
  const kept = lost
    ? captures.update(serial, (x) => (x?.since === c.since ? { ...x, lostUntil: Date.now() } : x))
    : captures.read(serial);
  if (kept?.since !== c.since || kept.lostUntil === undefined) return answer;
  const told = lost ? answer : noted(answer, LOST_WAY);
  // a reason the driver gives holds for the whole list
  return told.lacks ? told : { ...told, lacks: LOST_WAY, lacksUntil: kept.lostUntil };
}
