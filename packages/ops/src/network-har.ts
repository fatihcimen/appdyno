import { createReadStream } from 'node:fs';
import { isImage, isText, LONG_CAP, type NetworkDetail, type NetworkEntry } from '@appdyno/core';
import { openedSize, wholeSize } from './network-kept.js';
import { harMessages, messagesIn, socketIn, type HarSocket } from './network-messages.js';
import { ToolError } from './tool.js';

type HarHeader = { name?: string; value?: string };
type Posted = { mimeType?: string; text?: string; params?: HarHeader[]; _opened?: unknown };
/** What a HAR file holds of a request: each part as a file may lack it. */
export type HarEntry = {
  _id?: unknown;
  startedDateTime?: string;
  time?: number;
  serverIPAddress?: string;
  request?: {
    method?: string;
    url?: string;
    httpVersion?: string;
    headers?: HarHeader[];
    headersSize?: number;
    bodySize?: number;
    postData?: Posted;
  };
  response?: {
    _error?: unknown;
    status?: number;
    statusText?: string;
    httpVersion?: string;
    redirectURL?: string;
    headersSize?: number;
    bodySize?: number;
    headers?: HarHeader[];
    content?: { size?: number; mimeType?: string; text?: string; encoding?: string };
  };
  timings?: Partial<Record<(typeof PHASES)[number], number>>;
  /** Why it failed, and what a rule did to it: no part of the format, and written by Chrome and by appdyno. */
  _error?: unknown;
  _how?: unknown;
} & HarSocket;

/** The phases a HAR times. */
export const PHASES = ['blocked', 'dns', 'connect', 'ssl', 'send', 'wait', 'receive'] as const;

/** What a request that got no answer is said to have failed of, where its file gives no reason. */
const NO_ANSWER = 'no answer came';
/** A reason past this is a trace of the program that wrote it. */
const MAX_REASON = 200;

/** Why a request of a HAR failed, by the first line of what its file says of it; none where it says nothing. */
export function reasonOf({ _error, response }: HarEntry) {
  const said = [_error, response?._error].find((v) => typeof v === 'string' && v.trim() !== '');
  return typeof said === 'string'
    ? said
        .trim()
        .split(/[\r\n]/)[0]
        ?.slice(0, MAX_REASON)
    : undefined;
}

/** A request of a HAR as a capture's list has one, its time when it began, as a HAR writes it. */
export const toEntry = (e: HarEntry): NetworkEntry => {
  // no status is made up for one that got no answer
  const error = reasonOf(e) ?? ((e.response?.status ?? 0) > 0 ? undefined : NO_ANSWER);
  return {
    ...(e.startedDateTime && { at: e.startedDateTime }),
    ...(e.request?.method && { method: e.request.method }),
    ...(e.request?.url && { url: e.request.url }),
    ...(e.response?.status !== undefined && { status: e.response.status }),
    ...(e.time !== undefined && { ms: Math.round(e.time) }),
    ...(e.response?.content?.size !== undefined && { bytes: e.response.content.size }),
    body: !!e.response?.content?.text,
    ...(error !== undefined && { error }),
    ...socketIn(e, e.request?.url),
    ...(typeof e._how === 'string' && /^[a-z]{1,20}$/.test(e._how) && { how: e._how }),
  };
};

/** Above this one entry is not parsed: a string cannot hold much more, and it is a body anyway. */
const MAX_ENTRY_BYTES = 256 * 1024 * 1024;
const ENTRIES = Buffer.from('"entries"');
const OPEN = 0x7b;
const CLOSE = 0x7d;
const END = 0x5d;
const QUOTE = 0x22;
const BACKSLASH = 0x5c;

/** One request of a HAR by its bytes: what does not parse there is a file that is no HAR, and is called so. */
function entryOf(bytes: Buffer) {
  try {
    return JSON.parse(bytes.toString('utf8')) as HarEntry;
  } catch (e) {
    throw new ToolError(`not a HAR file: ${(e as Error).message}`, 'INVALID_ARGUMENT');
  }
}

/**
 * A file's bytes, in the chunks it is read in: what fails in the reading says the file could not be read, and why, and
 * nothing a reader of the chunks does is taken for it.
 */
async function* chunksOf(file: string) {
  try {
    for await (const chunk of createReadStream(file) as AsyncIterable<Buffer>) yield chunk;
  } catch (e) {
    throw new ToolError(`${file} could not be read: ${(e as Error).message}`, 'INVALID_ARGUMENT');
  }
}

/** What is said of a file whose end is missing. */
export const CUT_SHORT = 'the file ends before its list of requests does';

/**
 * Each request of a HAR file once, in its order, parsed one at a time: a proxy's session reaches hundreds of megabytes,
 * past what a string may hold. `take` has each with the bytes of the file it lies in, and ends the walk by answering
 * true. Why its list is not whole, where the file ends before the list does or holds a request too long to read; nothing
 * where all of it was read.
 */
export async function eachEntry(
  file: string,
  take: (e: HarEntry, from: number, to: number) => boolean,
): Promise<string | undefined> {
  let found = false;
  let closed = false;
  let depth = 0;
  let inString = false;
  let escaped = false;
  let parts: Buffer[] = [];
  let size = 0;
  let tooLong = 0;
  let read = 0;
  const finish = (end: number) => {
    if (size > MAX_ENTRY_BYTES) {
      tooLong++;
      return false;
    }
    const e = entryOf(Buffer.concat(parts));
    // a proxy's whole-session export lists a request once per group it falls in; two files put together may give two
    // requests one number, and those are two
    if (e._id !== undefined) {
      const same = JSON.stringify([e._id, e.startedDateTime, e.request?.method, e.request?.url]);
      if (seen.has(same)) return false;
      seen.add(same);
    }
    return take(e, end - size, end);
  };
  const seen = new Set<string>();
  let tail = Buffer.alloc(0);
  for await (const chunk of chunksOf(file)) {
    let b = chunk;
    read += chunk.length;
    if (!found) {
      const joined = Buffer.concat([tail, b]);
      const at = joined.indexOf(ENTRIES);
      if (at < 0) {
        tail = joined.subarray(Math.max(0, joined.length - ENTRIES.length));
        continue;
      }
      found = true;
      b = joined.subarray(at + ENTRIES.length);
    }
    let from = depth > 0 ? 0 : -1;
    for (let i = 0; i < b.length; i++) {
      // within the bounds the loop keeps to: a call for each byte would be one for each of hundreds of millions
      const c = b[i] ?? 0;
      if (inString) {
        if (escaped) escaped = false;
        else if (c === BACKSLASH) escaped = true;
        else if (c === QUOTE) inString = false;
      } else if (c === QUOTE) inString = depth > 0;
      else if (c === OPEN) {
        if (depth++ === 0) from = i;
      } else if (c === CLOSE) {
        if (--depth === 0) {
          parts.push(b.subarray(from, i + 1));
          size += i + 1 - from;
          const done = finish(read - b.length + i + 1);
          parts = [];
          size = 0;
          from = -1;
          if (done) return undefined;
        }
      } else if (c === END && depth === 0) {
        // the list's own end: what follows it in `log` is no request
        closed = true;
        break;
      }
    }
    if (closed) break;
    if (depth > 0 && from >= 0 && (size += b.length - from) <= MAX_ENTRY_BYTES)
      parts.push(b.subarray(from));
  }
  if (!found) throw new ToolError(`not a HAR file: it has no entries`, 'INVALID_ARGUMENT');
  if (!closed) return CUT_SHORT;
  return tooLong > 0
    ? `${tooLong} of its requests ${tooLong === 1 ? 'is' : 'are'} too long to read`
    : undefined;
}

/** The requests of a HAR file (what a debugging proxy exports) from `since` on. */
export async function harEntries(file: string, since?: number): Promise<NetworkEntry[]> {
  const out: NetworkEntry[] = [];
  await eachEntry(file, (e) => {
    const at = e.startedDateTime ? Date.parse(e.startedDateTime) : undefined;
    if (since === undefined || at === undefined || at >= since) out.push(toEntry(e));
    return false;
  });
  return out;
}

/** Headers as a capture keeps them, by name: one a file gives twice, with both values. */
const headersOf = (list: HarHeader[] | undefined) => {
  const out: Record<string, string> = {};
  for (const { name, value = '' } of list ?? []) {
    const was = name === undefined ? undefined : out[name];
    if (name) out[name] = was === undefined ? value : `${was}, ${value}`;
  }
  return out;
};

/** A body of a HAR as a capture keeps one: its text to `cap`, a picture whole within 4 MB, else nothing but its size. */
function bodyOf(
  text: string | undefined,
  encoding: string | undefined,
  type: string | undefined,
  cap: number,
) {
  if (!text) return {};
  const coded = encoding === 'base64';
  // what none of is kept is not decoded: a search reads every body of a file
  if (!coded && isImage(type)) return {};
  if (coded && !isImage(type) && !isText(type)) return {};
  const bytes = coded ? Buffer.from(text, 'base64') : Buffer.from(text);
  if (isImage(type)) return bytes.length <= LONG_CAP ? { image: text } : {};
  if (bytes.length <= cap) return { text: new TextDecoder().decode(bytes) };
  return { text: new TextDecoder().decode(bytes.subarray(0, cap)).replace(/�+$/, '') };
}

/** What a form's body would read as the start of its next field, within a value. */
const STARTS_FIELD = /[&\n][^\s&=?#/"<>{}]*=/;

/**
 * A field of a form that a HAR gives by its name and value, as a body has it: a value that holds what reads as another
 * field has its `&` and line ends percent-encoded, so that a hidden one is hidden to its end.
 */
export const fieldOf = ({ name = '', value = '' }: HarHeader) =>
  `${name.replace(/[\s&=?#/"<>{}]/g, encodeURIComponent)}=${
    STARTS_FIELD.test(value) ? value.replace(/[&\n]/g, encodeURIComponent) : value
  }`;

/** What a request of a HAR was sent with: its text, or the fields of a form a file gives by those alone. */
const sentIn = ({ text, params = [] }: Posted = {}) =>
  text === undefined && params.length > 0 ? params.map(fieldOf).join('&') : text;

/** What a request of a HAR may have had, of which the file has neither a word nor that there was none. */
function unsaidIn({ request, response }: HarEntry): NonNullable<NetworkDetail['unsaid']> {
  const method = request?.method ?? 'GET';
  const status = response?.status ?? 0;
  const { params = [], text } = request?.postData ?? {};
  const sends = !/^(GET|HEAD)$/i.test(method);
  // one that got no answer had none, nor do these hold a body
  const answers = status >= 200 && status !== 204 && status !== 304 && !/^HEAD$/i.test(method);
  const sent = text === undefined && params.length === 0 && (request?.bodySize ?? -1) < 0;
  const got = response?.content?.text === undefined && (response?.content?.size ?? -1) < 0;
  // no request and answer have no header between them
  const headers = [...(request?.headers ?? []), ...(response?.headers ?? [])];
  return [
    ...(sends && sent ? (['request'] as const) : []),
    ...(answers && got ? (['response'] as const) : []),
    ...(headers.length === 0 ? (['headers'] as const) : []),
  ];
}

/** One request of a HAR whole, as a capture's detail holds one: each body's text to 4 MB, or to `cap`. */
export function detailOf(e: HarEntry, cap = LONG_CAP): NetworkDetail {
  const content = e.response?.content;
  const posted = e.request?.postData;
  const sent = bodyOf(sentIn(posted), undefined, posted?.mimeType, cap);
  const got = bodyOf(content?.text, content?.encoding, content?.mimeType, cap);
  const sentSize = e.request?.bodySize ?? -1;
  const gotSize = content?.size ?? -1;
  const messages = messagesIn(e);
  const unsaid = unsaidIn(e);
  return {
    requestHeaders: headersOf(e.request?.headers),
    responseHeaders: headersOf(e.response?.headers),
    ...(sent.text !== undefined && { requestBody: sent.text }),
    ...(sent.image && { requestImage: sent.image }),
    ...(sentSize >= 0 && { requestBodySize: sentSize }),
    ...(posted?._opened === true && { requestOpened: true }),
    ...(got.text !== undefined && { responseBody: got.text }),
    ...(got.image && { responseImage: got.image }),
    ...(gotSize >= 0 && { responseBodySize: gotSize }),
    ...(messages && { messages }),
    ...(unsaid.length > 0 && { unsaid }),
  };
}

/** A HAR's phases as a window draws a capture's, -1 where the file has none; `har`: the file's, not measured here. */
function timingsOf(e: HarEntry) {
  const t = e.timings;
  if (!t) return undefined;
  const ms = (n: number | undefined) => (n !== undefined && n >= 0 ? n : -1);
  return {
    dns: ms(t.dns),
    connect: ms(t.connect),
    tls: ms(t.ssl),
    wait: ms(t.wait),
    receive: ms(t.receive),
    cache: false,
    har: true,
    // appdyno's own HAR says `unknown` where nothing was measured
    ...(e.request?.httpVersion &&
      e.request.httpVersion !== 'unknown' && { proto: e.request.httpVersion }),
    ...(e.serverIPAddress && { ip: e.serverIPAddress }),
  };
}

/**
 * A request of a HAR whole: its line, its headers and bodies as a capture keeps them, each text to 4 MB or to `cap`, and
 * its phases where it has them.
 */
export const wholeOf = (e: HarEntry, id: number, cap?: number) => ({
  entry: { ...toEntry(e), id },
  detail: detailOf(e, cap),
  timings: timingsOf(e),
});

/**
 * Headers with what names a credential hidden, by the rules a log is read with: each goes through them as the line a
 * log would have it on, so `Authorization`, `Cookie`, `Set-Cookie` and a key or a token by its name lose their value.
 */
export const cleanHeaders = (clean: (text: string) => string, headers: Record<string, string>) =>
  Object.entries(headers).map(([name, value]) => ({
    name,
    value: clean(`${name}: ${value}`).slice(name.length + 2),
  }));

/** The revision of what this writes, which a HAR names its maker by. */
const HAR_WRITER = '1';
export const harLog = <E>(entries: E[]) => ({
  log: { version: '1.2', creator: { name: 'appdyno', version: HAR_WRITER }, entries },
});

const typeOf = (headers: Record<string, string> | undefined) =>
  Object.entries(headers ?? {}).find(([name]) => /^content-type$/i.test(name))?.[1] ?? '';

export const queryOf = (url: string) => {
  try {
    return [...new URL(url).searchParams].map(([name, value]) => ({ name, value }));
  } catch {
    return [];
  }
};

/**
 * A capture as HAR 1.2, what a proxy's viewer or `capture_network` `read` with `har` opens: each request with its headers and
 * text bodies where the capture kept them, all of it cleaned as an answer is, with the phases, the protocol and the
 * address the session measured where it sent the request; what a rule did to one is in `_how`, its id in the capture in
 * `_id`, and a WebSocket's messages in `_webSocketMessages`, as Chrome writes them. A stream's events are in its body.
 */
export async function harOf(
  entries: NetworkEntry[],
  detail: (id: number) => Promise<NetworkDetail | undefined>,
  clean: (text: string) => string,
) {
  const requests = entries.filter((e) => e.url);
  const list = await Promise.all(
    requests.map(async (e) => {
      const d = e.id === undefined ? undefined : await detail(e.id);
      const url = clean(e.url ?? '');
      const ms = e.ms ?? 0;
      const t = e.timings;
      const known = (n: number | undefined) => (n !== undefined && n >= 0 ? Math.round(n) : -1);
      const [sent, got] = [d?.requestBody, d?.responseBody].map((b) => b && clean(b));
      // none is known of an answer that was not read: 0 is an empty one's
      const size = openedSize(d?.responseBodySize, d?.responseBody, got) ?? e.bytes ?? (d ? 0 : -1);
      return {
        startedDateTime: new Date((e.at ? Date.parse(e.at) : 0) - ms).toISOString(),
        time: ms,
        request: {
          method: e.method ?? 'GET',
          url,
          httpVersion: t?.proto ?? 'unknown',
          cookies: [],
          headers: cleanHeaders(clean, d?.requestHeaders ?? {}),
          queryString: queryOf(url),
          headersSize: -1,
          // above what is written of one not read to its end, and none said where nothing of it was kept
          bodySize:
            (d?.unsaid?.includes('request')
              ? sent === undefined
                ? undefined
                : Buffer.byteLength(sent) + 1
              : wholeSize(d?.requestBodySize, d?.requestBody, sent)) ?? -1,
          ...(sent !== undefined && {
            // sent compressed, and here as the text that opened to
            postData: {
              mimeType: typeOf(d?.requestHeaders),
              text: sent,
              ...(d?.requestOpened && { _opened: true }),
            },
          }),
        },
        response: {
          status: e.status ?? 0,
          statusText: '',
          httpVersion: t?.proto ?? 'unknown',
          cookies: [],
          headers: cleanHeaders(clean, d?.responseHeaders ?? {}),
          content: {
            size: size === 0 && d?.unsaid?.includes('response') ? -1 : size,
            mimeType: typeOf(d?.responseHeaders),
            ...(got !== undefined && { text: got }),
          },
          redirectURL: '',
          headersSize: -1,
          bodySize: e.bytes ?? -1,
        },
        cache: {},
        // send, wait and receive are never unknown in a HAR: the whole time is the wait where no phase was measured
        timings: {
          blocked: -1,
          dns: known(t?.dns),
          connect: known(t?.connect),
          ssl: known(t?.tls),
          send: 0,
          wait: t && t.wait >= 0 ? Math.round(t.wait) : ms,
          receive: t && t.receive >= 0 ? Math.round(t.receive) : 0,
        },
        ...(t?.ip && { serverIPAddress: t.ip }),
        ...(e.id !== undefined && { _id: e.id }),
        ...(e.how && { _how: e.how }),
        ...(e.error && { _error: clean(e.error) }),
        ...harMessages(e, d, clean),
      };
    }),
  );
  return harLog(list);
}
