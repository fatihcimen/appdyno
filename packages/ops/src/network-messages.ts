import {
  onLine,
  callClient,
  type NetworkDetail,
  type NetworkEntry,
  type NetworkMessage,
  asArgs,
} from '@appdyno/core';
import { WINDOW } from './context-options.js';
import { EventReader } from './proxy/sse.js';

/** A socket's messages a read with `id` gives where it is not told, and the most it gives. */
export const MESSAGES_SHOWN = 10;
export const MAX_MESSAGES_SHOWN = 50;
/** A message's text in an answer to here. */
const MESSAGE_CHARS = 200;

/** How long ago, as a person says it. */
const ago = (ms: number) =>
  ms < 10_000
    ? `${Math.max(0, ms)} ms`
    : ms < 120_000
      ? `${Math.round(ms / 1000)} s`
      : `${Math.round(ms / 60_000)} min`;

/** A WebSocket or a stream: kept open, and taken apart from the requests a list folds. */
export const streams = (e: NetworkEntry) => !!e.kind;

/** What a socket's or a stream's line adds: its messages counted each way, and, while it is open, how long since the last. */
export function streamPart(e: NetworkEntry, now = Date.now()) {
  if (!e.kind) return '';
  const m = e.messages ?? { in: 0, out: 0 };
  const last =
    e.inFlight && m.lastAt ? `, last message ${ago(now - Date.parse(m.lastAt))} ago` : '';
  return `, ${m.in} in, ${m.out} out${last}`;
}

/** One message as a line: when, which way, what it is and how long, then its text cut, cleaned as a body is. */
const messageLine = (m: NetworkMessage, clean: (text: string) => string) => {
  const what = m.type === 'event' ? `event${m.event ? ` ${onLine(m.event)}` : ''}` : m.type;
  const text = m.text === undefined ? '' : `: ${onLine(clean(m.text).slice(0, MESSAGE_CHARS))}`;
  return `  ${m.at.slice(11, 23)} ${m.dir} ${what} ${m.bytes} B${text}`;
};

type Asked = { contains?: string | undefined; limit?: number | undefined };

/** The messages a read gives of a socket or a stream: those whose text has `contains`, the last of them to `limit`. */
function chosen(d: NetworkDetail | undefined, clean: (text: string) => string, asked: Asked) {
  const { contains, limit } = asked;
  const all = d?.messages ?? [];
  const hits = contains
    ? all.filter((m) => m.text !== undefined && clean(m.text).includes(contains))
    : all;
  return { all, hits, shown: hits.slice(-Math.min(limit ?? MESSAGES_SHOWN, MAX_MESSAGES_SHOWN)) };
}

/**
 * The last messages of a socket or a stream, a line each, `contains` only those whose text has it; with a word for a
 * socket whose texts were not kept. A request whose body is protobuf has the rows it was read as, the same way.
 */
export function messageLines(
  e: NetworkEntry,
  d: NetworkDetail | undefined,
  clean: (text: string) => string,
  { contains, limit }: Asked = {},
) {
  if (!e.kind && !d?.messages?.length) return [];
  const { all, hits, shown } = chosen(d, clean, { contains, limit });
  if (all.length === 0)
    return e.messages && e.messages.in + e.messages.out > 0
      ? [`its messages are counted, and kept with ${asArgs({ bodies: true })}`]
      : [];
  // a capture keeps what comes until its 20 MB are full: what came after is counted, and not there to read
  const last = e.messages?.lastAt;
  const later = last !== undefined && Date.parse(last) > Date.parse(all.at(-1)?.at ?? last);
  return [
    `messages${contains ? ` with ${clean(contains)}` : ''}: the last ${shown.length} of ${hits.length} kept`,
    ...shown.map((m) => messageLine(m, clean)),
    ...(later
      ? [
          `its messages after ${all.at(-1)?.at.slice(11, 23) ?? ''} were not kept: the capture's 20 MB of bodies is full`,
        ]
      : []),
  ];
}

/** A message's text as a person's window is told it: as long as a body to here. */
const WINDOW_CHARS = 4_000;

/**
 * The same messages for a person's window, in their parts, cleaned as the lines are and each text to a body's length;
 * with how many have the words, and how many the capture kept. None for what is no socket or stream, and none for any
 * caller but a window: no agent's answer grows by them.
 */
export function windowMessages(
  e: NetworkEntry,
  d: NetworkDetail | undefined,
  clean: (text: string) => string,
  asked: Asked = {},
) {
  return e.kind && callClient() === WINDOW ? messagesTold(d, clean, asked) : {};
}

/** Those parts, of a request read elsewhere than by a call, as a file a window has open. */
export function messagesTold(
  d: NetworkDetail | undefined,
  clean: (text: string) => string,
  asked: Asked,
) {
  const { all, hits, shown } = chosen(d, clean, asked);
  return {
    messages: shown.map((m) => ({
      ...m,
      ...(m.text !== undefined && { text: clean(m.text).slice(0, WINDOW_CHARS) }),
    })),
    matched: hits.length,
    kept: all.length,
  };
}

/** The texts of a socket's or a stream's messages, or the rows a protobuf body was read as; `dir`: those of one way. */
export const saidIn = (d: NetworkDetail | undefined, dir?: 'in' | 'out') =>
  (d?.messages ?? []).flatMap((m) =>
    m.text === undefined || (dir && m.dir !== dir) ? [] : [m.text],
  );

/** The events of an answer that is a stream, as a file has one whose capture wrote its body alone. */
function eventsIn(d: NetworkDetail) {
  const type = Object.entries(d.responseHeaders).find(([name]) =>
    /^content-type$/i.test(name),
  )?.[1];
  if (!d.responseBody || !/^text\/event-stream/i.test(type ?? '')) return [];
  const said: string[] = [];
  new EventReader((e) => said.push(e.data)).push(Buffer.from(`${d.responseBody}\n\n`));
  return said;
}

/**
 * The texts a check looks in for `has`: what was said, of a socket or a stream both ways, and the one body. A stream's
 * own answer is read by its events alone; one that had none, as an error answered in JSON where a stream was asked for,
 * by its body, and so is one of a file, with the events that body holds.
 */
export const textsOf = (
  e: NetworkEntry,
  d: NetworkDetail | undefined,
  side: 'request' | 'response',
) => {
  const body = side === 'request' ? d?.requestBody : d?.responseBody;
  const read = e.kind && side === 'response' && d?.messages?.length;
  return [
    ...saidIn(d, e.kind ? undefined : side === 'request' ? 'out' : 'in'),
    ...(read || body === undefined ? [] : [body]),
    ...(d && !read && side === 'response' ? eventsIn(d) : []),
  ];
};

/**
 * One message of a WebSocket as Chrome writes it in a HAR: what was sent and received, a text or binary opcode, and the
 * bytes of a binary one as base64. `_size`, by appdyno: how many bytes it had, where what is written does not say it.
 */
export type HarMessage = {
  type?: string;
  time?: number;
  opcode?: number;
  data?: string;
  _size?: number;
};
/** What a HAR says of a WebSocket: its messages, and by appdyno how many came where not all of them are written. */
export type HarSocket = {
  _webSocketMessages?: HarMessage[];
  _messageCount?: { in?: number; out?: number };
};

const TEXT = 1;
const BINARY = 2;
const sent = (m: HarMessage) => m.type === 'send';
/** Whether a message is a text: one of no opcode is, as nothing says that it is bytes. */
const isTextIn = ({ opcode = TEXT }: HarMessage) => opcode === TEXT;
/** A count as a file has it, which any program may have written. */
const countIn = (n: unknown) => (typeof n === 'number' ? n : 0);

/** A WebSocket's messages as a HAR has them, each text cleaned; one of no text, or cut, with the bytes it had. */
export function harMessages(
  e: NetworkEntry,
  d: NetworkDetail | undefined,
  clean: (text: string) => string,
): HarSocket {
  if (e.kind !== 'ws') return {};
  const kept = d?.messages ?? [];
  const { in: got = 0, out = 0 } = e.messages ?? {};
  return {
    _webSocketMessages: kept.map(({ at, dir, type, text, bytes }) => ({
      type: dir === 'out' ? 'send' : 'receive',
      time: Date.parse(at) / 1000,
      opcode: type === 'binary' ? BINARY : TEXT,
      data: text === undefined ? '' : clean(text),
      ...(bytes > Buffer.byteLength(text ?? '') && { _size: bytes }),
    })),
    ...(got + out > kept.length && { _messageCount: { in: got, out } }),
  };
}

/** The same messages from one HAR to another: a text cleaned, and bytes by their size alone, as a capture's are. */
export const messagesAgain = (
  { _webSocketMessages: list, _messageCount: count }: HarSocket,
  clean: (text: string) => string,
): HarSocket => ({
  ...(list && {
    _webSocketMessages: list.map((m) => ({
      type: m.type,
      time: m.time,
      opcode: m.opcode,
      data: isTextIn(m) ? clean(m.data ?? '') : '',
      ...((m._size !== undefined || !isTextIn(m)) && { _size: sizeIn(m) }),
    })),
  }),
  ...(count && { _messageCount: { in: countIn(count.in), out: countIn(count.out) } }),
});

/** The bytes a message of a HAR had: at least one where a binary one is written empty and nothing says how many. */
function sizeIn({ opcode, data = '', _size }: HarMessage) {
  if (typeof _size === 'number') return _size;
  if (opcode !== BINARY) return Buffer.byteLength(data);
  return data ? Buffer.from(data, 'base64').length : 1;
}

/** When a HAR says a message came, in seconds from 1970; empty where it says none. */
const timeIn = ({ time = NaN }: HarMessage) => {
  const at = new Date(time * 1000);
  return Number.isNaN(at.getTime()) ? '' : at.toISOString();
};

/** A WebSocket's messages in a HAR, as a capture keeps them. */
export const messagesIn = ({ _webSocketMessages: list }: HarSocket): NetworkMessage[] | undefined =>
  list?.map((m) => ({
    at: timeIn(m),
    dir: sent(m) ? 'out' : 'in',
    type: m.opcode === BINARY ? 'binary' : 'text',
    bytes: sizeIn(m),
    ...(m.opcode !== BINARY && { text: m.data ?? '' }),
  }));

/**
 * What a list says of a WebSocket of a HAR, as a capture's does: that it is one, by its messages or its address, and how
 * many came each way, where the file has any of them.
 */
export function socketIn(
  { _webSocketMessages: list, _messageCount: count }: HarSocket,
  url = '',
): Pick<NetworkEntry, 'kind' | 'messages'> {
  if (!list) return /^wss?:/i.test(url) ? { kind: 'ws' } : {};
  const out = list.filter(sent).length;
  const last = timeIn(list.at(-1) ?? {});
  return {
    kind: 'ws',
    messages: {
      in: Math.max(list.length - out, countIn(count?.in)),
      out: Math.max(out, countIn(count?.out)),
      ...(last && { lastAt: last }),
    },
  };
}
