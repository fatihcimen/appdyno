import { BODY_CAP, type NetworkDetail, type NetworkEntry } from '@appdyno/core';
import { NOT_TRUSTED } from './proxy/tunnel.js';

/**
 * A connection appdyno's proxy passes on unread, any number of requests in it, as the app takes no certificate of the
 * capture: its host is known and nothing else.
 */
export const hostOnly = (e: NetworkEntry) =>
  e.method === 'CONNECT' &&
  (!!e.inFlight || e.how === 'passed' || e.how === 'sent' || e.error === NOT_TRUSTED);

/** The hosts read by their name alone past the request of id `after`, or on a connection open since before it. */
export const hostsUnread = (entries: NetworkEntry[], after = -1) => [
  ...new Set(
    entries
      .filter((e) => hostOnly(e) && (e.inFlight || (e.id ?? Infinity) > after))
      .flatMap((e) => (e.url && URL.canParse(e.url) ? [new URL(e.url).host] : [])),
  ),
];

export const CERT_REFUSED = 'as the app takes no certificate of the capture';

/** The hosts whose requests a list has not, as an answer's line: a list of none says nothing of them. */
export const unreadLine = (hosts: string[]) =>
  hosts.length > 0
    ? [
        `read by host only, ${CERT_REFUSED}: ${hosts.slice(0, 5).join(', ')}${hosts.length > 5 ? `, and ${String(hosts.length - 5)} more` : ''}`,
      ]
    : [];

/** Types that hold no words to look for: a picture, a sound, a film or a font, whether or not any of it was kept. */
const WORDLESS = /^(image|audio|video|font)\/(?!svg)/i;

const valueOf = (headers: Record<string, string> = {}, name: string) =>
  Object.entries(headers)
    .find(([k]) => k.toLowerCase() === name)?.[1]
    .trim();

/** Of a socket's or a stream's messages, how many were kept, or are no text. */
function lackingMessages(e: NetworkEntry, d: NetworkDetail) {
  const kept = d.messages ?? [];
  const all = Math.max(kept.length, e.messages ? e.messages.in + e.messages.out : 0);
  if (kept.length < all) return `${kept.length} of its ${all} messages were kept`;
  const wordless = kept.filter((m) => m.text === undefined && m.bytes > 0).length;
  if (wordless > 0)
    return `${wordless} of its ${all} messages ${wordless === 1 ? 'is' : 'are'} no text`;
  const cut = kept.filter((m) => m.type === 'text' && m.bytes > Buffer.byteLength(m.text ?? ''));
  return cut.length > 0 ? `${cut.length} of its ${all} messages were kept in part` : undefined;
}

/**
 * Why the words looked for may be in a request though none kept of it has them: its body was cut where a capture stops
 * keeping one, was not kept, is no text, or was sent compressed. None where all of it could be looked in, or where it
 * had none.
 */
export function lacking(
  e: NetworkEntry,
  d: NetworkDetail | undefined,
  side: 'request' | 'response',
): string | undefined {
  if (!d) return 'its headers and bodies were not kept';
  if (e.kind) return lackingMessages(e, d);
  const [text, size, headers] =
    side === 'request'
      ? [d.requestBody, d.requestBodySize, d.requestHeaders]
      : [d.responseBody, d.responseBodySize, d.responseHeaders];
  // an answer is opened as it is kept; what an app sent is kept as it was sent
  const packed = side === 'request' ? valueOf(headers, 'content-encoding') : undefined;
  if (text !== undefined && packed && packed.toLowerCase() !== 'identity')
    return `its request body was sent as ${packed}`;
  const first = (kept: number) =>
    `the first ${kept} B of its ${side} body${size === undefined ? '' : `'s ${size}`} were kept`;
  if (text === undefined) {
    const rows = (d.messages ?? []).filter((m) => m.dir === (side === 'request' ? 'out' : 'in'));
    if (rows.length > 0 && rows.every((m) => m.text !== undefined))
      return (size ?? 0) > BODY_CAP ? first(BODY_CAP) : undefined;
    return !size || WORDLESS.test(valueOf(headers, 'content-type') ?? '')
      ? undefined
      : `its ${side} body (${size} B) was not kept, or is no text`;
  }
  const kept = Buffer.byteLength(text);
  // its size is what came, which of a compressed answer is less than its text: one as long as the most kept is cut too
  const full = kept > BODY_CAP - 4 && kept <= BODY_CAP && size !== undefined && size !== kept;
  return (size ?? 0) > kept || full ? first(kept) : undefined;
}
