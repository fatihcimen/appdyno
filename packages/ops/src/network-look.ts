import type { NetworkDetail, NetworkEntry, NetworkRule } from '@appdyno/core';
import { mockRule } from '@appdyno/flows';
import type { Detail } from './network-detail.js';
import { hostOnly, lacking } from './network-kept.js';
import { ruleStep } from './network-rules.js';
import { RuleBook, type Asked } from './proxy/rules.js';

/** What a person is shown of rules before they are set, or beside them: nothing here sets or counts one. */

const headerIn = (headers: Record<string, string>) => (name: string) =>
  Object.entries(headers).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];

/** A book of one rule that takes every request it fits: on, and never done. */
const bookOf = ({ off: _, times: __, ...rule }: NetworkRule) => new RuleBook([rule], new Map());

/** How many requests' headers and bodies are read at once. */
const AT_ONCE = 1_000;

/**
 * The requests seen that a rule would take, by the code that takes them, whether it is on and however many it is set to
 * take: what a person is shown before they save it. Headers and bodies are asked for only of a request whose address
 * fits, and only where the rule asks for one; one that kept none, or a body in part, may fit or not, and is counted
 * `unsure`. A connection that passed unread is judged by its host, and a request sent again from this Mac meets no rule.
 * None once `going` says that nobody waits for them.
 */
export async function takenBy(
  line: string,
  entries: NetworkEntry[],
  detail: Detail,
  going: () => boolean = () => true,
): Promise<{ ids: number[]; unsure: number } | undefined> {
  const { has, when, ...broad } = mockRule(ruleStep(line));
  const wide = bookOf(broad);
  const asksMore = (has?.length ?? 0) + (when?.length ?? 0) > 0;
  const whole = bookOf({ ...broad, ...(has && { has }), ...(when && { when }) });
  const taken = new Set<number>();
  const left: { id: number; e: NetworkEntry; asked: Asked }[] = [];
  for (const e of entries) {
    if (e.id === undefined || !e.url || !URL.canParse(e.url) || e.how === 'resent') continue;
    const asked = { method: e.method ?? 'GET', url: new URL(e.url), header: () => undefined };
    const byHost = hostOnly(e);
    if (byHost ? whole.takeHost(asked.url) : !asksMore && wide.take(asked)) taken.add(e.id);
    else if (!byHost && asksMore && wide.take(asked)) left.push({ id: e.id, e, asked });
  }
  let unsure = 0;
  while (left.length > 0) {
    const some = left.splice(0, AT_ONCE);
    const many = await detail.many?.(some.map(({ id }) => id));
    for (const { id, e, asked } of some) {
      const kept: NetworkDetail | undefined = many ? many.get(id) : await detail(id);
      if (!going()) return undefined;
      const read = kept && {
        ...asked,
        header: headerIn(kept.requestHeaders),
        body: kept.requestBody,
      };
      if (read && whole.take(read)) taken.add(id);
      else if (!read || (has && lacking(e, kept, 'request'))) unsure += 1;
    }
  }
  return { ids: entries.flatMap((e) => (taken.has(e.id ?? -1) ? [e.id ?? -1] : [])), unsure };
}

type Seen = { rule: NetworkRule; host: string; path: string; literal: boolean };

/** A rule with its host and path as they are written: each `*` there is a letter only another `*` takes. */
const seen = (line: string): Seen => {
  const st = ruleStep(line);
  const request = String(st.args.request).toLowerCase();
  const slash = String(st.args.request).indexOf('/');
  const path = slash < 0 ? undefined : String(st.args.request).slice(slash);
  return {
    rule: mockRule(st),
    host: slash < 0 ? request : request.slice(0, slash),
    // every path starts with one, which `regex` narrows by what is not looked into here
    path: path ?? '/*',
    literal: path !== undefined && !path.includes('*'),
  };
};

const fits = (pattern: string | undefined, texts: string[], flags = '') =>
  pattern === undefined || texts.some((text) => new RegExp(pattern, flags).test(text));
const every = <T>(asked: T[] | undefined, there: T[] | undefined, same: (a: T, b: T) => boolean) =>
  (asked ?? []).every((a) => (there ?? []).some((b) => same(a, b)));

/** Whether every request `below` fits, `above` takes first. Where that cannot be told from their words, it is not said. */
function hides(above: Seen, below: Seen) {
  const [a, b] = [above.rule, below.rule];
  if (a.off || a.times !== undefined) return false;
  // a pattern of `regex` is asked only of a path with no `*`; a glob takes a glob where it takes its letters
  const byRegex = a.path?.startsWith('^(?:') === true;
  const path =
    a.path === undefined ||
    a.path === b.path ||
    ((!byRegex || below.literal) && fits(a.path, [below.path]));
  return (
    path &&
    (!a.method || a.method === b.method) &&
    // one that names no port takes its host by any
    fits(a.host, [below.host, below.host.replace(/:[\d*]+$/, '')], 'i') &&
    every(a.query, b.query, ([k, v], [k2, v2]) => k === k2 && v === v2) &&
    every(a.has, b.has, (x, y) => x.text === y.text) &&
    every(
      a.when,
      b.when,
      (x, y) => x.name.toLowerCase() === y.name.toLowerCase() && x.value === y.value,
    )
  );
}

/**
 * The rules that never take a request, as one above them, on and never done, takes each they would: by their ids, each
 * with the id of that rule. A rule that is off is not said to be hidden.
 */
export function hiddenRules(lines: string[]): Map<string, string> {
  const all = lines.map(seen);
  return new Map(
    all.flatMap((below, at) => {
      const by = below.rule.off ? undefined : all.slice(0, at).find((above) => hides(above, below));
      return by ? [[below.rule.id, by.rule.id] as const] : [];
    }),
  );
}
