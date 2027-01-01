import type { NetworkEntry } from '@appdyno/core';
import { captures, windowCounts } from '@appdyno/ops';
import type { Apart } from './window-network-apart.js';

/** A request as the list has it: cleaned, with what tells it from others. */
export type Listed = NetworkEntry & Apart;
type Counts = ReturnType<typeof windowCounts>['counts'];
/** What a list is told with: its requests, how many ended of all it is the latest of, and those counted. */
type List = { entries?: unknown[]; total?: number | undefined; counts?: unknown };

/** What a person keeps of each device's capture, by its serial: here past a window's close, as the capture is. */
const all = new Map<string, { since: number | undefined; kept: Map<number, Listed> }>();

/** A list of none, which what is kept is counted into. */
const NONE = { entries: [], total: 0, counts: windowCounts([]).counts };

/** Counts with those of `more` in them. */
function counted(counts: Counts, more: Listed[]): Counts {
  const said = (e: Listed) => ({ operation: e.operation, errors: e.graphqlErrors === true });
  const { total, failed, graphql, hosts, endpoints } = windowCounts(more, said).counts;
  const out = {
    total: counts.total + total,
    failed: counts.failed + failed,
    graphql: counts.graphql + graphql,
    hosts: { ...counts.hosts },
    endpoints: { ...counts.endpoints },
    // one from before the list was cleared is in it, and in no stretch of what came since
    ...(counts.spread && { spread: counts.spread }),
  };
  for (const [name, [n, wrong]] of Object.entries(hosts)) {
    const [had, bad] = out.hosts[name] ?? [0, 0];
    out.hosts[name] = [had + n, bad + wrong];
  }
  for (const [key, [n, wrong, mean, most]] of Object.entries(endpoints)) {
    const [had, bad, was, top] = out.endpoints[key] ?? [0, 0, 0, 0];
    const both = Math.round((was * had + mean * n) / (had + n));
    out.endpoints[key] = [had + n, bad + wrong, both, Math.max(top, most)];
  }
  return out;
}

/** A list with more requests in it, each once, counted as the rest are. */
export function withMore<L extends List>(list: L, more: Listed[], first = false): L {
  const entries = (list.entries ?? []) as Listed[];
  const had = new Set(entries.map((e) => e.id));
  const added = more.filter((e) => !had.has(e.id));
  if (added.length === 0) return list;
  const ended = added.filter((e) => !e.inFlight);
  return {
    ...list,
    entries: first ? [...added, ...entries] : [...entries, ...added],
    total: (list.total ?? 0) + ended.length,
    ...(list.counts !== undefined && { counts: counted(list.counts as Counts, ended) }),
  };
}

/**
 * The requests a person keeps of a device's capture. Each stays in its list past the latest that holds and past Clear
 * List, and is told as the capture has it now; what was kept of one capture is no request of the next, which numbers
 * its own from the start. `read` gives those of some ids, as a list has them.
 */
export function keptRequests(serial: string, read: (ids: number[]) => Promise<Listed[]>) {
  const mine = () => {
    const had = all.get(serial) ?? { since: undefined, kept: new Map<number, Listed>() };
    all.set(serial, had);
    return had;
  };
  /** What a clear left in the list, let go since or not: the next clear takes what is not kept. */
  let stays = new Map<number, Listed>();
  /** The requests the list was last told with. */
  let listed = new Set<unknown>();

  /** Another capture's requests begin: what was kept of the one before goes. */
  const begin = (since: number | undefined) => {
    if (since === undefined || mine().since === since) return;
    all.set(serial, { since, kept: new Map() });
    stays = new Map();
  };
  /** The requests kept, and those a clear left, as `entries` has them now. */
  const take = (entries: Listed[]) => {
    for (const e of entries)
      for (const of of [mine().kept, stays])
        if (e.id !== undefined && of.has(e.id)) of.set(e.id, e);
  };
  const inOrder = (of: Map<number, Listed>) =>
    [...of].sort(([a], [b]) => a - b).map(([id, e]) => ({ ...e, id }));

  /** What the pane is told of those kept: each by its id, and those the list has not whole. */
  const said = () => {
    const kept = inOrder(mine().kept);
    return { pins: kept.map((e) => e.id), past: kept.filter((e) => !listed.has(e.id)) };
  };

  return {
    begin,
    said,
    /** Whether the list has a request though it was cleared since. */
    stays: (id: number) => stays.has(id),
    /** Whether a list told stands past a clear by what is kept. */
    any: () => mine().kept.size > 0,

    /** Requests kept, or let go. */
    async set(ids: readonly number[], on: boolean) {
      begin(captures.read(serial)?.since);
      const { kept } = mine();
      if (!on) for (const id of ids) kept.delete(id);
      const more = ids.filter((id) => !kept.has(id));
      if (on && more.length > 0)
        for (const e of await read(more)) if (e.id !== undefined) kept.set(e.id, e);
    },

    /** Those under way when they were last told and in no list since are read again: gone, or ended past the latest. */
    async refresh(entries: Listed[]) {
      const told = new Set(entries.map((e) => e.id));
      const { kept } = mine();
      const under = [...new Map([...kept, ...stays])].flatMap(([id, e]) =>
        e.inFlight && !told.has(id) ? [id] : [],
      );
      if (under.length === 0) return;
      const now = await read(under);
      take(now);
      for (const id of under)
        if (!now.some((e) => e.id === id)) for (const of of [kept, stays]) of.delete(id);
    },

    /** A list with what the last clear left of the one before it. */
    joined: <L extends List>(list: L) => withMore(list, inOrder(stays), true),

    /** What is told beside a list: those kept, and where any is, what the list has not of them. */
    beside(entries: Listed[]) {
      listed = new Set(entries.map((e) => e.id));
      take(entries);
      return mine().kept.size > 0 ? said() : {};
    },

    /** The list is cleared of all that is not kept; what is left of it, where nothing comes after. */
    clear() {
      stays = new Map(mine().kept);
      return withMore(NONE, inOrder(stays));
    },
  };
}
