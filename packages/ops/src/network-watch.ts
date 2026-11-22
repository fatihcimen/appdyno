import { pause, type NetworkEntry, type Screen } from '@appdyno/core';
import { SETTLE_DEFAULT } from '@appdyno/protocol';
import { howOf } from './network-answer.js';
import { captures, takesRules, wayOf, type Capture } from './network-capture.js';
import type { Session } from './session.js';
import { ToolError } from './tool.js';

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
/** Failed requests an answer names, each in a line: the rest are counted. */
const MAX_TOLD = 3;

/** The finished requests an action's answer has looked at, by device, of the capture that began at `since`. */
const looked = new Map<string, { since: number; ids: Set<number> }>();

/** A transport's failure that was the network's: one the app gave up, or that ended with the app, is none. */
const broke = (e: NetworkEntry) => !!e.error && e.code !== undefined && e.code !== GIVEN_UP;
/** What an answer names: refused by the server, or failed on its way. */
export const failed = (e: NetworkEntry) => (e.status ?? 0) >= 400 || broke(e);
/** What `strict` fails for: the server's own fault or the network's, which no rule made. */
const unexpected = (e: NetworkEntry) => !MADE.has(e.how) && ((e.status ?? 0) >= 500 || broke(e));

/** Where a request went, with no query: short, and with none of what a query may hold. */
export function placeOf(url = '') {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname}`;
  } catch {
    return url;
  }
}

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

/**
 * The requests that failed since an action began, while the probe's capture runs: a line each for an action's answer,
 * so that a tap that got a 500 says so with no read of the list. Each is told once: one that ended after the answer of
 * the action before is told with the next, and says it came before. Under the capture's `strict`, one that no rule
 * made refuses the action, with what it did.
 */
export async function failedSince(
  s: Session,
  began: number,
  done: string,
  clean: (text: string) => string,
): Promise<string[]> {
  const { serial } = s.device;
  const c = captures.read(serial);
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
  const at = (e: NetworkEntry) => Date.parse(e.at ?? '') - (e.ms ?? 0);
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
  const bad = ended.filter((e) => !ids.has(e.id ?? 0) && failed(e));
  for (const e of ended) ids.add(e.id ?? 0);
  const line = (e: NetworkEntry) =>
    `${shortLine(e, clean)} (id ${e.id ?? 0}${at(e) < began ? ', before this action' : ''})`;
  const breaking = c.strict ? bad.filter(unexpected) : [];
  if (breaking.length > 0)
    throw new ToolError(
      [...(done ? [done] : []), ...breaking.map((e) => `network strict: ${line(e)}`)].join('\n'),
      'CHECK_FAILED',
      'what it did stands, and read_screen shows what that left; capture_network read id gives the request whole; capture_network mock strict: false ends this',
      true,
    );
  return [
    ...bad.slice(0, MAX_TOLD).map((e) => `network: ${line(e)}`),
    ...(bad.length > MAX_TOLD
      ? [`network: ${bad.length - MAX_TOLD} more failed: capture_network read lists them first`]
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
          `network: held by a rule, not waited for: ${named(now)}; capture_network release lets it go`,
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
