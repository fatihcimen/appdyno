import { BODY_CAP, packedAs, LONG_CAP, type NetworkDetail, type NetworkEntry } from '@appdyno/core';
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

/** What a body of a request came compressed by; none where it came as it is. */
export function packingOf(d: NetworkDetail | undefined, side: 'request' | 'response') {
  const by = valueOf(
    side === 'request' ? d?.requestHeaders : d?.responseHeaders,
    'content-encoding',
  );
  return by && by.toLowerCase() !== 'identity' ? by : undefined;
}

/** What an app sent its body compressed by. */
export const packedBy = (d: NetworkDetail) => packingOf(d, 'request');

/**
 * The body a request was sent with, where its text can be sent again: whole, and not compressed, as what is kept of
 * such bytes is no text of them.
 */
export function sentBody(d: NetworkDetail) {
  const { requestBody: text, requestBodySize: size = 0 } = d;
  return text === undefined || size > Buffer.byteLength(text) || packedBy(d) ? undefined : text;
}

/** Of a socket's or a stream's messages, how many were kept, or are no text. */
function lackingMessages(e: NetworkEntry, d: NetworkDetail) {
  // a file of another's making that has a socket and none of what it said
  if (!d.messages && !e.messages) return 'its messages were not kept';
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
  // an answer is opened as it is kept, and what an app sent is said to be where it was
  const packed = side === 'request' && !d.requestOpened ? packedBy(d) : undefined;
  if (packed && (text !== undefined || size)) return `its request body was sent as ${packed}`;
  // beside a text of more, the size is that of what came compressed, and is no whole to say a part of
  const first = (kept: number) =>
    `the first ${kept} B of its ${side} body${(size ?? 0) > kept ? `'s ${size ?? 0}` : ''} were kept`;
  if (text === undefined) {
    const rows = (d.messages ?? []).filter((m) => m.dir === (side === 'request' ? 'out' : 'in'));
    if (rows.length > 0 && rows.every((m) => m.text !== undefined))
      return (size ?? 0) > BODY_CAP ? first(BODY_CAP) : undefined;
    return !size || WORDLESS.test(valueOf(headers, 'content-type') ?? '')
      ? undefined
      : `its ${side} body (${size} B) was not kept, or is no text`;
  }
  return isCut(text, size) ? first(Buffer.byteLength(text)) : undefined;
}

/**
 * Whether a body's text is a part of what came: its size is what came, which of a compressed answer is less than its
 * text, so that one as long as the most kept is cut too.
 */
export function isCut(text: string, size: number | undefined) {
  const kept = Buffer.byteLength(text);
  const at = (cap: number) => kept > cap - 4 && kept <= cap;
  const full = (at(BODY_CAP) || at(LONG_CAP)) && size !== undefined && size !== kept;
  return (size ?? 0) > kept || full;
}

/** How much of a body that `isCut` was kept, after what says it is so long: of a compressed one, of its text. */
export function partKept(text: string, size = 0) {
  const kept = Buffer.byteLength(text);
  return size > kept
    ? `${size} B and its first ${kept} were kept`
    : `${size} B compressed, and the first ${kept} of its text were kept`;
}

/**
 * An answer's size as a HAR has it beside `written`, its text once opened, whatever it came compressed to: of one cut,
 * whose text's size is not known, what came.
 */
export const openedSize = (
  size: number | undefined,
  text: string | undefined,
  written: string | undefined,
) =>
  size === undefined || text === undefined || written === undefined || isCut(text, size)
    ? size
    : Buffer.byteLength(written);

/**
 * A body's size as a file has it beside `written`, its text with what must be hidden so: of a text kept whole no more
 * than what is written of it, as a size above the text says that it was cut.
 */
export function wholeSize(
  size: number | undefined,
  text: string | undefined,
  written: string | undefined,
) {
  if (size === undefined || text === undefined || written === undefined || isCut(text, size))
    return size;
  return Math.min(size, Buffer.byteLength(written));
}
