import { BODY_CAP, packedAs, LONG_CAP, type NetworkDetail, type NetworkEntry } from '@appdyno/core';
import { NOT_TRUSTED } from './proxy/tunnel.js';

/**
 * A connection appdyno's proxy passes on unread, any number of requests in it, as the app takes no certificate of the
 * capture: its host is known and nothing else.
 */
export const hostOnly = (e: NetworkEntry) =>
  e.method === 'CONNECT' &&
  (!!e.inFlight || e.how === 'passed' || e.how === 'sent' || e.error === NOT_TRUSTED);

/** The host of an address, with its port where that is not its scheme's own; another program's CONNECT has no scheme. */
const hostOf = (url = '') => {
  const whole = /^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`;
  return URL.canParse(whole) ? new URL(whole).host : undefined;
};
const hostsOf = (entries: NetworkEntry[]) =>
  new Set(entries.flatMap((e) => (e.url && hostOf(e.url)) || []));

/**
 * The hosts read by their name alone past the request of id `after`, or on a connection open since before it. Another
 * program's file has such a connection as a CONNECT that was answered, and may have one of a host it did read too.
 */
export function hostsUnread(entries: NetworkEntry[], after = -1) {
  const plain = (e: NetworkEntry) => e.method === 'CONNECT' && !e.how && !e.error && !!e.status;
  const connected = entries.filter(
    (e) => (hostOnly(e) || plain(e)) && (e.inFlight || (e.id ?? Infinity) > after),
  );
  const read = hostsOf(connected.some(plain) ? entries.filter((e) => e.method !== 'CONNECT') : []);
  const unread = connected.filter((e) => hostOnly(e) || !read.has(hostOf(e.url) ?? ''));
  return [...hostsOf(unread)];
}

/**
 * An address, or words that may be the start of one, by its parts: its host in small letters and with no port that is
 * its scheme's own, as neither tells two hosts apart. `whole`: the host does not go on past what is given of it.
 */
function partsOf(address: string) {
  const [, scheme = '', name = '', rest = ''] =
    /^([a-z][a-z0-9+.-]*:\/\/)?([^/?#]*)(.*)$/is.exec(address) ?? [];
  const own = /^(http|ws):/i.test(scheme) ? /:80$/ : /:443$/;
  const host = name.toLowerCase().replace(own, '');
  const whole = rest !== '' || host.length < name.length;
  return { scheme: scheme.toLowerCase(), name: name.toLowerCase(), host, rest, whole };
}

/** Whether a host is one that words name: from its start where they have a scheme, else by its end or a part of it. */
const namedBy = (host: string, asked: ReturnType<typeof partsOf>) => {
  if (!asked.scheme) return asked.whole ? host.endsWith(asked.host) : host.includes(asked.host);
  return asked.whole ? host === asked.host : host.startsWith(asked.host);
};

/**
 * Whether a request's address has `contains`: as it is written, or as the same address with its host in other letters
 * or at the port that is its scheme's own. A path's letters count, and so do those of words that name no host.
 */
export function hasAddress(url: string, contains: string) {
  if (url.includes(contains)) return true;
  const asked = partsOf(contains);
  if (!asked.scheme && !/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?$/.test(asked.name)) return false;
  const { scheme, host, rest } = partsOf(url);
  return (
    (!asked.scheme || asked.scheme === scheme) &&
    namedBy(host, asked) &&
    rest.startsWith(asked.rest)
  );
}

/**
 * Whether a request to `host`, of which nothing but that name was read, may have `contains` in its address. Its path is
 * not known, so any words may be in it, but for two kinds that name another host: an address from its scheme on, and
 * one that begins with the name of a host the list has `read`.
 */
export function mayHave(host: string, contains: string | undefined, read: ReadonlySet<string>) {
  if (!contains) return true;
  const asked = partsOf(contains);
  if (!asked.scheme) return !read.has(asked.host) || namedBy(host, asked);
  // the start of the port it has, which its name does not say
  const begun = !asked.whole && /^(.*):4{0,2}$/.exec(asked.host)?.[1];
  return namedBy(host, asked) || begun === host;
}

/** The hosts that keep a list from telling how many requests to have `contains`, by what `mayHave` says of each. */
export function untold(unread: string[], contains: string | undefined, entries: NetworkEntry[]) {
  const read = hostsOf(entries);
  for (const host of unread) read.delete(host);
  return unread.filter((host) => mayHave(host, contains, read));
}

/** Why a capture reads a host by its name alone. Of a file it is not known: its program may not have been set to read it. */
export const CERT_REFUSED = 'as the app takes no certificate of the capture';

/** The hosts whose requests a list has not, as an answer's line: a list of none says nothing of them. */
export const unreadLine = (hosts: string[], ofFile: boolean) =>
  hosts.length > 0
    ? [
        `read by host only${ofFile ? '' : `, ${CERT_REFUSED}`}: ${hosts.slice(0, 5).join(', ')}${hosts.length > 5 ? `, and ${String(hosts.length - 5)} more` : ''}`,
      ]
    : [];

/** Types that hold no words to look for: a picture, a sound, a film or a font, whether or not any of it was kept. */
const WORDLESS = /^(image|audio|video|font)\/(?!svg)/i;

const valueOf = (headers: Record<string, string> = {}, name: string) =>
  Object.entries(headers)
    .find(([k]) => k.toLowerCase() === name)?.[1]
    .trim();

/** What a request's or an answer's body came compressed by; none where it came as it is. */
export const packingOf = (d: NetworkDetail | undefined, side: 'request' | 'response') =>
  packedAs((side === 'request' ? d?.requestHeaders : d?.responseHeaders) ?? {});

/** What an app sent its body compressed by; none where it was sent as it is. */
export const packedBy = (d: NetworkDetail) => packingOf(d, 'request');

/**
 * The body a request was sent with, where its text can be sent again: whole, and not compressed, as what is kept of
 * such bytes is no text of them.
 */
export function sentBody(d: NetworkDetail) {
  const { requestBody: text, requestBodySize: size = 0 } = d;
  const part = size > Buffer.byteLength(text ?? '') || d.unsaid?.includes('request');
  return part || packedBy(d) ? undefined : text;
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
  // an event's size is that of its lines, more than its text's: one as long as the most kept of a message is cut
  const cut = kept.filter(({ type, bytes, text = '' }) => {
    const long = Buffer.byteLength(text);
    return bytes > long && (type === 'text' || (type === 'event' && long > BODY_CAP - 4));
  });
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
  if (e.kind) {
    const said = lackingMessages(e, d);
    if (said || e.kind === 'ws' || (side === 'response' && d.messages?.length)) return said;
    if (side === 'request' && e.inFlight && !/^(GET|HEAD)$/.test(e.method ?? 'GET'))
      return 'its request body is kept once it ends';
  }
  const [text, size, headers] =
    side === 'request'
      ? [d.requestBody, d.requestBodySize, d.requestHeaders]
      : [d.responseBody, d.responseBodySize, d.responseHeaders];
  const rows = (d.messages ?? []).filter((m) => m.dir === (side === 'request' ? 'out' : 'in'));
  if (d.unsaid?.includes(side))
    return `its ${side} body was ${text === undefined && rows.length === 0 ? 'not kept' : 'kept in part'}`;
  // an answer is opened as it is kept, and what an app sent is said to be where it was
  const packed = side === 'request' && !d.requestOpened ? packedBy(d) : undefined;
  if (packed && (text !== undefined || size)) return `its request body was sent as ${packed}`;
  // beside a text of more, the size is that of what came compressed, and is no whole to say a part of
  const first = (kept: number) =>
    `the first ${kept} B of its ${side} body${(size ?? 0) > kept ? `'s ${size ?? 0}` : ''} were kept`;
  if (text === undefined) {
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

/** How much was kept of a body that `isCut`: of its size, or of what it opens to where it came compressed. */
export function keptOf(text: string, size = 0) {
  const kept = Buffer.byteLength(text);
  return size > kept
    ? `${size} B and its first ${kept} were kept`
    : `${size} B compressed and the first ${kept} it opens to were kept`;
}

/** The size a file has beside `written`, a part of a body: one above it where its own would not say that it was cut. */
const partSize = (size: number, written: string) =>
  isCut(written, size) ? size : Buffer.byteLength(written) + 1;

/**
 * An answer's size as a HAR has it beside `written`, its text once opened, whatever it came compressed to: of one cut,
 * whose text's size is not known, what came.
 */
export const openedSize = (
  size: number | undefined,
  text: string | undefined,
  written: string | undefined,
) =>
  size === undefined || text === undefined || written === undefined
    ? size
    : isCut(text, size)
      ? partSize(size, written)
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
  if (size === undefined || text === undefined || written === undefined) return size;
  if (isCut(text, size)) return partSize(size, written);
  return Math.min(size, Buffer.byteLength(written));
}
