import {
  callClient,
  doneInTime,
  type NetworkAnswer,
  type NetworkDetail,
  type NetworkEntry,
} from '@appdyno/core';
import type { ServerContext } from './context.js';
import { WINDOW } from './context-options.js';
import { boundLines } from './diagnose.js';
import { readCapture, takesRules, type Capture } from './network-capture.js';
import { captureDetail } from './network-detail.js';
import { cleanHeaders, harOf } from './network-har.js';
import type { HarFile } from './network-har-file.js';
import { hasAddress } from './network-address.js';
import { connects, hostOnly, hostsUnread, unreadLine } from './network-kept.js';
import { bodyLines, timingLine } from './network-whole.js';
import { graphqlParts, heardOperations, operations } from './network-graphql.js';
import { compactList, endpointKey } from './network-list.js';
import { messageLines, streamPart, streams, windowMessages } from './network-messages.js';
import { heldData, heldLines } from './network-hold.js';
import { ruleHits, unreadRules } from './network-rules.js';
import { redact, redactNetwork } from './policy.js';
import type { Session } from './session.js';
import { saveHar, savePath, type Save } from './network-save.js';
import { reply, ToolError } from './tool.js';

/** The requests a list gives where `limit` does not say: with `id`, a socket gives its last 10 messages. */
const DEFAULT_ENTRIES = 50;

/** The most requests an answer's data holds: the latest. */
const MAX_LISTED = 200;

/** What a rule or the throttle did to a request, as its line says it. */
const HOW: Record<string, (e: NetworkEntry) => string> = {
  mocked: () => 'mocked',
  failed: () => 'failed by a rule',
  delayed: () => 'delayed by a rule',
  sent: (e) => `sent to ${e.to ?? 'another host'}`,
  changed: (e) => `changed by a rule${e.unset ? `; not set: ${e.unset}` : ''}`,
  lost: () => 'lost by the throttle',
  unmatched: () => 'failed: no rule took it',
  passed: () => 'host only: the app takes no certificate of the capture',
  resent: (e) =>
    e.again === undefined
      ? 'sent from this Mac'
      : `sent again from this Mac, of request ${e.again}`,
  held: (e) => (e.held?.startsWith('not held') ? e.held : `held, ${e.held ?? 'let go'}`),
};
/** Why a rule that asks what a body holds did not look in it. */
const UNREAD_BODY =
  'a body over 4 MB is not read, nor one compressed or sent in parts that could not be read whole';
export const howOf = (e: NetworkEntry) =>
  `${e.how ? ` [${HOW[e.how]?.(e) ?? e.how}]` : ''}${e.unasked ? ` [rule ${e.unasked} did not look in its body: ${UNREAD_BODY}]` : ''}`;

/** How long a request has been under way, as a person says it. */
export const since = (ms = 0) => (ms < 10_000 ? `${ms} ms` : `${Math.round(ms / 1000)} s`);

/** A request, or a count, as one line; a request whose headers and bodies can be asked for starts with its id. */
export const line = (e: NetworkEntry, ids = false) =>
  e.inFlight
    ? `${ids && e.id !== undefined ? `${e.id} ` : ''}${e.method ?? 'GET'} ${e.url ?? ''} ${e.kind ? 'open' : 'in flight'} ${since(e.ms)}${streamPart(e)}`
    : e.url
      ? `${ids && e.id !== undefined ? `${e.id} ` : ''}${e.method ?? 'GET'} ${e.url}${e.status ? ` ${e.status}` : ''}${e.ms !== undefined ? ` ${e.ms} ms` : ''}${e.bytes !== undefined ? ` ${e.bytes} B` : ''}${streamPart(e)}${e.error ? ` failed: ${e.error}` : ''}${howOf(e)}`
      : `${e.direction ?? ''} ${e.host ?? ''}: ${e.packets !== undefined ? `${e.packets} packets, ` : ''}${e.bytes ?? 0} B`.trim();

/** A request's line as it is shown: its address, its query with it, and why it failed, which may quote it. */
export const shownEntry = (e: NetworkEntry, show: (text: string) => string): NetworkEntry => ({
  ...e,
  ...(e.url && { url: show(e.url) }),
  ...(e.error && { error: show(e.error) }),
});

export type Filter = {
  /** Only what started after the request of this id: what is new since a read that ended with it. */
  after?: number | undefined;
  contains?: string | undefined;
  method?: string | undefined;
  status?: string | undefined;
  /** Only the requests of these ids, as a call names them. */
  ids?: readonly number[] | undefined;
  /** Only those a search found, as what it looks in is in no line of the list: each with the words its line ends in. */
  among?: ReadonlyMap<number, string> | undefined;
};

/** Whether a request is one asked for: by a part of its address, its method, and its status, a class of it or `failed`. */
export function fits(e: NetworkEntry, { after, contains, method, status, ids, among }: Filter) {
  if (after !== undefined && (e.id ?? Infinity) <= after) return false;
  if (ids && (e.id === undefined || !ids.includes(e.id))) return false;
  if (among && (e.id === undefined || !among.has(e.id))) return false;
  if (contains && !e.host?.includes(contains) && !hasAddress(e.url ?? '', contains, connects(e)))
    return false;
  if (method && (e.method ?? 'GET').toUpperCase() !== method.toUpperCase()) return false;
  if (!status) return true;
  if (status === 'failed') return !!e.error;
  const code = String(e.status ?? '');
  return /^\dxx$/i.test(status) ? code.startsWith(status.charAt(0)) : code === status;
}

/** A request that went wrong as a person's list marks it: it failed on its way or the server refused it, and no rule made it. */
export const wentWrong = (e: NetworkEntry) => !e.how && (!!e.error || (e.status ?? 0) >= 400);

/**
 * What a person's window is told of the whole capture beside the latest it lists: how many requests ended, how many
 * went wrong, each host's of both, each endpoint's with how long its calls took on average and at most, and the latest
 * that went wrong, for its list of them. `named` is the GraphQL operation a request is known to ask for.
 */
export function windowCounts(
  ended: NetworkEntry[],
  named: (e: NetworkEntry) => string | undefined = () => undefined,
) {
  const hosts: Record<string, [number, number]> = {};
  const all = new Map<string, { n: number; wrong: number; ms: number[] }>();
  for (const e of ended) {
    const key = endpointKey(e, named(e));
    if (!key) continue;
    const wrong = wentWrong(e) ? 1 : 0;
    const host = key.slice(key.indexOf(' ') + 1, key.indexOf('/'));
    const h = (hosts[host] ??= [0, 0]);
    h[0]++;
    h[1] += wrong;
    const one = all.get(key) ?? { n: 0, wrong: 0, ms: [] };
    all.set(key, one);
    one.n++;
    one.wrong += wrong;
    if (e.ms !== undefined) one.ms.push(e.ms);
  }
  const endpoints: Record<string, [number, number, number, number]> = {};
  for (const [key, { n, wrong, ms }] of all) {
    const mean = ms.reduce((a, b) => a + b, 0) / (ms.length || 1);
    endpoints[key] = [n, wrong, Math.round(mean), ms.reduce((a, b) => Math.max(a, b), 0)];
  }
  const wrong = ended.filter(wentWrong);
  return {
    counts: { total: ended.length, failed: wrong.length, hosts, endpoints },
    failing: wrong.slice(-MAX_LISTED),
  };
}

/** Why a rule on a host the proxy passes unread takes nothing there. */
const UNREAD_HOST =
  'its host is read host only, as the app takes no certificate of the capture: only a rule by the host alone takes it';

/**
 * The capture's rules, each by its id, with what each took, and its throttle, as the last lines of an answer; none
 * where it has neither.
 */
export function controlLines(c: Capture | undefined, entries: NetworkEntry[]) {
  const hits = ruleHits(c?.rules ?? [], entries);
  // a rule that asks more than a host whose connections pass unread can take none of them, as the Network pane greys it
  const unread = unreadRules(c?.rules ?? [], entries);
  return [
    ...hits.map(
      (h) =>
        `rule ${h.id}${h.off ? ' (off)' : ''}: ${h.rule} (${h.hits} taken${h.set === undefined ? '' : `, ${h.set} set`}${h.unset ? `; not set: ${h.unset.join('; ')}` : ''}${h.unasked ? `; ${h.unasked} not looked in: ${UNREAD_BODY}` : ''}${unread.has(h.id) ? `; ${UNREAD_HOST}` : ''})`,
    ),
    ...(c?.throttle ? [`throttle: ${c.throttle}`] : []),
    ...(c?.strict ? ['strict: on'] : []),
    ...(c?.unmatched ? [`unmatched: ${c.unmatched}`] : []),
  ];
}

/** What ended with a capture that held rules or a throttle, as its stop's first line: none where it held neither. */
export function endedLines(c: Capture) {
  const n = c.rules?.length ?? 0;
  const parts = [
    ...(n > 0 ? [`${n} rule${n === 1 ? '' : 's'}`] : []),
    ...(c.throttle ? [`the ${c.throttle} throttle`] : []),
  ];
  return parts.length > 0 ? [`stopped; ${parts.join(' and ')} ended with it`] : [];
}

/** The requests that have started and not ended, as an answer's last line: one that hangs; a socket is listed, open. */
export function flightLine(entries: NetworkEntry[]) {
  const flying = entries.filter((e) => e.inFlight && !streams(e) && !e.holding);
  const shown = flying
    .slice(-5)
    .map((e) => `${e.method ?? 'GET'} ${e.url ?? ''} ${since(e.ms)}`)
    .join(', ');
  return flying.length > 0 ? [`in flight: ${flying.length} (${shown})`] : [];
}

const UNSEEN: Record<string, string> = {
  background: 'background session',
  webview: 'web view',
};

/**
 * What the app made that this capture cannot see, as an answer's line: an empty list beside a web view is no app that
 * asked for nothing.
 */
export const unseenLine = (unseen: Record<string, number> = {}) => {
  const parts = Object.entries(unseen).map(
    ([kind, n]) => `${n} ${UNSEEN[kind] ?? kind}${n === 1 ? '' : 's'}`,
  );
  return parts.length > 0 ? [`not seen here: ${parts.join(', ')}`] : [];
};

/**
 * One request whole: its line, then its headers and bodies as they were kept, cleaned; a socket's or a stream's last
 * messages after them, `asked` narrowing them, which come before it ends, as its headers do not.
 */
export function detailLines(
  e: NetworkEntry,
  d: NetworkDetail | undefined,
  clean: (text: string) => string,
  asked?: { contains?: string | undefined; limit?: number | undefined },
  /** The capture keeps bodies: a request with none kept is not one that `bodies: true` would have kept. */
  keeping = false,
) {
  const said = messageLines(e, d, clean, asked);
  if (!d || e.inFlight)
    return [
      line(e, true),
      ...timingLine(e.timings),
      e.inFlight
        ? 'it has not ended: its headers and bodies are kept when it does'
        : hostOnly(e)
          ? 'it passed unread: its host is all that is known of it'
          : `its headers and bodies were not kept${keeping ? '' : ': start with bodies: true'}`,
      ...said,
    ];
  const headers = (h: Record<string, string>) =>
    cleanHeaders(clean, h).map(({ name, value }) => `  ${name}: ${value}`);
  // a protobuf body is read as rows, the request's sent and the answer's received
  const rows = (dir: string) => !e.kind && !!d.messages?.some((m) => m.dir === dir);
  return [
    line(e, true),
    ...timingLine(e.timings),
    'request headers:',
    ...headers(d.requestHeaders),
    ...bodyLines('request', d.requestBody && clean(d.requestBody), d.requestBodySize, rows('out')),
    'response headers:',
    ...headers(d.responseHeaders),
    ...bodyLines(
      'response',
      d.responseBody && clean(d.responseBody),
      d.responseBodySize,
      rows('in'),
    ),
    ...(d.note ? [d.note] : []),
    ...said,
  ];
}

/** What an answer shows of a capture: the requests asked for, to a limit, and a file to write them to. */
export type Asked = Filter &
  Save & {
    /** The most requests listed: 50 where it is not said. */
    limit?: number | undefined;
  };

/** A save's requests still being read, by device, with the start of the capture they are of. */
const saving = new Map<string, { since: number; work: Promise<Map<number, NetworkDetail>> }>();

/** What `capture_network` answers with, cleaned as this server's policy has it. */
export function networkAnswers(ctx: ServerContext) {
  const clean = (t: string) => redactNetwork(ctx.policy, t);

  /**
   * The requests' headers and bodies for a save: read at once where the way reads many so, within the call's time. One
   * still being read then is refused as such and kept, and the same call made again takes it, with the requests it lacks.
   */
  const detailsFor = async (s: Session, c: Capture | undefined, ids: number[]) => {
    const detail = captureDetail(s, c);
    const serial = s.device.serial;
    const kept = saving.get(serial);
    const work = kept?.since === c?.since ? kept?.work : detail.many(ids);
    if (!c || !work) return detail;
    saving.set(serial, { since: c.since, work });
    if (!(await doneInTime(work)))
      throw new ToolError(
        `the ${String(ids.length)} requests of the ${c.via} capture on ${serial} are still being read for the HAR`,
        'TIMEOUT',
        'the same call made again saves them once read, and nothing of the capture is lost meanwhile',
      );
    saving.delete(serial);
    const got = await work;
    const lacked = ids.filter((id) => !got.has(id));
    const more = lacked.length > 0 ? await detail.many(lacked) : undefined;
    return (id: number) => Promise.resolve(got.get(id) ?? more?.get(id));
  };

  const shownOf = (e: NetworkEntry) => shownEntry(e, clean);

  /** Every request asked for, past what an answer shows, as a HAR file: where it was written. */
  const exportHar = async (
    s: Session,
    c: Capture | undefined,
    entries: NetworkEntry[],
    asked: Asked,
  ) => {
    if (!asked.save) return undefined;
    const hits = entries.map(shownOf).filter((e) => e.url && !e.inFlight && fits(e, asked));
    const to = savePath(ctx.policy, asked.save);
    const ids = hits.flatMap((e) => (e.id === undefined ? [] : [e.id]));
    const har = await harOf(hits, await detailsFor(s, c, ids), clean);
    return saveHar(to, har.log.entries, asked.overwrite);
  };

  const answer = async (
    /** None for a file, which names its own and is saved by its reader. */
    s: Session | undefined,
    c: Capture | undefined,
    { entries, note, unseen, unread, ...file }: NetworkAnswer & Pick<Partial<HarFile>, 'named'>,
    asked: Asked,
    source: string,
    saved?: string,
    /** The capture ended with this answer: what ended with it comes first. */
    stopped = false,
  ) => {
    saved ??= s && (await exportHar(s, c, entries, asked));
    const limit = asked.limit ?? DEFAULT_ENTRIES;
    // a socket or a stream is listed open, as its messages come while it is; what a filter leaves of them, `hits`
    const held = entries
      .filter((e) => (!e.inFlight || streams(e)) && fits(e, { after: asked.after }))
      .map(shownOf);
    const hits = held.filter((e) => fits(e, asked));
    const under = entries.filter((e) => e.inFlight && !streams(e)).map(shownOf);
    const flying = flightLine(under);
    // a Flutter app's list holds each request's headers, its bodies kept or not: read with id gives them, as a file's
    const ids = !c || c.bodies === true || c.via === 'dart';
    // asked for by a part of an address, a method, a status or what a body holds, each request has its own line,
    // whole; a read of all of them is as few lines as tell them apart, and counts what the lines it has room for stand for
    const sifted = asked.contains ?? asked.method ?? asked.status ?? asked.ids ?? asked.among;
    const folded = sifted === undefined && hits.some((e) => e.url);
    const named = folded
      ? (file.named ?? (s && (await operations(s.device.serial, c, hits, captureDetail(s, c)))))
      : undefined;
    // a person's window has the requests themselves, read again as each comes: no list is written out for it
    const window = callClient() === WINDOW;
    const all = folded && !window ? compactList(hits, (e) => line(e, true), howOf, named) : [];
    const { kept, dropped } = folded
      ? { kept: all.slice(0, limit).map((l) => l.text), dropped: 0 }
      : boundLines(
          hits.map((e) => `${line(e, ids)}${asked.among?.get(e.id ?? -1) ?? ''}`),
          limit,
        );
    // a client may hand its model the data in place of the text, which tells of every request in a few lines: it has as
    // many whole as were asked for, where a program or the Mac app has the latest of a long list
    const most = window || callClient() === undefined ? MAX_LISTED : limit;
    const list = folded ? hits.slice(-most) : hits.slice(hits.length - kept.length);
    const told = window ? list.length : all.slice(0, limit).reduce((n, l) => n + l.requests, 0);
    const last = hits.at(-1)?.id;
    const counted = folded ? hits : list;
    const withBody = counted.filter((e) => e.body).length;
    // a stop's answer is the last: bodies go with the capture, but for the HAR its save writes
    const bodies = !c
      ? `bodies: ${withBody} of ${counted.length} in the file; read with har and id gives one request whole`
      : ids
        ? c.bodies !== true
          ? "bodies: not kept: start with bodies keeps them; read with id gives one request's headers"
          : stopped
            ? saved
              ? 'bodies: in the HAR'
              : 'bodies: gone with the capture: stop with save keeps them in a HAR'
            : 'bodies: read with id gives one request whole'
        : takesRules(c) || c.via === 'trace'
          ? 'bodies: not kept: start with bodies keeps them'
          : 'bodies: not by this way';
    const head = [
      ...(stopped && c ? endedLines(c) : []),
      `${folded ? told : list.length} of ${hits.length}${hits.length < held.length ? ` that match, of ${held.length}` : ''} from ${source}${c ? ` since ${new Date(c.since).toISOString()}` : ''}${last === undefined ? '' : `; last id ${last}`}${folded && told < hits.length ? ': contains, method, status or after narrows it' : ''}`,
      ...(note ? [note] : []),
      bodies,
      ...(saved ? [saved] : []),
    ];
    // what ended with the capture is said by its first line, and listed no more
    const rules = stopped ? [] : controlLines(c, entries).map((l) => redact(ctx.policy, l));
    const heard = s && c ? heardOperations(s.device.serial, c.since) : undefined;
    // a person's window counts the whole of what it lists the latest of, and is told a log not read apart from a list
    // of none: no agent's answer grows by either
    const whole = window
      ? windowCounts(
          held.filter((e) => !e.inFlight),
          (e) => graphqlParts(heard?.(e)).operation,
        )
      : undefined;
    const holds = heldLines(under);
    // none found is no proof of none: where it looked, and the hosts whose requests no list has
    const { contains, after } = asked;
    const looked =
      contains !== undefined && !held.some((e) => fits(e, { contains }))
        ? ['contains looked in the addresses alone: has looks in headers and bodies']
        : [];
    const unlisted =
      sifted === undefined || hits.length > 0 ? [] : unreadLine(hostsUnread(entries, after), !c);
    const beside = [...unseenLine(unseen), ...looked, ...unlisted];
    return reply([...head, ...holds, ...kept, ...flying, ...beside, ...rules].join('\n'), {
      entries: list,
      dropped: folded ? hits.length - list.length : dropped,
      source,
      bodies,
      ...(saved && { saved }),
      ...(note && { note }),
      ...(unseen && { unseen }),
      ...(under.length > 0 && { inFlight: under.slice(-MAX_LISTED) }),
      ...(holds.length > 0 && { held: heldData(under) }),
      ...whole,
      ...(window && unread && { unread }),
    });
  };

  /** What the capture's rules are and what each took, and its throttle: what `mock` and `throttle` answer with. */
  const controlAnswer = async (
    s: Session,
    c: Capture | undefined,
    did: string[],
    added?: string[],
  ) => {
    const { entries } = (c && (await readCapture(s, c))) ?? { entries: [] };
    const rules = ruleHits(c?.rules ?? [], entries);
    const lines = controlLines(c, entries).map((l) => redact(ctx.policy, l));
    const t = [...did, ...(lines.length > 0 ? lines : ['no rule is set'])].join('\n');
    return reply(t, {
      done: t,
      rules: rules.map((r) => ({ ...r, rule: redact(ctx.policy, r.rule) })),
      throttle: c?.throttle ?? 'full',
      ...(added && { added: added.map((l) => redact(ctx.policy, l)) }),
    });
  };

  /**
   * One request whole, as its lines, with what it came `after`; a socket's or a stream's messages in their parts too, to
   * a person's window.
   */
  const whole = (
    e: NetworkEntry,
    d: NetworkDetail | undefined,
    asked: Asked,
    { via, bodies, after = [] }: Pick<Capture, 'via' | 'bodies'> & { after?: string[] },
    saved?: string,
  ) => {
    const [first = '', ...rest] = detailLines(e, d, clean, asked, bodies);
    const lines = [first, ...after.map(clean), ...rest];
    const data = { entries: [e], source: via, detail: lines, ...(saved && { saved }) };
    return reply([...lines, ...(saved ? [saved] : [])].join('\n'), {
      ...data,
      ...windowMessages(e, d, clean, asked),
    });
  };

  return { clean, shownOf, exportHar, answer, controlAnswer, whole };
}
