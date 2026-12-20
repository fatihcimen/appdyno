import {
  callClient,
  doneInTime,
  type NetworkAnswer,
  type NetworkDetail,
  type NetworkEntry,
  type NetworkTimings,
} from '@appdyno/core';
import { isAbsolute, join } from 'node:path';
import type { ServerContext } from './context.js';
import { WINDOW } from './context-options.js';
import { boundLines } from './diagnose.js';
import { readCapture, takesRules, wayOf, type Capture } from './network-capture.js';
import { cleanHeaders, harOf } from './network-har.js';
import type { HarFile } from './network-har-file.js';
import { operations } from './network-graphql.js';
import { compactList } from './network-list.js';
import { messageLines, streamPart, streams, windowMessages } from './network-messages.js';
import { heldData, heldLines } from './network-hold.js';
import { ruleHits, unreadRules } from './network-rules.js';
import { redact, redactNetwork } from './policy.js';
import type { Session } from './session.js';
import { writeInside } from './writes.js';
import { reply, ToolError } from './tool.js';

/** Where a HAR named with no folder is written, under the folder this server runs in: one line keeps it out of git. */
export const HAR_DIR = 'appdyno-network';

/** The requests a list gives where `limit` does not say: with `id`, a socket gives its last 10 messages. */
const DEFAULT_ENTRIES = 50;

/** The most requests an answer's data holds: the latest. */
const MAX_LISTED = 200;

/** A body in an answer to here: the rest is in the export. */
const BODY_CHARS = 4_000;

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
export const howOf = (e: NetworkEntry) => (e.how ? ` [${HOW[e.how]?.(e) ?? e.how}]` : '');

/** How long a request has been under way, as a person says it. */
const since = (ms = 0) => (ms < 10_000 ? `${ms} ms` : `${Math.round(ms / 1000)} s`);

/** A request, or a count, as one line; a request whose headers and bodies can be asked for starts with its id. */
export const line = (e: NetworkEntry, ids = false) =>
  e.inFlight
    ? `${ids && e.id !== undefined ? `${e.id} ` : ''}${e.method ?? 'GET'} ${e.url ?? ''} ${e.kind ? 'open' : 'in flight'} ${since(e.ms)}${streamPart(e)}`
    : e.url
      ? `${ids && e.id !== undefined ? `${e.id} ` : ''}${e.method ?? 'GET'} ${e.url}${e.status ? ` ${e.status}` : ''}${e.ms !== undefined ? ` ${e.ms} ms` : ''}${e.bytes !== undefined ? ` ${e.bytes} B` : ''}${streamPart(e)}${e.body ? ' (body in the export)' : ''}${e.error ? ` failed: ${e.error}` : ''}${howOf(e)}`
      : `${e.direction ?? ''} ${e.host ?? ''}: ${e.packets !== undefined ? `${e.packets} packets, ` : ''}${e.bytes ?? 0} B`.trim();

export type Filter = {
  /** Only what started after the request of this id: what is new since a read that ended with it. */
  after?: number | undefined;
  contains?: string | undefined;
  method?: string | undefined;
  status?: string | undefined;
  /** Only the requests of these ids: those a search of the bodies found, as a body is in no line of the list. */
  among?: ReadonlySet<number> | undefined;
};

/** Whether a request is one asked for: by a part of its address, its method, and its status, a class of it or `failed`. */
export function fits(e: NetworkEntry, { after, contains, method, status, among }: Filter) {
  if (after !== undefined && (e.id ?? Infinity) <= after) return false;
  if (among && (e.id === undefined || !among.has(e.id))) return false;
  if (contains && !`${e.url ?? ''} ${e.host ?? ''}`.includes(contains)) return false;
  if (method && (e.method ?? 'GET').toUpperCase() !== method.toUpperCase()) return false;
  if (!status) return true;
  if (status === 'failed') return !!e.error;
  const code = String(e.status ?? '');
  return /^\dxx$/i.test(status) ? code.startsWith(status.charAt(0)) : code === status;
}

/** A request that went wrong as a person's list marks it: it failed on its way or the server refused it, and no rule made it. */
export const wentWrong = (e: NetworkEntry) => !e.how && (!!e.error || (e.status ?? 0) >= 400);

/** A request's host as a window heads it, with a port its address names. */
const hostOf = (e: NetworkEntry) =>
  e.url && URL.canParse(e.url) ? new URL(e.url).host : undefined;

/**
 * What a person's window is told of the whole capture beside the latest it lists: how many requests ended, how many
 * went wrong, each host's of both, and the latest that went wrong, for its list of them.
 */
export function windowCounts(ended: NetworkEntry[]) {
  const hosts: Record<string, [number, number]> = {};
  for (const e of ended) {
    const host = hostOf(e);
    if (!host) continue;
    const n = (hosts[host] ??= [0, 0]);
    n[0]++;
    if (wentWrong(e)) n[1]++;
  }
  const wrong = ended.filter(wentWrong);
  return {
    counts: { total: ended.length, failed: wrong.length, hosts },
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
        `rule ${h.id}${h.off ? ' (off)' : ''}: ${h.rule} (${h.hits} taken${h.set === undefined ? '' : `, ${h.set} set`}${h.unset ? `; not set: ${h.unset.join('; ')}` : ''}${unread.has(h.id) ? `; ${UNREAD_HOST}` : ''})`,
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

const body = (what: string, text: string | undefined, size: number | undefined, rows = false) =>
  text === undefined
    ? size
      ? [
          `${what} body: ${size} B, ${rows ? 'protobuf, read as the messages below' : 'not text or not kept'}`,
        ]
      : []
    : [
        `${what} body (${size ?? text.length} B${text.length > BODY_CHARS ? `, its first ${BODY_CHARS} characters` : ''}):`,
        text.slice(0, BODY_CHARS),
      ];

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

const phase = (name: string, ms: number) => (ms >= 0 ? [`${name} ${Math.round(ms)} ms`] : []);

/**
 * What the session measured of a request, in a line. Its connection and protocol are the probe's session's, and say
 * nothing of how the app keeps its own connections: the line says so.
 */
export function timingLine(t: NetworkTimings | undefined) {
  if (!t) return [];
  if (t.cache) return ['from the cache'];
  const parts = [
    ...(t.proto ? [t.proto] : []),
    `connection ${t.reused ? 'reused' : 'new'}`,
    ...phase('dns', t.dns),
    ...phase('connect', t.connect),
    ...phase('tls', t.tls),
    ...phase('wait', t.wait),
    ...phase('receive', t.receive),
    ...(t.wire > 0 ? [`${t.wire} B on the wire`] : []),
    ...(t.ip ? [t.ip] : []),
  ];
  return [`${parts.join(', ')} (the probe's own connection, not the app's)`];
}

/**
 * One request whole: its line, then its headers and bodies as they were kept, cleaned; a socket's or a stream's last
 * messages after them, `asked` narrowing them, which come before it ends, as its headers do not.
 */
export function detailLines(
  e: NetworkEntry,
  d: NetworkDetail | undefined,
  clean: (text: string) => string,
  asked?: { contains?: string | undefined; limit?: number | undefined },
) {
  const said = messageLines(e, d, clean, asked);
  if (!d || e.inFlight)
    return [
      line(e, true),
      ...timingLine(e.timings),
      e.inFlight
        ? 'it has not ended: its headers and bodies are kept when it does'
        : 'its headers and bodies were not kept: start with bodies: true',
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
    ...body('request', d.requestBody && clean(d.requestBody), d.requestBodySize, rows('out')),
    'response headers:',
    ...headers(d.responseHeaders),
    ...body('response', d.responseBody && clean(d.responseBody), d.responseBodySize, rows('in')),
    ...(d.note ? [d.note] : []),
    ...said,
  ];
}

/** What an answer shows of a capture: the requests asked for, to a limit, and a file to write them to. */
export type Asked = Filter & {
  /** The most requests listed: 50 where it is not said. */
  limit?: number | undefined;
  save?: string | undefined;
  overwrite?: boolean | undefined;
};

/** A save's requests still being read, by device, with the start of the capture they are of. */
const saving = new Map<string, { since: number; work: Promise<Map<number, NetworkDetail>> }>();

/** What `capture_network` answers with, cleaned as this server's policy has it. */
export function networkAnswers(ctx: ServerContext) {
  const clean = (t: string) => redactNetwork(ctx.policy, t);

  /** Many requests' headers and bodies at once, where the capture's way reads many so: none where it reads each. */
  const manyOf = (s: Session, c: Capture | undefined) => (ids: number[]) => {
    const way = c?.handle ? wayOf(s, c) : undefined;
    return c?.handle && way && 'detailMany' in way ? way.detailMany?.(c.handle, ids) : undefined;
  };

  /** A request's headers and bodies, where the capture's way keeps them; `many`, as `manyOf`. */
  const detailOf = (s: Session, c: Capture | undefined) =>
    Object.assign(
      async (id: number) => (c?.handle ? await wayOf(s, c)?.detail?.(c.handle, id) : undefined),
      { many: manyOf(s, c) },
    );

  /**
   * The requests' headers and bodies for a save: read at once where the way reads many so, within the call's time. One
   * still being read then is refused as such and kept, and the same call made again takes it, with the requests it lacks.
   */
  const detailsFor = async (s: Session, c: Capture | undefined, ids: number[]) => {
    const many = manyOf(s, c);
    const serial = s.device.serial;
    const kept = saving.get(serial);
    const work = kept?.since === c?.since ? kept?.work : many(ids);
    if (!c || !work) return detailOf(s, c);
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
    const more = lacked.length > 0 ? await many(lacked) : undefined;
    return (id: number) => Promise.resolve(got.get(id) ?? more?.get(id));
  };

  const shownOf = (e: NetworkEntry) => ({
    ...e,
    ...(e.url && { url: clean(e.url) }),
    ...(e.error && { error: clean(e.error) }),
  });

  /** Every request asked for, past what an answer shows, as a HAR file: where it was written. */
  const exportHar = async (
    s: Session,
    c: Capture | undefined,
    entries: NetworkEntry[],
    asked: Asked,
  ) => {
    if (!asked.save) return undefined;
    const hits = entries.map(shownOf).filter((e) => e.url && !e.inFlight && fits(e, asked));
    const name = /\.har$/i.test(asked.save) ? asked.save : `${asked.save}.har`;
    const ids = hits.flatMap((e) => (e.id === undefined ? [] : [e.id]));
    const har = await harOf(hits, await detailsFor(s, c, ids), clean);
    const bodies = har.log.entries.filter((e) => e.response.content.text !== undefined).length;
    const file = writeInside(
      ctx.policy,
      isAbsolute(name) ? name : join(HAR_DIR, name),
      JSON.stringify(har),
      asked.overwrite,
    );
    // cleaned of what names a credential, and still what a server said of a person
    return `saved ${hits.length} requests as HAR 1.2 in ${file}${bodies > 0 ? `; it holds ${bodies} response ${bodies === 1 ? 'body' : 'bodies'}: keep it out of git` : ''}`;
  };

  const answer = async (
    s: Session,
    c: Capture | undefined,
    { entries, note, unseen, unread, ...file }: NetworkAnswer & Pick<Partial<HarFile>, 'named'>,
    asked: Asked,
    source: string,
    saved?: string,
    /** The capture ended with this answer: what ended with it comes first. */
    stopped = false,
  ) => {
    saved ??= await exportHar(s, c, entries, asked);
    const limit = asked.limit ?? DEFAULT_ENTRIES;
    // a socket or a stream is listed open, as its messages come while it is; what a filter leaves of them, `hits`
    const held = entries
      .map(shownOf)
      .filter((e) => (!e.inFlight || streams(e)) && fits(e, { after: asked.after }));
    const hits = held.filter((e) => fits(e, asked));
    const under = entries.map(shownOf).filter((e) => e.inFlight && !streams(e));
    const flying = flightLine(under);
    // a Flutter app's list holds each request's headers, its bodies kept or not: read with id gives them, as a file's
    const ids = !c || c.bodies === true || c.via === 'dart';
    // asked for by a part of an address, a method, a status or what a body holds, each request has its own line,
    // whole; a read of all of them is as few lines as tell them apart, and counts what the lines it has room for stand for
    const sifted = asked.contains ?? asked.method ?? asked.status ?? asked.among;
    const folded = sifted === undefined && hits.some((e) => e.url);
    const named = folded
      ? (file.named ?? (await operations(s.device.serial, c, hits, detailOf(s, c))))
      : undefined;
    const all = folded ? compactList(hits, (e) => line(e, true), howOf, named) : [];
    const { kept, dropped } = folded
      ? { kept: all.slice(0, limit).map((l) => l.text), dropped: 0 }
      : boundLines(
          hits.map((e) => line(e, ids)),
          limit,
        );
    const told = all.slice(0, limit).reduce((n, l) => n + l.requests, 0);
    const list = folded ? hits.slice(-MAX_LISTED) : hits.slice(hits.length - kept.length);
    const last = hits.at(-1)?.id;
    const withBody = list.filter((e) => e.body).length;
    // a stop's answer is the last: bodies go with the capture, but for the HAR its save writes
    const bodies = !c
      ? `bodies: ${withBody} of ${list.length} in the export`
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
    // a person's window counts the whole of what it lists the latest of, and is told a log not read apart from a list
    // of none: no agent's answer grows by either
    const window = callClient() === WINDOW;
    const whole = window ? windowCounts(held) : undefined;
    const holds = heldLines(under);
    return reply(
      [...head, ...holds, ...kept, ...flying, ...unseenLine(unseen), ...rules].join('\n'),
      {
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
      },
    );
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

  /** One request whole, as its lines; a socket's or a stream's messages in their parts too, to a person's window. */
  const whole = (e: NetworkEntry, d: NetworkDetail | undefined, asked: Asked, source: string) => {
    const lines = detailLines(e, d, clean, asked);
    const data = { entries: [e], source, detail: lines };
    return reply(lines.join('\n'), { ...data, ...windowMessages(e, d, clean, asked) });
  };

  return { clean, shownOf, detailOf, exportHar, answer, controlAnswer, whole };
}
