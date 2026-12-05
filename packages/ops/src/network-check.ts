import { pause, type NetworkAnswer, type NetworkDetail, type NetworkEntry } from '@appdyno/core';
import { bodyHas, bodyMatch, jsonOf, valueAt, valueText } from '@appdyno/flows';
import { fits, type Filter } from './network-answer.js';
import { textsOf } from './network-messages.js';
import { captures, wayOf } from './network-capture.js';
import { shortLine } from './network-watch.js';
import type { Session } from './session.js';
import { ToolError } from './tool.js';

const POLL_MS = 250;
/** How long a check waits for its request where it is not told. */
export const CHECK_WAIT_MS = 5_000;

type Side = 'request' | 'response';

/** Which body some words are about, by the word before them, `response:` or `request:`; `otherwise` with neither. */
export function sideOf(words: string, otherwise: Side): { side: Side; rest: string } {
  const m = /^(request|response):\s*/.exec(words);
  return m
    ? { side: m[1] === 'request' ? 'request' : 'response', rest: words.slice(m[0].length) }
    : { side: otherwise, rest: words };
}

export const bodyOf = (d: NetworkDetail | undefined, side: Side) =>
  side === 'request' ? d?.requestBody : d?.responseBody;

/** A value with the key it stands under, so that what hides a credential by its name still knows it. */
export const keyed = (key: string | number | undefined, value: unknown) =>
  typeof key === 'string' ? JSON.stringify({ [key]: value }) : valueText(value);

/** The request a check looks for: by a part of its address, its method, its status, and what a body of it holds. */
export type Wanted = Filter & { has?: string | undefined; timeoutMs?: number | undefined };

/** The requests a read with `has` looks in: the latest that fit what else it asks, as each is read from the capture. */
const MAX_SEARCHED = 200;

/**
 * A read narrowed to the requests whose body or messages hold `has`, as a check reads it: the request's body, or the
 * answer's after `response:`. A body is in no line of the list, so each request that fits what else is asked is read
 * for it, the latest of them to a bound that the answer's note says where it cut.
 */
export async function searched<A extends Filter>(
  read: NetworkAnswer,
  detail: ((id: number) => Promise<NetworkDetail | undefined>) & {
    many?: (ids: number[]) => Promise<Map<number, NetworkDetail>> | undefined;
  },
  asked: A,
  has: string,
): Promise<{ read: NetworkAnswer; asked: A & { among: ReadonlySet<number> } }> {
  const { side, rest } = sideOf(has, 'request');
  const match = bodyMatch(rest);
  // a socket or a stream is looked in while it is open, as its messages come then
  const fit = read.entries.filter(
    (e) => e.url && e.id !== undefined && (!e.inFlight || e.kind) && fits(e, asked),
  );
  const looked = fit.slice(-MAX_SEARCHED);
  const ids = looked.flatMap((e) => (e.id === undefined ? [] : [e.id]));
  const got = await detail.many?.(ids);
  const among = new Set<number>();
  // one after another: a capture's folder reads its log for each
  for (const e of looked) {
    const id = e.id ?? 0;
    const d = got ? got.get(id) : await detail(id);
    if (textsOf(e, d, bodyOf(d, side)).some((t) => bodyHas(t, match))) among.add(id);
  }
  const cut =
    fit.length > looked.length
      ? `has looked in the latest ${looked.length} of ${fit.length} requests: contains, method, status or after narrows them`
      : undefined;
  const note = [read.note, cut].filter(Boolean).join('; ');
  return { read: { ...read, ...(note && { note }) }, asked: { ...asked, among } };
}

/**
 * Waits until the capture has a finished request that fits, and gives it. When none came in time it refuses with the
 * one that came nearest and what of it differed, so that a miss says why with no read of the list.
 */
export async function awaitRequest(
  read: () => Promise<NetworkEntry[]>,
  /** `many`: many at once, where the way reads many so, what has ended read once, not at each look. */
  detail: ((id: number) => Promise<NetworkDetail | undefined>) & {
    many?: (ids: number[]) => Promise<Map<number, NetworkDetail>> | undefined;
  },
  w: Wanted,
  clean: (text: string) => string,
): Promise<NetworkEntry> {
  const timeoutMs = w.timeoutMs ?? CHECK_WAIT_MS;
  const body = w.has === undefined ? undefined : sideOf(w.has, 'request');
  const match = body && bodyMatch(body.rest);
  const ended = new Map<number, NetworkDetail | undefined>();
  const holds = async (e: NetworkEntry) => {
    if (!body || !match) return true;
    const d =
      e.id === undefined ? undefined : ended.has(e.id) ? ended.get(e.id) : await detail(e.id);
    return textsOf(e, d, bodyOf(d, body.side)).some((t) => bodyHas(t, match));
  };
  const end = Date.now() + timeoutMs;
  let scoped: NetworkEntry[];
  for (;;) {
    scoped = (await read()).filter(
      (e) => e.url && (w.after === undefined || (e.id ?? Infinity) > w.after),
    );
    // a socket or a stream is looked in while it is open, as its messages come then
    const looked = scoped.filter((e) => (!e.inFlight || e.kind) && fits(e, w));
    const unread = looked.flatMap((e) =>
      e.id === undefined || e.inFlight || ended.has(e.id) ? [] : [e.id],
    );
    const got = body && match && unread.length > 0 ? await detail.many?.(unread) : undefined;
    for (const id of got ? unread : []) ended.set(id, got?.get(id));
    for (const e of looked) if (await holds(e)) return e;
    if (Date.now() >= end) break;
    await pause(Math.min(POLL_MS, Math.max(1, end - Date.now())));
  }
  const asked = clean(
    [w.method, w.contains, w.status, ...(w.has === undefined ? [] : [`has ${w.has}`])]
      .filter(Boolean)
      .join(' '),
  );
  const since = w.after === undefined ? '' : ` after id ${w.after}`;
  // what fits in most ways, and of those the newest
  const score = (e: NetworkEntry) =>
    Number(fits(e, { contains: w.contains })) * 4 +
    Number(fits(e, { method: w.method })) * 2 +
    Number(!e.inFlight && fits(e, { status: w.status }));
  const near = scoped.reduce<NetworkEntry | undefined>(
    (best, e) => (!best || score(e) >= score(best) ? e : best),
    undefined,
  );
  if (!near)
    throw new ToolError(
      `no request${asked ? ` ${asked}` : ''} in ${timeoutMs} ms${since}: the app made none`,
      'CHECK_FAILED',
    );
  const differs = [
    ...(fits(near, { contains: w.contains }) ? [] : [`its address has no ${w.contains ?? ''}`]),
    ...(fits(near, { method: w.method }) ? [] : [`${near.method ?? 'GET'}, not ${w.method ?? ''}`]),
    ...(near.inFlight && !near.kind
      ? ['it has not ended']
      : fits(near, { status: w.status })
        ? []
        : [`${near.error ? 'failed' : (near.status ?? 0)}, not ${w.status ?? ''}`]),
  ];
  if (differs.length === 0 && body && match && near.kind) {
    const said = textsOf(
      near,
      near.id === undefined ? undefined : await detail(near.id),
      undefined,
    );
    differs.push(
      said.length === 0
        ? 'its messages were not kept, or are no text'
        : `none of its ${said.length} messages kept has ${clean(body.rest)}`,
    );
  } else if (differs.length === 0 && body && match) {
    const text = bodyOf(near.id === undefined ? undefined : await detail(near.id), body.side);
    const json = match.path ? jsonOf(text) : undefined;
    const found = json && match.path ? valueAt(json.value, match.path) : undefined;
    differs.push(
      text === undefined
        ? `its ${body.side} body was not kept, or is no text`
        : found === undefined
          ? `its ${body.side} body has no ${clean(body.rest)}`
          : `its ${body.side} body has ${clean(keyed(match.path?.at(-1), found)).slice(0, 200)}`,
    );
  }
  throw new ToolError(
    `no request${asked ? ` ${asked}` : ''} in ${timeoutMs} ms${since}; nearest: ${shortLine(near, clean)} (id ${near.id ?? 0}): ${differs.join('; ')}`,
    'CHECK_FAILED',
    'capture_network read id gives it whole',
  );
}

/**
 * Where a flow's `request` steps look from: past the newest request of the capture as the run began, as they ask of
 * the run alone. A capture the run itself starts has only the run's own, and is looked at whole.
 */
export async function requestsFrom(s: Session) {
  const { serial } = s.device;
  const c = captures.read(serial);
  const way = wayOf(s, c);
  if (!c?.handle || !way) return () => undefined;
  // with no newest request known, a step would take one from before the run for the run's own
  const { entries } = await way.read(c.handle, true).catch((e: unknown) => {
    throw new ToolError(
      `the capture could not be read as the run began, so a request step cannot tell this run's requests from earlier ones: ${(e as Error).message}`,
      'CHECK_FAILED',
      'capture_network read says what the capture holds; capture_network start begins it anew',
    );
  });
  const last = entries.at(-1)?.id ?? -1;
  return () => (captures.read(serial)?.since === c.since && last >= 0 ? last : undefined);
}
