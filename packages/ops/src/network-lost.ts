import { callClient, type NetworkAnswer } from '@appdyno/core';
import { WINDOW } from './context-options.js';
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

/** How long what a device was asked beside a list stands for a person's window, which reads the list as each request comes. */
const STANDS_MS = 2_500;

/** What each device last said beside its capture's list, and when. */
const beside = new Map<
  string,
  Pick<NetworkAnswer, 'note' | 'lacks'> & { since: number; at: number }
>();

/** What stands beside a capture's list for the window that reads it now: none where its device is to be asked. */
export function standing(serial: string, c: Capture) {
  const was = callClient() === WINDOW ? beside.get(serial) : undefined;
  return was?.since === c.since && Date.now() - was.at < STANDS_MS ? was : undefined;
}

/** An answer read with nothing asked of the device, with what it said a moment before. */
export const withStanding = (
  a: NetworkAnswer,
  { note, lacks }: Pick<NetworkAnswer, 'note' | 'lacks'>,
): NetworkAnswer => {
  // that nothing has ended yet stands until something does
  const said = a.entries.some((e) => !e.inFlight) ? lacks : note;
  return { ...(said && { note: said }), ...(lacks && { lacks }), ...a };
};

/** What a device said beside its capture's list, kept for the reads that come at once after. */
export function stands(serial: string, c: Capture, { note, lacks }: NetworkAnswer) {
  beside.set(serial, {
    since: c.since,
    at: Date.now(),
    ...(note && { note }),
    ...(lacks && { lacks }),
  });
}
