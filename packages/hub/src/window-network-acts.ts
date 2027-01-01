import type { InputEvent, NetworkAct, NetworkEntry } from '@appdyno/core';
import { activitySince, cameAfter, moved, startOf, type ActivityLine } from '@appdyno/ops';
import { callOf, OWN_WORDS } from './activity-words.js';
import { gestureOf, StrokeReader } from './gestures.js';
import { WINDOW } from './measures.js';
import type { Apart } from './window-network-apart.js';

/** The acts kept of a device, the newest: those a list's latest requests can have come after. */
const MOST = 1_000;
/** Keys typed, or notches of a wheel, this close together are one act. */
const ONE_ACT_MS = 1_000;
/** A screen's shape, near enough to tell a stroke's way by. */
const TALL = { w: 1, h: 2 };

type Kept = NetworkAct & { ms: number };
/** A person's own act as their window's timeline is told it: again with the same `id` as it goes on. */
export type OwnAct = Kept & { touched?: { x: number; y: number } };
/** The requests told with a list, or alone: its latest, those a search found past them, and those a person keeps. */
const TOLD = ['entries', 'found', 'past'] as const;
/** What the pane is told: when the list's capture began, and requests of it, or of a file. */
type List = { since?: number | undefined; har?: unknown } & Partial<
  Record<(typeof TOLD)[number], unknown[]>
>;

/**
 * A request with the time it began, as a file's has it: a capture's that ended says when it did, and the pane's Started
 * and its timeline had a poll of 43 s begin as it was answered.
 */
function begun(e: NetworkEntry): NetworkEntry {
  const began = startOf(e);
  return Number.isNaN(began) ? e : { ...e, at: new Date(began).toISOString() };
}

/**
 * What was done on the device while its requests are captured: an agent's calls, by the activity its server keeps for
 * the device, and a person's own touches and typing in this window. Told beside the list, with each request the act it
 * came after, so that a person sees what a tap asked the server for.
 */
export function actsBeside(serial: string) {
  let kept: Kept[] = [];
  let since: number | undefined;
  let listed: unknown[] = [];
  let last = 0;
  let heardOf = 0;
  const calls = new Set<string>();
  const strokes = new StrokeReader();

  const add = (act: Omit<Kept, 'id'>) => {
    const one = { id: ++last, ...act };
    kept = [...kept, one].slice(-MOST);
    return one;
  };
  /** A call that may have made the app ask for something; each once, however it was read. */
  const take = (line: ActivityLine) => {
    const key = `${String(line.at)} ${line.tool} ${line.done ?? ''}`;
    if (!moved(line) || calls.has(key)) return undefined;
    calls.add(key);
    const { said, on, client, at, ms } = callOf(line);
    return add({
      at,
      ms,
      said,
      ...(on && { on }),
      ...(client === WINDOW ? { you: true } : client && { client }),
    });
  };
  /** A person's own act; one more of the same kind right after is the same act still. */
  const mine = (said: string, at: number, now: number, goesOn = false): Kept => {
    const was = kept.at(-1);
    if (goesOn && was?.you && was.said === said && at - was.at - was.ms < ONE_ACT_MS) {
      was.ms = now - was.at;
      return { ...was };
    }
    return { ...add({ at, ms: now - at, said, you: true }) };
  };

  return {
    /** A call made on the device; given back where a person made it, by a pane of this window or a run of theirs. */
    heard: (line: ActivityLine): OwnAct | undefined => {
      const act = take(line);
      if (!act) return undefined;
      heardOf++;
      if (!act.you && !line.byPerson) return undefined;
      return { ...act, ...(line.touched && { touched: line.touched }) };
    },

    /** A person's input, as it left for the device: the act it was, or goes on with. */
    input: (e: InputEvent, now = Date.now()): OwnAct | undefined => {
      if (e.kind === 'text') return mine(OWN_WORDS.typed, now, now, true);
      if (e.kind === 'button' || (e.kind === 'key' && e.state === 1))
        return mine(OWN_WORDS.pressed, now, now);
      const stroke = e.kind === 'touch' ? strokes.feed(e, now) : undefined;
      if (!stroke) return undefined;
      // a tap is done as the finger lifts, and what is held or moved as it goes
      const act =
        gestureOf(stroke, TALL).kind === 'tap'
          ? mine(OWN_WORDS.tapped, now, now)
          : mine(OWN_WORDS.swiped, now - stroke.ms, now, true);
      return { ...act, touched: stroke.from };
    },

    /** Another once a call is heard: its line is written as it ends, after the requests it began were listed. */
    mark: () => heardOf,

    /**
     * What the pane is told: when each request in it began, what it came after, and those acts. A file's know nothing of
     * them, and say when they began.
     */
    beside: <L extends List>(m: L): L & { acts?: NetworkAct[] } => {
      const parts = TOLD.filter((part) => m[part]);
      if (parts.length === 0 || m.har !== undefined) return m;
      // the calls made before this window was open
      if (m.since !== undefined && m.since !== since) {
        since = m.since;
        for (const line of activitySince(serial, m.since)) take(line);
      }
      // a request told alone comes at the intervals the list shows it at
      if (m.entries) listed = m.entries;
      const all = new Map(
        [...listed, ...parts.flatMap((part) => m[part] ?? [])].map((one) => {
          const e = one as NetworkEntry;
          return [e.id, e] as const;
        }),
      );
      const operation = (e: NetworkEntry) => (e as NetworkEntry & Apart).operation;
      const after = cameAfter([...all.values()], kept, operation);
      const told = new Map<number, NetworkAct>();
      const named = (one: unknown) => {
        const e = one as NetworkEntry;
        const came = e.id === undefined ? undefined : after.get(e.id);
        if (!came) return begun(e);
        if ('everyMs' in came) return { ...begun(e), everyMs: came.everyMs };
        const { ms: _, ...act } = came.act;
        told.set(act.id, act);
        return { ...begun(e), act: act.id, actMs: came.ms };
      };
      const names = Object.fromEntries(parts.map((part) => [part, m[part]?.map(named)]));
      return {
        ...m,
        ...names,
        ...(told.size > 0 && { acts: [...told.values()].sort((a, b) => a.at - b.at) }),
      };
    },
  };
}
