import {
  callClient,
  type NetworkDetail,
  type NetworkEntry,
  type NetworkMessage,
} from '@appdyno/core';
import { WINDOW } from './context-options.js';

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
  const what = m.type === 'event' ? `event${m.event ? ` ${m.event}` : ''}` : m.type;
  const text = m.text === undefined ? '' : `: ${clean(m.text).slice(0, MESSAGE_CHARS)}`;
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
      ? ['its messages are counted, and kept with bodies: true']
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
  if (!e.kind || callClient() !== WINDOW) return {};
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

/**
 * The texts a check looks in for `has`: a socket's or a stream's messages, else the one body, and with it the rows a
 * protobuf body was read as.
 */
export const textsOf = (
  e: NetworkEntry,
  d: NetworkDetail | undefined,
  body: string | undefined,
) => [
  ...(d?.messages ?? []).flatMap((m) => (m.text === undefined ? [] : [m.text])),
  ...(e.kind || body === undefined ? [] : [body]),
];

/** A WebSocket's messages as Chrome writes them in a HAR: what was sent and received, a text or binary opcode. */
export const harMessages = (
  e: NetworkEntry,
  d: NetworkDetail | undefined,
  clean: (text: string) => string,
) =>
  e.kind === 'ws' && d?.messages
    ? {
        _webSocketMessages: d.messages.map((m) => ({
          type: m.dir === 'out' ? 'send' : 'receive',
          time: Date.parse(m.at) / 1000,
          opcode: m.type === 'binary' ? 2 : 1,
          data: m.text === undefined ? '' : clean(m.text),
        })),
      }
    : {};
