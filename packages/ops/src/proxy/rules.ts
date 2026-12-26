import type { NetworkRule } from '@appdyno/core';
import { bodyHas } from '@appdyno/flows';

/** A request as a rule asks of it: its address whole, its method, its headers by name, and its body where it was read. */
export type Asked = {
  method: string;
  url: URL;
  header: (name: string) => string | undefined;
  body?: string | undefined;
};

type Compiled = NetworkRule & { hostRe?: RegExp; pathRe?: RegExp; whenRe: [string, RegExp][] };

const pattern = (source: string | undefined, flags = '') => {
  if (source === undefined) return undefined;
  try {
    return new RegExp(source, flags);
  } catch {
    // one the probe could not read either: it takes nothing by it, as no pattern
    return undefined;
  }
};

/**
 * A rule that judges a request by its host alone, and changes none of it: what a connection whose requests cannot be read
 * is taken by.
 */
const byHost = (r: NetworkRule) =>
  !r.method &&
  !r.path &&
  !r.query?.length &&
  !r.has?.length &&
  !r.when?.length &&
  !r.set &&
  !r.hold;

/** What a rule's uses are counted under: one set anew counts from none. */
const counterOf = (r: NetworkRule) => `${r.id}-${r.since ?? 0}`;

/** A rule on that asks what a request's body holds, or holds a request, whose body a person may change. */
const asksBody = (r: NetworkRule) =>
  !r.off && ((r.has?.length ?? 0) > 0 || r.hold?.at === 'request');

/**
 * The capture's rules as the probe reads them, `NetProbeParts.h`'s `ruleFor` in TypeScript: the first rule on that takes
 * a request wins, by its method in any case, its host in any case with its port where the address names one, its path
 * as it is, each query pair, each header and what its body holds; `times` counts each that one takes, over every list
 * of rules the capture is given, as `uses` is the capture's.
 */
export class RuleBook {
  private readonly rules: Compiled[];
  /** Whether any rule does what `asksBody` says. */
  private readonly readsBody: boolean;

  constructor(
    rules: NetworkRule[],
    private readonly uses: Map<string, number>,
  ) {
    this.rules = rules.map((r) => ({
      ...r,
      hostRe: pattern(r.host, 'i'),
      pathRe: pattern(r.path),
      whenRe: (r.when ?? []).flatMap(({ name, value }) => {
        const re = pattern(value);
        return re ? [[name, re] as [string, RegExp]] : [];
      }),
    }));
    this.readsBody = rules.some(asksBody);
  }

  private hostTakes(r: Compiled, url: URL) {
    const host = url.hostname.toLowerCase().replace(/^\[(.*)\]$/, '$1');
    return !r.hostRe || r.hostRe.test(host) || (!!url.port && r.hostRe.test(`${host}:${url.port}`));
  }

  private counted(r: Compiled) {
    const used = this.uses.get(counterOf(r)) ?? 0;
    if (r.times !== undefined && used >= r.times) return false;
    this.uses.set(counterOf(r), used + 1);
    return true;
  }

  /** Whether a rule takes a request by all it asks but what its body holds. */
  private takesBut(r: Compiled, q: Asked) {
    return (
      !r.off &&
      (!r.method || r.method.toUpperCase() === q.method.toUpperCase()) &&
      this.hostTakes(r, q.url) &&
      (!r.pathRe || r.pathRe.test(q.url.pathname || '/')) &&
      (r.query ?? []).every(([k, v]) => q.url.searchParams.getAll(k).includes(v)) &&
      r.whenRe.every(([name, re]) => {
        const value = q.header(name);
        return value !== undefined && re.test(value);
      })
    );
  }

  /** Whether a rule that may take this request by all else asks what its body holds, or holds it with its body. */
  looksIn(q: Asked) {
    return (
      this.readsBody && this.rules.some((r) => asksBody(r) && this.takesBut(r, q) && !this.spent(r))
    );
  }

  /** The first rule that takes this request, one use of it counted. */
  take(q: Asked): NetworkRule | undefined {
    return this.rules.find(
      (r) =>
        this.takesBut(r, q) &&
        (r.has ?? []).every((m) => bodyHas(q.body || undefined, m)) &&
        this.counted(r),
    );
  }

  /**
   * Of a request whose body could not be read: the rule whose turn it was and that asks what the body holds, by its id.
   * It may have been the one to take it, so its line says that it did not look.
   */
  unasked(q: Asked): string | undefined {
    const first = this.rules.find((r) => this.takesBut(r, q) && !this.spent(r));
    return first?.has?.length ? first.id : undefined;
  }

  /**
   * The first rule that takes a connection to `url`'s host by its host alone, where `when` says it does: one counted
   * only where it is taken. A rule that asks for a path or a body cannot judge a connection whose requests stay unread.
   */
  takeHost(url: URL, when: (r: NetworkRule) => boolean = () => true): NetworkRule | undefined {
    const first = this.rules.find(
      (r) => !r.off && byHost(r) && this.hostTakes(r, url) && !this.spent(r),
    );
    return first && when(first) && this.counted(first) ? first : undefined;
  }

  /** The rules on that name `url`'s host and ask more of a request than it: none takes a connection there read unread. */
  unread(url: URL) {
    return this.rules
      .filter((r) => !r.off && r.hostRe && !byHost(r) && this.hostTakes(r, url))
      .map((r) => r.id);
  }

  private spent(r: Compiled) {
    return r.times !== undefined && (this.uses.get(counterOf(r)) ?? 0) >= r.times;
  }
}
