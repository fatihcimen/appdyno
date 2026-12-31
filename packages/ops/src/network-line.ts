import { onLine, type NetworkEntry } from '@appdyno/core';
import { streamPart } from './network-messages.js';

/** What a rule or the throttle did to a request, as its line says it. */
const HOW: Record<string, (e: NetworkEntry) => string> = {
  mocked: () => 'mocked',
  failed: () => 'failed by a rule',
  delayed: () => 'delayed by a rule',
  sent: (e) => `sent to ${e.to ?? 'another host'}`,
  changed: (e) => `changed by a rule${e.unset ? `; not set: ${e.unset}` : ''}`,
  lost: () => 'lost by the throttle',
  unmatched: () => 'failed: no rule took it',
  passed: () => 'host only: the app takes no certificate of the capture',
  resent: (e) =>
    e.again === undefined
      ? 'sent from this Mac'
      : `sent again from this Mac, of request ${e.again}`,
  held: (e) => (e.held?.startsWith('not held') ? e.held : `held, ${e.held ?? 'let go'}`),
};
/** Why a rule that asks what a body holds did not look in it. */
export const UNREAD_BODY =
  'a body over 4 MB is not read, nor one compressed or sent in parts that could not be read whole';
export const howOf = (e: NetworkEntry) =>
  `${e.how ? ` [${HOW[e.how]?.(e) ?? e.how}]` : ''}${e.unasked ? ` [rule ${e.unasked} did not look in its body: ${UNREAD_BODY}]` : ''}`;

/** How long a request has been under way, as a person says it. */
export const since = (ms = 0) => (ms < 10_000 ? `${ms} ms` : `${Math.round(ms / 1000)} s`);

/** A request, or a count, as one line; a request whose headers and bodies can be asked for starts with its id. */
export const line = (e: NetworkEntry, ids = false) =>
  e.inFlight
    ? `${ids && e.id !== undefined ? `${e.id} ` : ''}${e.method ?? 'GET'} ${e.url ?? ''} ${e.kind ? 'open' : 'in flight'} ${since(e.ms)}${streamPart(e)}`
    : e.url
      ? `${ids && e.id !== undefined ? `${e.id} ` : ''}${e.method ?? 'GET'} ${e.url}${e.status ? ` ${e.status}` : ''}${e.ms !== undefined ? ` ${e.ms} ms` : ''}${e.bytes !== undefined ? ` ${e.bytes} B` : ''}${streamPart(e)}${e.error ? ` failed: ${e.error}` : ''}${howOf(e)}`
      : `${e.direction ?? ''} ${e.host ?? ''}: ${e.packets !== undefined ? `${e.packets} packets, ` : ''}${e.bytes ?? 0} B`.trim();

/** A request's line as it is shown: its address, its query with it, and why it failed, which may quote it. */
export const shownEntry = (e: NetworkEntry, show: (text: string) => string): NetworkEntry => ({
  ...e,
  ...(e.url && { url: onLine(show(e.url)) }),
  ...(e.error && { error: onLine(show(e.error)) }),
});
