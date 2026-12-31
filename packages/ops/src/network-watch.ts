import { pause, type NetworkEntry, type Screen } from '@appdyno/core';
import { SETTLE_DEFAULT } from '@appdyno/protocol';
import { howOf } from './network-line.js';
import { captures, takesRules, wayOf, type Capture } from './network-capture.js';
import { countOf, insideAlone, judgeOf, type Judge } from './network-problems.js';
import { actionBegan, addressOf, placeOf, startOf } from './network-ties.js';
import type { Session } from './session.js';
import { ToolError } from './tool.js';
import { hintSaid } from './listed.js';

/** The system's number for a request the app itself gave up: no failure of the network's. */
const GIVEN_UP = -999;
/** What a rule or the throttle did by itself: asked for, so `strict` does not fail for it. */
const MADE: ReadonlySet<string | undefined> = new Set([
  'mocked',
  'failed',
  'lost',
  'changed',
  'held',
]);
/** Requests an answer names, of the problems and of the rest it tells of: past these they are counted. */
const MAX_TOLD = 3;

/** The finished requests an action's answer has looked at, by device, of the capture that began at `since`. */
const looked = new Map<string, { since: number; ids: Set<number> }>();

/** A transport's failure that was the network's: one the app gave up, or that ended with the app, is none. */
const broke = (e: NetworkEntry) => !!e.error && e.code !== undefined && e.code !== GIVEN_UP;
/** What broke by itself or by a rule: refused, or left with no answer by the network. */
const refusedOrBroke = (e: NetworkEntry) => (e.status ?? 0) >= 400 || broke(e);
/** What `strict` fails for: the server's own fault or the network's, which no rule made. */
const unexpected = (e: NetworkEntry) => !MADE.has(e.how) && ((e.status ?? 0) >= 500 || broke(e));

/** A request in the fewest words that tell it from another: what was asked, of where, and how it ended. */
export const shortLine = (e: NetworkEntry, clean: (text: string) => string) =>
  `${e.method ?? 'GET'} ${clean(placeOf(e.url))} ${e.inFlight ? 'in flight' : e.error ? `failed: ${clean(e.error)}` : (e.status ?? 0)}${howOf(e)}`;

/**
 * Why a capture could not be read, as an answer says it. A list not read is no list of none that failed: under the
 * capture's strict that is no pass, refused with what was done.
 */
export function notRead(
  c: Capture,
  done: string,
  message: string,
  clean: (text: string) => string,
  hint: string,
  dispatched?: true,
): string {
  const why = `the capture could not be read: ${clean(message)}`;
  if (!c.strict) return why;
  throw new ToolError(
    [...(done ? [done] : []), `network strict: ${why}`].join('\n'),
    'CHECK_FAILED',
    hint,
    dispatched,
  );
}

/** Ranges of ids an action's line names, and requests it made more than once: past these they are counted. */
const MAX_RANGES = 3;
const MAX_AGAIN = 2;

/** Ids as runs, the first few, then how many more: `41–43, 45 +2`. */
function rangesOf(ids: number[]) {
  const runs: [number, number][] = [];
  for (const id of ids.toSorted((a, b) => a - b)) {
    const run = runs.at(-1);
    if (run && id === run[1] + 1) run[1] = id;
    else runs.push([id, id]);
  }
  const more = runs.slice(MAX_RANGES).reduce((n, [a, b]) => n + b - a + 1, 0);
  return `${runs
    .slice(0, MAX_RANGES)
    .map(([a, b]) => (a === b ? String(a) : `${a}–${b}`))
    .join(', ')}${more ? ` +${more}` : ''}`;
}

/** What makes two requests of one action the same request: its method and path, with no query. */
const askedOf = (e: NetworkEntry) => `${e.method ?? 'GET'} ${addressOf(e.url).path}`;

/** Requests an answer names, the first few, then how many more. */
const someOf = (es: NetworkEntry[], named: (e: NetworkEntry) => string) =>
  `${es.slice(0, MAX_TOLD).map(named).join(', ')}${es.length > MAX_TOLD ? ` and ${es.length - MAX_TOLD} more` : ''}`;

/**
 * The line that names the requests an action began, by their ids; then the problems among them, as `status: problem`
 * lists them, each as its own line would name it, and apart from them what a rule or the throttle ended; and the ones
 * it made more than once, as a screen that fetches the same thing twice on one tap. None where it began none.
 */
function requestsLine(
  mine: NetworkEntry[],
  bad: NetworkEntry[],
  wrong: Judge,
  named: (e: NetworkEntry) => string,
  clean: (text: string) => string,
) {
  if (mine.length === 0) return [];
  // one the app gave up is named last: what broke by itself is what a reader looks for
  const gaveUp = (e: NetworkEntry) => Number(!!e.error && !refusedOrBroke(e));
  const problems = bad.filter(wrong).sort((a, b) => gaveUp(a) - gaveUp(b));
  const made = bad.filter((e) => !wrong(e));
  const asked = new Map<string, number>();
  for (const e of mine) asked.set(askedOf(e), (asked.get(askedOf(e)) ?? 0) + 1);
  const again = [...asked]
    .filter(([, n]) => n > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_AGAIN)
    .map(([what, n]) => `${clean(what)} ×${n}`);
  const parts = [
    `requests: ${mine.length === 1 ? 'id' : 'ids'} ${rangesOf(mine.map((e) => e.id ?? 0))}`,
    ...(problems.length > 0 ? [`${countOf(problems.length)}: ${someOf(problems, named)}`] : []),
    ...(made.length > 0
      ? [`${made.length} by a rule or the throttle: ${someOf(made, named)}`]
      : []),
    ...(again.length > 0 ? [again.join(', ')] : []),
  ];
  return [parts.join('; ')];
}

/**
 * While the probe's capture runs, what an action's answer says of the app's requests, from one read of the capture once
 * the action is done: a line that names the requests the action began, with the problems among them, so that a tap's
 * three calls, and a 500 among them, are said with no read of the list; and a line for each other request that broke
 * since the last answer, as one begun before the action that ended after it, which says so. Each is told once.
 * `acted`: the call was an action, whose requests are tied to it; a flow's step that only looks takes none. Under the
 * capture's `strict`, a failure that no rule made refuses the action, with what it did. An iPhone's trace, read at its
 * stop alone, and a Flutter app's Dart VM, which an action does not read, have each action's requests tied to it at
 * the stop, by when they began.
 */
export async function failedSince(
  s: Session,
  began: number,
  done: string,
  clean: (text: string) => string,
  acted = true,
): Promise<string[]> {
  const { serial } = s.device;
  const act = { at: began, ms: Date.now() - began };
  const c = captures.read(serial);
  // a capture read only at its stop, or one an action would wait on a read of, ties its requests by time there
  if ((c?.via === 'trace' || c?.via === 'dart') && acted) actionBegan(serial, c.since, act);
  // the probe's alone: appdyno's proxy takes every app's requests, and another app's are no action's
  if (c?.via !== 'probe') return [];
  let entries: NetworkEntry[];
  try {
    const way = wayOf(s, c);
    if (!c.handle || !way) throw new Error('this device has no capture by the probe to read');
    ({ entries } = await way.read(c.handle, true));
  } catch (e) {
    const why = notRead(
      c,
      done,
      (e as Error).message,
      clean,
      'what it did stands; capture_network read says what the capture holds, capture_network start begins it anew, and capture_network mock strict: false ends this',
      true,
    );
    return [`network: ${why}`];
  }
  // what this Mac sent again is no request of the app's
  const ended = entries.filter((e) => !e.inFlight && e.id !== undefined && e.how !== 'resent');
  const wrong = await judgeOf(s, c, ended);
  let seen = looked.get(serial);
  if (seen?.since !== c.since) {
    // the first action of a capture answers for what came since it began, and for nothing before
    seen = {
      since: c.since,
      ids: new Set(ended.filter((e) => Date.parse(e.at ?? '') < began).map((e) => e.id ?? 0)),
    };
    looked.set(serial, seen);
  }
  const ids = seen.ids;
  const bad = ended.filter((e) => !ids.has(e.id ?? 0) && (refusedOrBroke(e) || wrong(e)));
  for (const e of ended) ids.add(e.id ?? 0);
  const line = (e: NetworkEntry) =>
    `${shortLine(e, clean)}${insideAlone(e, wrong) ? ' with GraphQL errors' : ''} (id ${e.id ?? 0}${startOf(e) < began ? ', before this action' : ''})`;
  const mine = acted ? actionBegan(serial, c.since, act, entries) : [];
  const breaking = c.strict ? bad.filter(unexpected) : [];
  if (breaking.length > 0)
    throw new ToolError(
      [...(done ? [done] : []), ...breaking.map((e) => `network strict: ${line(e)}`)].join('\n'),
      'CHECK_FAILED',
      'what it did stands, and read_screen shows what that left; capture_network read id gives the request whole; capture_network mock strict: false ends this',
      true,
    );
  const own = new Set(mine.map((e) => e.id));
  // of those the action did not begin, one the app gave up, or that ended with the app, is no news of it
  const others = bad.filter(
    (e) => !own.has(e.id ?? 0) && (refusedOrBroke(e) || insideAlone(e, wrong)),
  );
  return [
    ...requestsLine(
      mine,
      bad.filter((e) => own.has(e.id ?? 0)),
      wrong,
      line,
      clean,
    ),
    ...others.slice(0, MAX_TOLD).map((e) => `network: ${line(e)}`),
    ...(others.length > MAX_TOLD
      ? [
          `network: ${others.length - MAX_TOLD} more like these: ${hintSaid('capture_network read')} lists them first`,
        ]
      : []),
  ];
}

/** The longest an action waits for the app's requests: one under way longer is a long poll, or one that hangs. */
export const REQUESTS_WAIT_MS = 5_000;
/** Reads of the capture apart while an action waits for its requests: each a read of a file on this Mac. */
const REQUESTS_READ_MS = 100;

/**
 * The app's requests under way that an action began, in a capture by the probe or appdyno's proxy: none begun before
 * it, as a proxy carries every app's, and no socket, stream or tunnel of HTTPS passed unread, which stays open. None
 * where no such capture runs.
 */
async function begunSince(s: Session, began: number) {
  const c = captures.read(s.device.serial);
  const way = takesRules(c) ? wayOf(s, c) : undefined;
  if (!c?.handle || !way) return [];
  const { entries } = await way.read(c.handle, true);
  return entries.filter(
    (e) => e.inFlight && !e.kind && e.method !== 'CONNECT' && Date.parse(e.at ?? '') >= began,
  );
}

/**
 * The screen once the app's requests an action began have ended, settled again, and what the answer says of the wait;
 * the screen as it was, and nothing said, where none was under way. It waits while one is under way for less than
 * REQUESTS_WAIT_MS: one past that, a long poll, is named and not waited for.
 */
export async function afterRequests(
  s: Session,
  began: number,
  clean: (text: string) => string,
  screen: Screen,
  settled: boolean | undefined,
) {
  // a request a rule holds waits for a person or an agent, never for this
  const short = (e: NetworkEntry) => (e.ms ?? 0) < REQUESTS_WAIT_MS && !e.holding;
  const named = (list: NetworkEntry[]) =>
    list
      .slice(0, MAX_TOLD)
      .map((e) => `${e.method ?? 'GET'} ${clean(placeOf(e.url))}`)
      .join(', ') + (list.length > MAX_TOLD ? ` and ${list.length - MAX_TOLD} more` : '');
  const read = () => begunSince(s, began).catch(() => []);
  let flying = await read();
  const held = () => {
    const now = flying.filter((e) => e.holding);
    return now.length > 0
      ? [
          `network: held by a rule, not waited for: ${named(now)}; ${hintSaid('capture_network release')} lets it go`,
        ]
      : [];
  };
  if (!flying.some(short)) return { screen, settled, notes: held() };
  const waited = new Map<number, NetworkEntry>();
  const from = Date.now();
  while (flying.some(short) && Date.now() - from < REQUESTS_WAIT_MS) {
    for (const e of flying.filter(short)) waited.set(e.id ?? 0, e);
    await pause(REQUESTS_READ_MS);
    flying = await read();
  }
  const ended = [...waited.values()].filter((e) => !flying.some((f) => f.id === e.id));
  const left = flying.filter((e) => !short(e) && !e.holding);
  const notes = [
    `network: waited ${((Date.now() - from) / 1_000).toFixed(1)} s for the app's requests${ended.length > 0 ? `: ${named(ended)}` : ''}`,
    ...(left.length > 0
      ? [
          `network: still in flight past ${REQUESTS_WAIT_MS / 1_000} s, not waited for: ${named(left)}`,
        ]
      : []),
    ...held(),
  ];
  const now = await s.settle(SETTLE_DEFAULT.quietMs, SETTLE_DEFAULT.maxMs);
  return { screen: now.screen, settled: now.settled, notes };
}
