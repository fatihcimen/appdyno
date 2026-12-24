import { pause, type NetworkAnswer, type NetworkDetail, type NetworkEntry } from '@appdyno/core';
import { bodyHas, bodyMatch, jsonOf, valueAt, valueText } from '@appdyno/flows';
import { fits, line, type Filter, type networkAnswers } from './network-answer.js';
import { textsOf } from './network-messages.js';
import { lacking } from './network-kept.js';
import { captures, readCapture, wayOf, type Capture } from './network-capture.js';
import { shortLine } from './network-watch.js';
import type { Session } from './session.js';
import { reply, ToolError } from './tool.js';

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
export type Wanted = Filter & {
  has?: string | undefined;
  timeoutMs?: number | undefined;
  /** The file it looks in, which holds all it will: nothing of it is waited for. */
  file?: string | undefined;
  /** Why that file may lack a request its session made: what it does not hold is then no proof of none. */
  lacks?: string | undefined;
};

/** A request's headers and bodies by its id; `many`, many at once where the way reads many so, each read once. */
export type Detail = ((id: number) => Promise<NetworkDetail | undefined>) & {
  many?: (ids: number[]) => Promise<Map<number, NetworkDetail>> | undefined;
};

/** The requests a read with `has` looks in: the latest that fit what else it asks, as each is read from the capture. */
const MAX_SEARCHED = 200;

/**
 * A read narrowed to the requests whose body or messages hold `has`, as a check reads it: the request's body, or the
 * answer's after `response:`. A body is in no line of the list, so each request that fits what else is asked is read
 * for it, the latest of them to a bound that the answer's note says where it cut; and it says which it could look in
 * only in part.
 */
export async function searched<A extends Filter>(
  read: NetworkAnswer,
  detail: Detail,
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
  const partly: number[] = [];
  // one after another, where the way reads each by itself
  for (const e of looked) {
    const id = e.id ?? 0;
    const d = got ? got.get(id) : await detail(id);
    if (textsOf(e, d, bodyOf(d, side)).some((t) => bodyHas(t, match))) among.add(id);
    else if (lacking(e, d, side)) partly.push(id);
  }
  const cut =
    fit.length > looked.length
      ? `has looked in the latest ${looked.length} of ${fit.length} requests: contains, method, status or after narrows them`
      : undefined;
  const some = partly.slice(-MOST_NAMED).join(', ');
  const unsure =
    partly.length > 0
      ? `${partly.length} of the ${looked.length} looked in ${partly.length === 1 ? 'was' : 'were'} kept only in part or not at all, and may have it: id ${some}${partly.length > MOST_NAMED ? ' the latest' : ''}`
      : undefined;
  const note = [read.note, cut, unsure].filter(Boolean).join('; ');
  return { read: { ...read, ...(note && { note }) }, asked: { ...asked, among } };
}

/** What a check asks, as its answers say it after a space: ` POST /v1/pay 2xx has user=Ada`. */
const askedOf = (w: Wanted, clean: (text: string) => string) => {
  const words = [w.method, w.contains, w.status, ...(w.has === undefined ? [] : [`has ${w.has}`])];
  const asked = clean(words.filter(Boolean).join(' '));
  return asked ? ` ${asked}` : '';
};
/** Where a check looked: for how long in a capture, or in which file. */
const within = (w: Wanted) => w.file ?? `${w.timeoutMs ?? CHECK_WAIT_MS} ms`;
const sinceOf = (w: Wanted) => (w.after === undefined ? '' : ` after id ${w.after}`);

/** The most requests a check's refusal names: the rest are counted. */
const MOST_NAMED = 5;

/** Requests by their place and their ids, as a check's answer names what it saw. */
const named = (es: NetworkEntry[], clean: (text: string) => string) =>
  [
    ...es.slice(0, MOST_NAMED).map((e) => `${shortLine(e, clean)} (id ${e.id ?? 0})`),
    ...(es.length > MOST_NAMED ? [`and ${es.length - MOST_NAMED} more`] : []),
  ].join('; ');

const readHint = (w: Wanted) =>
  w.file === undefined
    ? 'capture_network read id gives it whole'
    : 'the file, which is JSON, has its headers and bodies';

/**
 * Looks at the capture until `enough` requests fit all a check asks, or its time has passed, and gives the last look:
 * the requests past `after`, those that fit, `enough` at the most, and those that may, each with why it cannot be told
 * (`lacking`). What has ended has its body read once; a socket or a stream is looked in while it is open, as its
 * messages come then.
 */
async function lookFor(
  read: () => Promise<NetworkEntry[]>,
  detail: Detail,
  w: Wanted,
  enough: number,
) {
  const body = w.has === undefined ? undefined : sideOf(w.has, 'request');
  const match = body && bodyMatch(body.rest);
  const ended = new Map<number, NetworkDetail | undefined>();
  const holds = async (e: NetworkEntry): Promise<boolean | string> => {
    if (!body || !match) return true;
    const d =
      e.id === undefined ? undefined : ended.has(e.id) ? ended.get(e.id) : await detail(e.id);
    // what has ended is kept as it is now, where the way reads one at a time too
    if (e.id !== undefined && !e.inFlight) ended.set(e.id, d);
    const has = textsOf(e, d, bodyOf(d, body.side)).some((t) => bodyHas(t, match));
    return has || (lacking(e, d, body.side) ?? false);
  };
  const end = Date.now() + (w.file === undefined ? (w.timeoutMs ?? CHECK_WAIT_MS) : 0);
  for (;;) {
    const scoped = (await read()).filter(
      (e) => e.url && (w.after === undefined || (e.id ?? Infinity) > w.after),
    );
    const looked = scoped.filter((e) => (!e.inFlight || e.kind) && fits(e, w));
    const unread = looked.flatMap((e) =>
      e.id === undefined || e.inFlight || ended.has(e.id) ? [] : [e.id],
    );
    const got = body && match && unread.length > 0 ? await detail.many?.(unread) : undefined;
    for (const id of got ? unread : []) ended.set(id, got?.get(id));
    const fit: NetworkEntry[] = [];
    const unsure: { e: NetworkEntry; why: string }[] = [];
    for (const e of looked) {
      if (fit.length >= enough) break;
      const held = await holds(e);
      if (held === true) fit.push(e);
      else if (held) unsure.push({ e, why: held });
    }
    if (fit.length >= enough || Date.now() >= end) return { scoped, fit, unsure };
    await pause(Math.min(POLL_MS, Math.max(1, end - Date.now())));
  }
}

/**
 * Refuses a check that nothing fitted, with the request that came nearest and what of it differed, so that a miss says
 * why with no read of the list.
 */
async function missed(
  scoped: NetworkEntry[],
  detail: Detail,
  w: Wanted,
  clean: (text: string) => string,
): Promise<never> {
  const body = w.has === undefined ? undefined : sideOf(w.has, 'request');
  const match = body && bodyMatch(body.rest);
  const asked = `no request${askedOf(w, clean)} in ${within(w)}${sinceOf(w)}${w.lacks ? `, and ${w.lacks}` : ''}`;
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
      `${asked}: ${w.file === undefined ? 'the app made none' : 'it holds none'}`,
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
    const d = near.id === undefined ? undefined : await detail(near.id);
    const part = lacking(near, d, body.side);
    const text = bodyOf(d, body.side);
    const json = match.path ? jsonOf(text) : undefined;
    const found = json && match.path ? valueAt(json.value, match.path) : undefined;
    differs.push(
      text === undefined
        ? (part ?? `its ${body.side} body was not kept, or is no text`)
        : found === undefined
          ? part
            ? `${part}, with no ${clean(body.rest)}`
            : `its ${body.side} body has no ${clean(body.rest)}`
          : `its ${body.side} body has ${clean(keyed(match.path?.at(-1), found)).slice(0, 200)}`,
    );
  }
  throw new ToolError(
    `${asked}; nearest: ${named([near], clean)}: ${differs.join('; ')}`,
    'CHECK_FAILED',
    readHint(w),
  );
}

/**
 * Waits out the whole of the check's time, as one more may come until its end, and gives the `n` requests that fit.
 * Refused at once where more than `n` fit, and at the end where fewer did, or where one that fits by its address and
 * method has not ended, or was kept only in part: a check that passes on what did not come never passes on a request
 * still under way, nor on one it could not look in whole.
 */
async function awaitCount(
  read: () => Promise<NetworkEntry[]>,
  detail: Detail,
  w: Wanted,
  n: number,
  clean: (text: string) => string,
): Promise<NetworkEntry[]> {
  // one too many is enough of a capture that goes on; a file is there whole, and so is its count
  const enough = w.file === undefined ? n + 1 : Infinity;
  const { scoped, fit, unsure } = await lookFor(read, detail, w, enough);
  const asked = askedOf(w, clean);
  const some = (k: number) => `${k} request${k === 1 ? '' : 's'}`;
  if (fit.length > n)
    throw new ToolError(
      `${some(fit.length)}${asked}${sinceOf(w)} came, where ${n === 0 ? 'none' : `only ${n}`} may: ${named(fit, clean)}`,
      'CHECK_FAILED',
      readHint(w),
    );
  // a file cut short passes no count: what it lacks may be one more
  if (w.lacks !== undefined)
    throw new ToolError(
      `${some(fit.length)}${asked} in what could be read of ${within(w)}, and ${w.lacks}: ${n === 0 ? 'none' : n} cannot be told of it`,
      'CHECK_FAILED',
      'export the session again and check that file',
    );
  const open = scoped.filter(
    (e) => e.inFlight && !e.kind && fits(e, { contains: w.contains, method: w.method }),
  );
  if (open.length > 0)
    throw new ToolError(
      `${some(open.length)}${askedOf({ contains: w.contains, method: w.method }, clean)} had not ended in ${within(w)}, and may yet fit: ${named(open, clean)}`,
      'CHECK_FAILED',
      'a longer timeoutMs waits for it to end',
    );
  if (unsure.length > 0)
    throw new ToolError(
      `${some(unsure.length)}${askedOf({ ...w, has: undefined }, clean)} could not be looked in whole, and may have ${clean(w.has ?? '')}: ${named([unsure[0]?.e ?? {}], clean)}: ${unsure[0]?.why ?? ''}${unsure.length > 1 ? `; and ${unsure.length - 1} more` : ''}`,
      'CHECK_FAILED',
      'contains, method, status or after leaves such requests out; a body is kept to 64 kB',
    );
  if (fit.length === n) return fit;
  if (fit.length === 0) return missed(scoped, detail, w, clean);
  throw new ToolError(
    `only ${some(fit.length)}${asked} in ${within(w)}${sinceOf(w)}, where ${n} must: ${named(fit, clean)}`,
    'CHECK_FAILED',
    readHint(w),
  );
}

/** How many requests a check asks for: none with `absent`, or by its count; nothing where one is enough. */
export type HowMany = { absent?: boolean | undefined; count?: number | undefined };

/**
 * A check's answer, its capture read again at each look: the request it waited for, by its line with its id; or with
 * `absent`, none, and with `count`, that many, in the whole of its wait.
 */
export function checked(
  s: Session,
  now: Capture,
  read: NetworkAnswer,
  w: Wanted,
  many: HowMany,
  answers: ReturnType<typeof networkAnswers>,
) {
  const serial = s.device.serial;
  // a capture stopped or begun anew in the wait sees none of what this one would: what it lacks is no pass
  const again = async () => {
    if (captures.read(serial)?.since !== now.since)
      throw new ToolError(
        `the capture on ${serial} ended during the wait`,
        'CHECK_FAILED',
        'capture_network start begins one anew',
      );
    return ((await readCapture(s, now, true)) ?? read).entries;
  };
  return checkedIn(
    { read: again, detail: answers.detailOf(s, now), source: now.via },
    w,
    many,
    answers,
  );
}

/** The same check of whatever `from` reads: a capture as it goes on, or a file, which is read once as it stands. */
export async function checkedIn(
  from: { read: () => Promise<NetworkEntry[]>; detail: Detail; source: string },
  w: Wanted,
  { absent, count }: HowMany,
  { clean, shownOf }: Pick<ReturnType<typeof networkAnswers>, 'clean' | 'shownOf'>,
) {
  if (absent && count !== undefined)
    throw new ToolError('absent is count: 0: give one of them', 'INVALID_ARGUMENT');
  const { detail, source } = from;
  // words copied from an answer hold `•••` where the address kept has the value: they are looked for as it was shown
  const read = w.contains?.includes('•••')
    ? async () => (await from.read()).map(shownOf)
    : from.read;
  const n = absent ? 0 : count;
  if (n === undefined) {
    const { scoped, fit } = await lookFor(read, detail, w, 1);
    const found = shownOf(fit[0] ?? (await missed(scoped, detail, w, clean)));
    const t = `found: ${line(found, true)}`;
    return reply(t, { done: t, entries: [found], source });
  }
  const found = (await awaitCount(read, detail, w, n, clean)).map(shownOf);
  const t =
    n === 0
      ? `none: no request${askedOf(w, clean)} in ${within(w)}${sinceOf(w)}`
      : [`found ${n} in ${within(w)}:`, ...found.map((e) => line(e, true))].join('\n');
  return reply(t, { done: t, entries: found, source });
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
