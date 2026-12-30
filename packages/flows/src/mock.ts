import { createHash } from 'node:crypto';
import { NETWORK_FAILS, type NetworkRule } from '@appdyno/core';
import { bodyMatch } from './body-match.js';
import { changeOf } from './body-set.js';
import type { FlowStep } from './format.js';
import { FlowError } from './tokens.js';

const TO = /^(?:(https?):\/\/)?([\w.-]+)(?::(\d{1,5}))?$/;
const MAX_DELAY_MS = 600_000;
/** How long a hold waits for a person or an agent to let it go, where its rule does not say: then it goes on as it was. */
const HELD_MS = 30_000;
const HOLDS = ['request', 'answer'] as const;
/** A GraphQL operation's name, as the language writes one. */
export const GRAPHQL_NAME = /^[_A-Za-z][_0-9A-Za-z]*$/;

/** A pattern over a whole text for a glob, where `*` is any run of it. */
const globPattern = (glob: string) =>
  `^${glob
    .split('*')
    .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*')}$`;

/**
 * The rule a `mock` step makes, as the probe reads it: the first word is `host[:port][/path]` with `*` for any run, or
 * `*` alone for every request, and `regex` a pattern for the whole path in its place; `has` is what the request's body
 * holds and `when` a header it carries, as `Name: value` with `*` in the value; `op` is the GraphQL operation it
 * asks for, read as `has` of `operationName` in its body, and as that pair of its query where `method` is GET, as a
 * persisted query is sent. It answers by itself with
 * `status`, `type`, `header` and `body` (`@file`: that file's bytes, `bodyFile` here, for the caller to place), fails
 * with `fail`, sends the request elsewhere with `to` (a bare `localhost`: `http://127.0.0.1`), or with `set` lets it go
 * to its server and changes it and the real answer, `status` and `header` beside it the answer's; and waits `delayMs`
 * before any of them or before the real one. `hold` stops the request before it goes, `hold=answer` its answer before the
 * app has it, until it is let go or `holdMs` pass, 30 s where it does not say.
 */
export function mockRule(st: FlowStep, line = st.line): NetworkRule {
  const a = st.args;
  const wrong = (what: string) => new FlowError(`mock: ${what}`, line);
  if (a.request === undefined || a.from !== undefined || a.unmatched !== undefined)
    throw wrong('a rule is a request, host, host/path or *, then what it does');
  const request = String(a.request);
  const slash = request.indexOf('/');
  const host = (slash < 0 ? request : request.slice(0, slash))
    .toLowerCase()
    // an IPv6 host is asked by its address alone, as a request's is told without its brackets
    .replace(/^\[(.*)\]/, '$1');
  const path = slash < 0 ? undefined : request.slice(slash);
  if (!host) throw wrong(`a request is host, host/path or *: ${request}`);
  if (a.regex !== undefined) {
    if (path !== undefined) throw wrong('a path or regex, not both');
    try {
      new RegExp(String(a.regex));
    } catch {
      throw wrong(`regex is not a pattern: ${String(a.regex)}`);
    }
  }
  const fail = NETWORK_FAILS.find((f) => f === a.fail);
  if (a.fail !== undefined && !fail)
    throw wrong(`fail is ${NETWORK_FAILS.join(', ')}: ${String(a.fail)}`);
  const to = a.to === undefined ? undefined : TO.exec(String(a.to));
  if (to === null) throw wrong(`to is a host, host:port or http://host:port: ${String(a.to)}`);
  const body = a.body === undefined ? undefined : String(a.body);
  const change = a.set === undefined ? undefined : changeOf(a.set as string[]);
  if (change && 'wrong' in change)
    throw wrong(`a set is path=value, "Name: value" or "request Name: value": ${change.wrong}`);
  if (change && (body !== undefined || a.type !== undefined))
    throw wrong('set changes the real answer, where body and type make one: one or the other');
  const answers =
    !change &&
    (a.status !== undefined ||
      body !== undefined ||
      a.type !== undefined ||
      a.header !== undefined);
  const hold = a.hold === true ? 'request' : HOLDS.find((h) => h === a.hold);
  if (a.hold !== undefined && !hold) throw wrong(`hold is hold or hold=answer: ${String(a.hold)}`);
  if (a.holdMs !== undefined && !hold) throw wrong('holdMs goes with hold');
  if (Number(!!fail) + Number(!!to) + Number(answers) + Number(!!change) + Number(!!hold) > 1)
    throw wrong('one of an answer (status, type, header, body), a change (set), fail, to or hold');
  if (!fail && !to && !answers && !change && !hold && a.delayMs === undefined)
    throw wrong('say what it does: status, body, set, fail, to, hold or delayMs');
  const whole = (name: string, min: number, max: number) => {
    const n = a[name];
    if (n === undefined) return undefined;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max)
      throw wrong(`${name} is a whole number from ${min} to ${max}`);
    return n;
  };
  const pairs = (name: string) =>
    ((a[name] as string[] | undefined) ?? []).map((h): [string, string] => {
      const colon = h.indexOf(':');
      if (colon < 1) throw wrong(`a ${name} is "Name: value": ${h}`);
      return [h.slice(0, colon).trim(), h.slice(colon + 1).trim()];
    });
  const headers = Object.fromEntries(pairs('header'));
  const when = pairs('when').map(([name, value]) => ({ name, value: globPattern(value) }));
  const op = a.op === undefined ? undefined : String(a.op);
  if (op !== undefined && !GRAPHQL_NAME.test(op))
    throw wrong(`op is a GraphQL operation's name, as GetCart: ${op}`);
  // a persisted query sent by GET names its operation in its query, where any other request does in its body
  const named: [string, string][] = op === undefined ? [] : [['operationName', op]];
  const inQuery = String(a.method ?? '').toUpperCase() === 'GET';
  const has = [
    ...((a.has as string[] | undefined) ?? []),
    ...(inQuery ? [] : named.map((pair) => pair.join('='))),
  ].map(bodyMatch);
  const file = body?.startsWith('@') ? body.slice(1) : undefined;
  const json = file ? /\.json$/i.test(file) : /^\s*[{[]/.test(body ?? '');
  const type =
    a.type ?? (body === undefined ? undefined : json ? 'application/json' : 'text/plain');
  if (type !== undefined && !Object.keys(headers).some((h) => /^content-type$/i.test(h)))
    headers['Content-Type'] = String(type);
  const { off: _, ...on } = a;
  const status = whole('status', 100, 599);
  const delayMs = whole('delayMs', 0, MAX_DELAY_MS);
  const times = whole('times', 1, 1_000_000);
  // the place of an answer among those one request got in turn: it takes nothing, and rules alike but for it count apart
  whole('turn', 1, 1_000_000);
  const holdMs = whole('holdMs', 1_000, MAX_DELAY_MS);
  const port = to?.[3] === undefined ? undefined : Number(to[3]);
  // `localhost` with no scheme is a server on this Mac, which seldom speaks TLS: plain HTTP, by the address, which
  // an app's transport security lets through where a name it does not know is refused
  const local = to && !to[1] && /^localhost$/i.test(String(to[2]));
  const asked = a.query === undefined ? undefined : String(a.query);
  // a key alone reads as that key with no value, which a request that gives it one never has
  const bare = asked?.split('&').find((p) => p && !p.includes('='));
  if (bare !== undefined)
    throw wrong(
      `query is name=value pairs joined by &, each as the request has it: ${bare} has no =`,
    );
  const pairsAsked = [...new URLSearchParams(asked ?? ''), ...(inQuery ? named : [])];
  const query = asked === undefined && pairsAsked.length === 0 ? undefined : pairsAsked;
  return {
    // the same on and off, so that what it took stays counted
    id: createHash('sha1')
      .update(JSON.stringify(Object.entries(on).sort(([x], [y]) => (x < y ? -1 : 1))))
      .digest('hex')
      .slice(0, 6),
    ...(a.off === true && { off: true as const }),
    ...(a.method !== undefined && { method: String(a.method).toUpperCase() }),
    ...(host !== '*' && { host: globPattern(host) }),
    ...(path !== undefined && { path: globPattern(path) }),
    ...(a.regex !== undefined && { path: `^(?:${String(a.regex)})$` }),
    ...(query && { query }),
    ...(has.length > 0 && { has }),
    ...(when.length > 0 && { when }),
    ...(answers && { status: status ?? 200, headers }),
    ...(change && {
      set: {
        ...change,
        ...(status !== undefined && { status }),
        ...(a.header !== undefined && { headers: { ...change.headers, ...headers } }),
      },
    }),
    ...(body !== undefined && (file ? { bodyFile: file } : { body })),
    ...(delayMs !== undefined && { delayMs }),
    ...(fail && { fail }),
    ...(to && {
      to: {
        ...(to[1] && { scheme: to[1] }),
        ...(local && { scheme: 'http' }),
        host: local ? '127.0.0.1' : String(to[2]),
        ...(port !== undefined && { port }),
      },
    }),
    ...(times !== undefined && { times }),
    ...(hold && { hold: { at: hold, ms: holdMs ?? HELD_MS } }),
  };
}
