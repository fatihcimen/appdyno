import { pause, type NetworkAnswer, type NetworkDetail, type NetworkEntry } from '@appdyno/core';
import { fits, unseenLine, type Filter, type networkAnswers } from './network-answer.js';
import { captureDetail, type Detail } from './network-detail.js';
import { hasOf, type Has } from './network-has.js';
import { CERT_REFUSED, hostsUnread, unreadLine, untold } from './network-kept.js';
import { captures, readCapture, wayOf, type Capture } from './network-capture.js';
import { line, since } from './network-line.js';
import {
  judged,
  judgeOf,
  mayBeProblems,
  unlookedIn,
  wentWrong,
  type Judge,
} from './network-problems.js';
import { startOf } from './network-ties.js';
import { shortLine } from './network-watch.js';
import type { Session } from './session.js';
import { reply, ToolError } from './tool.js';

const POLL_MS = 250;
/** How long a check waits for its request where it is not told. */
export const CHECK_WAIT_MS = 5_000;

/** The request a check looks for: by a part of its address, its method, its status, and what a body of it holds. */
export type Wanted = Filter & {
  has?: string | undefined;
  timeoutMs?: number | undefined;
  /** The file it looks in, which holds all it will: nothing of it is waited for. */
  file?: string | undefined;
};

/** What a check looks in: a capture as it goes on, or a file, which is read once as it stands. */
type Looked = {
  read: () => Promise<Pick<NetworkAnswer, 'entries' | 'unseen'>>;
  detail: Detail;
  /** Why it may lack a request the app made: what it does not hold is then no proof of none. */
  lacks?: (() => Promise<string | undefined>) | undefined;
  /** What tells the problems among these requests by their GraphQL answers too; without it their statuses do. */
  judge?: (entries: NetworkEntry[]) => Promise<Judge> | Judge;
  /** Of these, the ones whose GraphQL answer was not looked in; none of a file, which is read whole. */
  unheard?: (entries: NetworkEntry[]) => NetworkEntry[];
};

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
    : 'capture_network read with har and id gives it whole';

/**
 * Looks at the capture until `enough` requests fit all a check asks, or its time has passed, and gives the last look:
 * the requests past `after`, those that fit, `enough` at the most, and those that may, each with why it cannot be told
 * (`lacking`). What has ended has its body read once; a socket or a stream is looked in while it is open, as its
 * messages come then.
 */
async function lookFor(
  { read, detail, judge, unheard }: Looked,
  given: Wanted,
  has: Has | undefined,
  enough: number,
) {
  let w = given;
  const ended = new Map<number, NetworkDetail | undefined>();
  const holds = async (e: NetworkEntry): Promise<boolean | string> => {
    if (!has) return true;
    const d =
      e.id === undefined ? undefined : ended.has(e.id) ? ended.get(e.id) : await detail(e.id);
    // what has ended is kept as it is now, where the way reads one at a time too
    if (e.id !== undefined && !e.inFlight) ended.set(e.id, d);
    return !!has.held(e, d) || (has.mayHold(e, d) ?? false);
  };
  const end = Date.now() + (w.file === undefined ? (w.timeoutMs ?? CHECK_WAIT_MS) : 0);
  for (let first = true; ; first = false) {
    const { entries, unseen } = await read();
    const scoped = entries.filter(
      (e) => e.url && (w.after === undefined || (e.id ?? Infinity) > w.after),
    );
    w = await judged(w, () => judge?.(scoped) ?? wentWrong);
    const looked = scoped.filter((e) => (!e.inFlight || e.kind) && fits(e, w));
    const unread = looked.flatMap((e) =>
      e.id === undefined || e.inFlight || ended.has(e.id) ? [] : [e.id],
    );
    const got = has && unread.length > 0 ? await detail.many?.(unread) : undefined;
    for (const id of got ? unread : []) ended.set(id, got?.get(id));
    const fit: NetworkEntry[] = [];
    const unsure: { e: NetworkEntry; why: string }[] = [];
    // of several that fit, the one meant is the newest; a count names them in their order
    for (const e of enough === 1 ? looked.toReversed() : looked) {
      if (fit.length >= enough) break;
      const held = await holds(e);
      if (held === true) fit.push(e);
      else if (held) unsure.push({ e, why: held });
    }
    if (fit.length >= enough || Date.now() >= end) {
      const unread = hostsUnread(entries, w.after);
      const beside = [...unseenLine(unseen), ...unreadLine(unread, w.file !== undefined)];
      const others = { contains: w.contains, method: w.method };
      const maybe =
        w.status === 'problem' ? (unheard?.(scoped) ?? []).filter((e) => fits(e, others)) : [];
      const mayFit = untold(unread, w.contains, entries);
      return { scoped, fit, unsure, unread: mayFit, maybe, beside, first };
    }
    await pause(Math.min(POLL_MS, Math.max(1, end - Date.now())));
  }
}

/** The most hosts a refusal names: the rest are counted. */
const MOST_HOSTS = 3;
/** Which hosts no more than the name of was read, as a refusal says it. */
function readByHost(hosts: string[]) {
  if (hosts.length === 1) return `${hosts[0] ?? ''} is read by its host only`;
  const more = hosts.length - MOST_HOSTS;
  const said = [...hosts.slice(0, MOST_HOSTS), ...(more > 0 ? [`${more} more`] : [])];
  return `${said.slice(0, -1).join(', ')} and ${said.at(-1) ?? ''} are read by their host only`;
}

/** The most requests a check that found none looks in once more, for the words in another part. */
const MOST_AGAIN = 200;

/** The first of these that holds what was asked anywhere in it. */
async function holding(es: NetworkEntry[], has: Has, detail: Detail) {
  const some = es.slice(0, MOST_AGAIN);
  const got = await detail.many?.(some.map((e) => e.id ?? 0));
  for (const e of some)
    if (has.anywhereIn(e, got ? got.get(e.id ?? 0) : await detail(e.id ?? 0))) return e;
  return undefined;
}

/**
 * Refuses a check that nothing fitted, with the request that came nearest and what of it differed, so that a miss says
 * why with no read of the list.
 */
async function missed(
  { detail, lacks }: Looked,
  {
    scoped,
    maybe,
    beside,
  }: Pick<Awaited<ReturnType<typeof lookFor>>, 'scoped' | 'maybe' | 'beside'>,
  w: Wanted,
  has: Has | undefined,
  clean: (text: string) => string,
): Promise<never> {
  const lacked = await lacks?.();
  const asked = `no request${askedOf(w, clean)} in ${within(w)}${sinceOf(w)}${lacked ? `, and ${lacked}` : ''}`;
  const aside = [...(maybe.length > 0 ? [unlookedIn(maybe.length)] : []), ...beside]
    .map((l) => `; ${clean(l)}`)
    .join('');
  // what fits in most ways, and of those the newest
  const score = (e: NetworkEntry) =>
    Number(fits(e, { contains: w.contains })) * 4 +
    Number(fits(e, { method: w.method })) * 2 +
    Number(!e.inFlight && fits(e, { status: w.status }));
  const best = Math.max(...scoped.map(score));
  const alike = scoped.filter((e) => score(e) === best).reverse();
  const whole = alike[0] && fits(alike[0], w) && (!alike[0].inFlight || !!alike[0].kind);
  // of those that fit in all but `has`, one that holds it in another part than was asked of is what was meant
  const near = (whole && has && (await holding(alike, has, detail))) || alike[0];
  if (!near)
    throw new ToolError(
      `${asked}: ${w.file === undefined ? 'the capture has none' : 'it holds none'}${aside}`,
      'CHECK_FAILED',
    );
  const differs = [
    ...(fits(near, { contains: w.contains }) ? [] : [`its address has no ${w.contains ?? ''}`]),
    ...(fits(near, { method: w.method }) ? [] : [`${near.method ?? 'GET'}, not ${w.method ?? ''}`]),
    ...(near.inFlight && !near.kind
      ? ['it has not ended']
      : fits(near, { status: w.status })
        ? []
        : [
            `${near.error ? 'failed' : (near.status ?? 0)}, not ${w.status ?? ''}${w.status === 'failed' && wentWrong(near) ? ', as an answer came: status problem takes it' : ''}`,
          ]),
  ];
  if (differs.length === 0 && has)
    differs.push(has.instead(near, near.id === undefined ? undefined : await detail(near.id)));
  throw new ToolError(
    `${asked}; nearest: ${named([near], clean)}: ${differs.join('; ')}${aside}`,
    'CHECK_FAILED',
    readHint(w),
  );
}

/**
 * Waits out the whole of the check's time, as one more may come until its end, and gives the `n` requests that fit.
 * Refused at once where more than `n` fit, and at the end where fewer did, or where one that fits by its address and
 * method has not ended, or was kept only in part: a check that passes on what did not come never passes on a request
 * still under way, nor on one it could not look in whole, nor where the list may lack one. What else the capture does
 * not see is said beside it.
 */
async function awaitCount(
  from: Looked,
  w: Wanted,
  has: Has | undefined,
  n: number,
  clean: (text: string) => string,
): Promise<{ found: NetworkEntry[]; beside: string[] }> {
  // one too many is enough of a capture that goes on; a file is there whole, and so is its count
  const enough = w.file === undefined ? n + 1 : Infinity;
  const { scoped, fit, unsure, unread, maybe, beside } = await lookFor(from, w, has, enough);
  const asked = askedOf(w, clean);
  const some = (k: number) => `${k} request${k === 1 ? '' : 's'}`;
  if (fit.length > n)
    throw new ToolError(
      `${some(fit.length)}${asked}${sinceOf(w)} came, where ${n === 0 ? 'none' : `only ${n}`} may: ${named(fit, clean)}`,
      'CHECK_FAILED',
      readHint(w),
    );
  // a list that may lack a request passes no count: what it lacks may be one more
  const lacks = await from.lacks?.();
  if (lacks !== undefined)
    throw new ToolError(
      w.file === undefined
        ? `${some(fit.length)}${asked} in ${within(w)}${sinceOf(w)}, and ${lacks}: ${n === 0 ? 'none' : n} cannot be told`
        : `${some(fit.length)}${asked} in what could be read of ${within(w)}, and ${lacks}: ${n === 0 ? 'none' : n} cannot be told of it`,
      'CHECK_FAILED',
      w.file === undefined
        ? 'capture_network stop, then start, goes into the app as it runs now; then do the steps again'
        : 'export the session again and check that file',
    );
  // of a host read by its name alone no request is known, and a connection to it counted is no count of them
  const { contains } = w;
  if (unread.length > 0) {
    const [why, of] = w.file === undefined ? [`, ${CERT_REFUSED}`, ''] : ['', ' of it'];
    throw new ToolError(
      `${some(fit.length)}${asked} in ${within(w)}${sinceOf(w)}, and ${readByHost(unread)}${why}: ${n === 0 ? 'none' : n} cannot be told${of}`,
      'CHECK_FAILED',
      `${contains?.includes('://') ? '' : 'contains with the whole address, as https://api.example.com/v1/pay, leaves every other host out; '}${
        w.file === undefined
          ? 'capture_network paths says which way reads the app whole'
          : 'record a session that reads the host whole, and check that file'
      }`,
    );
  }
  const open = scoped.filter(
    (e) => e.inFlight && !e.kind && fits(e, { contains: w.contains, method: w.method }),
  );
  if (open.length > 0)
    throw new ToolError(
      `${some(open.length)}${askedOf({ contains: w.contains, method: w.method }, clean)} had not ended in ${within(w)}, and may yet fit: ${named(open, clean)}`,
      'CHECK_FAILED',
      'a longer timeoutMs waits for it to end',
    );
  if (maybe.length > 0)
    throw new ToolError(
      `${some(maybe.length)}${askedOf({ contains: w.contains, method: w.method }, clean)} may be a problem: ${named(maybe, clean)}: ${unlookedIn(maybe.length)}`,
      'CHECK_FAILED',
      'status 4xx, 5xx or failed asks nothing of what a GraphQL answer holds',
    );
  if (unsure.length > 0)
    throw new ToolError(
      `${some(unsure.length)}${askedOf({ ...w, has: undefined }, clean)} could not be looked in whole, and may have ${clean(w.has ?? '')}: ${named([unsure[0]?.e ?? {}], clean)}: ${unsure[0]?.why ?? ''}${unsure.length > 1 ? `; and ${unsure.length - 1} more` : ''}`,
      'CHECK_FAILED',
      'contains, method, status or after leaves such requests out; a body is kept to 4 MB',
    );
  // a saved address has dots where a value was hidden: one asked for that is hidden so may be what stood there
  const shown = contains && clean(`?${contains}`).slice(1);
  const masked =
    shown === contains
      ? []
      : scoped.filter((e) => fits(e, { ...w, contains: shown }) && !fits(e, { contains }));
  if (masked.length > 0)
    throw new ToolError(
      `${some(masked.length)} ${masked.length === 1 ? 'has a value of its address' : 'have a value of their address'} hidden, and may have ${shown ?? ''}: ${named(masked, clean)}`,
      'CHECK_FAILED',
      'method, status or after leaves such requests out; a capture that runs has the address whole',
    );
  if (fit.length === n) return { found: fit, beside };
  if (fit.length === 0) return missed(from, { scoped, maybe, beside }, w, has, clean);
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
  // counts have no address: a check of them would find none whatever the app asked for
  if (now.via === 'bytes' || now.via === 'packets')
    throw new ToolError(
      `${now.via} lists no requests, so no check can look for one in it`,
      'UNSUPPORTED',
      'capture_network paths says which ways list requests',
    );
  // a capture stopped or begun anew in the wait sees none of what this one would: what it lacks is no pass
  const again = async () => {
    if (captures.read(serial)?.since !== now.since)
      throw new ToolError(
        `the capture on ${serial} ended during the wait`,
        'CHECK_FAILED',
        'capture_network start begins one anew',
      );
    return (await readCapture(s, now, true)) ?? read;
  };
  // asked of the device once, at the end of the wait: the app may have started again in it
  const lacks = async () => {
    const last = await readCapture(s, now);
    // past the gap is what comes after a request that began past it: one that only ended there may have begun before
    const from = last?.entries.find((e) => e.id === w.after);
    const past = from !== undefined && startOf(from) >= (last?.lacksUntil ?? Infinity);
    return past ? undefined : last?.lacks;
  };
  return checkedIn(
    {
      read: again,
      detail: captureDetail(s, now),
      lacks,
      judge: (entries) => judgeOf(s, now, entries, Infinity),
      unheard: (entries) => mayBeProblems(serial, now, entries),
      source: now.via,
    },
    w,
    many,
    answers,
  );
}

/** The same check of whatever `from` reads: a capture as it goes on, or a file, which is read once as it stands. */
export async function checkedIn(
  { source, ...given }: Looked & { source: string },
  w: Wanted,
  { absent, count }: HowMany,
  { clean, shownOf }: Pick<ReturnType<typeof networkAnswers>, 'clean' | 'shownOf'>,
) {
  if (absent && count !== undefined)
    throw new ToolError('absent is count: 0: give one of them', 'INVALID_ARGUMENT');
  // words copied from an answer hold `•••` where the address kept has the value: they are looked for as it was shown
  const shown = async () => {
    const { entries, ...rest } = await given.read();
    return { ...rest, entries: entries.map(shownOf) };
  };
  const from = w.contains?.includes('•••') ? { ...given, read: shown } : given;
  const has = w.has === undefined ? undefined : hasOf(w.has, clean, false);
  const n = absent ? 0 : count;
  if (n === undefined) {
    const { fit, first, unsure, ...rest } = await lookFor(from, w, has, 1);
    const found = shownOf(fit[0] ?? (await missed(from, rest, w, has, clean)));
    // there before the check began, with nothing said of what came before: it may be an older one than was meant
    const old = first && w.after === undefined && w.file === undefined && found.id !== undefined;
    const age = Date.now() - Date.parse(found.at ?? '');
    const before = `${age >= 0 ? `${since(age)} ` : ''}before this check; after: ${found.id ?? 0} waits for a newer one`;
    // the newest are looked in first, and the look ends at the one that fits: each that may is newer than it
    const [newer] = unsure;
    const t = [
      `found: ${line(found, true)}${old ? `, ${before}` : ''}`,
      ...(newer
        ? [
            `${unsure.length === 1 ? 'a newer one' : `${unsure.length} newer ones`} could not be looked in whole: ${named([newer.e], clean)}: ${newer.why}`,
          ]
        : []),
    ].join('\n');
    return reply(t, { done: t, entries: [found], source });
  }
  const counted = await awaitCount(from, w, has, n, clean);
  const found = counted.found.map(shownOf);
  const t = [
    n === 0
      ? `none: no request${askedOf(w, clean)} in ${within(w)}${sinceOf(w)}`
      : `found ${n} in ${within(w)}:`,
    ...found.map((e) => line(e, true)),
    ...counted.beside.map(clean),
  ].join('\n');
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
