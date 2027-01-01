import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { jsonOf } from '@appdyno/flows';
import {
  cleanHeaders,
  cookiesOf,
  isCut,
  messagesTold,
  redactNetwork,
  sentBody,
  shapeOf,
  shownEntry,
  whatDiffers,
  type Policy,
} from '@appdyno/ops';
import { copyAs, type CopyForm } from './window-network-copy.js';

export const NOT_KEPT =
  'Their headers and bodies were not kept, so they cannot be compared. Start a capture with them kept.';

export const NO_REQUEST = 'That request is no longer in the capture';

/** A request whole; one a stopped capture kept has its phases as its HAR holds them. */
export type Whole = { entry: NetworkEntry; detail: NetworkDetail | undefined; timings?: object };

/** What a body that is JSON is made of, as an agent's `shape` says it; none of a body that is not. */
const shapes = (d: NetworkDetail, show: (text: string) => string) => {
  const [sent, got] = [jsonOf(d.requestBody), jsonOf(d.responseBody)];
  return {
    ...(sent && { requestShape: shapeOf(sent.value, show) }),
    ...(got && { responseShape: shapeOf(got.value, show) }),
  };
};

/** The cookies that went and those that came, where any did. */
const cookies = (d: NetworkDetail, show: (text: string) => string) => {
  const [sent, got] = [cookiesOf(d.requestHeaders, show), cookiesOf(d.responseHeaders, show)];
  return {
    ...(sent.length > 0 && { requestCookies: sent }),
    ...(got.length > 0 && { responseCookies: got }),
  };
};

/** Two requests to compare, `diff` the earlier; `card`, asked by a request's card and by no press. */
export type Comparing = { id: number; diff: number; real?: boolean; card?: boolean };
/** The same, and whether what they are from keeps bodies: a HAR does. */
type Compared = Comparing & { bodies?: boolean };

/** Two requests compared as the op's `diff=` compares them, in parts for a window. */
function compared(
  was: Whole & { id: number },
  now: Whole & { id: number },
  show: (text: string) => string,
  bodies: boolean,
): Record<string, unknown> {
  const [e, f] = [shownEntry(was.entry, show), shownEntry(now.entry, show)];
  return {
    id: now.id,
    diff: was.id,
    was: e,
    now: f,
    // as each was kept, so that two hidden values that are not the same are told apart
    ...whatDiffers({ e: was.entry, d: was.detail }, { e: now.entry, d: now.detail }, show, bodies),
  };
}

/** How much of a body was kept, in bytes, where that is a part: a window says so by its size, as a cut JSON reads broken. */
function partKept(key: 'request' | 'response', body: string | undefined, size: number | undefined) {
  return body !== undefined && isCut(body, size)
    ? { [`${key}BodyKept`]: Buffer.byteLength(body) }
    : {};
}

/**
 * One request in its parts, for a window to set out and name in its own language: what the list says of it, what
 * the session measured, and its headers and bodies where they were kept, cleaned as its lines are.
 */
const parts = (e: NetworkEntry, d: NetworkDetail | undefined, show: (text: string) => string) => ({
  request: {
    ...(e.method && { method: e.method }),
    ...(e.url && { url: e.url }),
    ...(e.status !== undefined && { status: e.status }),
    ...(e.ms !== undefined && { ms: e.ms }),
    ...(e.bytes !== undefined && { bytes: e.bytes }),
    ...(e.error && { error: e.error }),
    // the transport's own number for it, by which the window tells a request that reached no server
    ...(e.code !== undefined && { code: e.code }),
    ...(e.how && { how: e.how }),
    ...(e.unset && { unset: e.unset }),
    ...(e.unasked && { unasked: e.unasked }),
    ...(e.to && { to: e.to }),
    ...(e.inFlight && { inFlight: true }),
    ...(e.kind && { kind: e.kind, messages: e.messages ?? { in: 0, out: 0 } }),
  },
  ...(e.timings && { timings: e.timings }),
  kept: d !== undefined,
  ...(d && {
    requestHeaders: cleanHeaders(show, d.requestHeaders),
    responseHeaders: cleanHeaders(show, d.responseHeaders),
    ...cookies(d, show),
    ...(d.requestBody !== undefined && { requestBody: show(d.requestBody) }),
    ...(d.requestBodySize !== undefined && { requestBodySize: d.requestBodySize }),
    ...partKept('request', d.requestBody, d.requestBodySize),
    ...(d.responseBody !== undefined && { responseBody: show(d.responseBody) }),
    ...(d.responseBodySize !== undefined && { responseBodySize: d.responseBodySize }),
    ...partKept('response', d.responseBody, d.responseBodySize),
    // a picture is a person's to see, drawn in their window alone
    ...(d.requestImage !== undefined && { requestImage: d.requestImage }),
    ...(d.responseImage !== undefined && { responseImage: d.responseImage }),
    // a JSON body's keys and their types, as `read` `shape` gives an agent them: of the body as it was, with no value
    ...shapes(d, show),
  }),
  // a socket's or a stream's messages, before it ends as after
  ...(d?.messages && {
    messages: d.messages.map((m) => ({
      ...m,
      ...(m.text !== undefined && { text: show(m.text) }),
    })),
  }),
});

/**
 * One request whole, or as code that makes it again, and two compared, told to a window as its card sets them out,
 * wherever they were read: a capture, or a HAR file, which needs no device. Cleaned as an agent's are, unless the person
 * asked for them as they were sent.
 */
export function networkShows(
  policy: Policy,
  tell: (m: Record<string, unknown>) => void,
  answer: (m: Record<string, unknown>) => void,
) {
  const clean = (text: string) => redactNetwork(policy, text);
  const as = (real: boolean) => (real ? (text: string) => text : clean);

  const showWhole = (
    id: number,
    { entry, detail }: Whole,
    real: boolean,
    more: Record<string, unknown> = {},
  ) => {
    const show = as(real);
    const shown = shownEntry(entry, show);
    tell({
      detail: {
        id,
        ...parts(shown, detail, show),
        ...more,
      },
    });
  };

  /** A socket's messages as a file holds them, in the parts a capture's come in; `words` chooses among them. */
  const showMessages = (id: number, { detail }: Whole, words?: string) => {
    const contains = words?.trim();
    const { messages: list, ...counted } = messagesTold(detail, clean, {
      contains,
      limit: Infinity,
    });
    tell({ messages: { id, list, ...counted, ...(contains && { words: contains }) } });
  };

  /** A request as code that makes it again, in the form asked, its parts as the window shows them. */
  const showCopied = ({ entry, detail }: Whole, form: CopyForm, real = false) => {
    const show = as(real);
    const body = detail && sentBody(detail);
    tell({
      // a part of its body, or what was kept of a compressed one, would make another request of it
      ...(body === undefined && !!detail?.requestBodySize && { bodiless: true }),
      copy: copyAs(form, {
        method: entry.method ?? 'GET',
        url: show(entry.url ?? ''),
        headers: cleanHeaders(show, detail?.requestHeaders ?? {}),
        ...(body !== undefined && { body: show(body) }),
      }),
    });
  };

  /** What differs between two requests whole, or why it cannot be said: on the card, where that asked by itself. */
  const showCompared = (asked: Compared, was?: Whole, now?: Whole) => {
    const { id, diff, real = false, card, bodies = true } = asked;
    if (was?.detail && now?.detail) {
      tell({ compare: compared({ id: diff, ...was }, { id, ...now }, as(real), bodies) });
      return;
    }
    const why = was && now ? NOT_KEPT : NO_REQUEST;
    if (card) tell({ compare: { id, diff, why } });
    else answer({ ok: false, text: why });
  };

  return { clean, showWhole, showMessages, showCopied, showCompared };
}
