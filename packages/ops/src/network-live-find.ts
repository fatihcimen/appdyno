import { setImmediate as aside } from 'node:timers/promises';
import { fold, type NetworkDetail, type NetworkEntry } from '@appdyno/core';
import type { Detail } from './network-detail.js';
import { heldIn, type HeldIn } from './network-har-find.js';
import { lacking } from './network-kept.js';

/** How many requests' headers and bodies are read at once, the latest first. */
const AT_ONCE = 1_000;
/** How long a look reads: what it leaves is looked in by the next, so that no list waits longer for it. */
const LOOK_MS = 1_000;
/** How long it matches before what else this process does has its turn. */
const TURN_MS = 12;

/**
 * A search in the headers, bodies and messages of a capture that runs, as `harFind` looks in a file: which of its
 * requests hold each word, and in which part. Each look goes on from the one before: a request that ended is read once,
 * as it holds then what it ever will, and a socket or a stream at each look while it is open. `also` is given each as it
 * is read, for what else a person asks of it.
 */
export function captureFind(
  words: string[],
  clean: (text: string) => string,
  also?: (e: NetworkEntry, d: NetworkDetail | undefined) => void,
) {
  const asked = words.map(fold);
  const inside: Record<number, HeldIn>[] = asked.map(() => ({}));
  /** The requests looked in once they had ended; and those the capture keeps less of than there was. */
  const done = new Set<number>();
  const partly = new Set<number>();
  return async (
    entries: NetworkEntry[],
    detail: Detail,
    { atOnce = AT_ONCE, going = () => true }: { atOnce?: number; going?: () => boolean } = {},
  ) => {
    const until = performance.now() + LOOK_MS;
    const open = entries.filter((e) => e.inFlight && e.kind);
    // what is open goes last: looked in again each time, it would leave what ended no time of a look
    const left = [...entries.filter((e) => !e.inFlight && !done.has(e.id ?? 0)).reverse(), ...open];
    while (left.length > 0 && going() && performance.now() < until) {
      const some = left.splice(0, atOnce);
      const many = await detail.many?.(some.map((e) => e.id ?? 0));
      let turn = performance.now();
      for (const e of some) {
        const id = e.id ?? 0;
        const d = many ? many.get(id) : await detail(id);
        also?.(e, d);
        for (const [i, part] of (d ? heldIn(d, asked, clean, !!e.kind) : []).entries())
          if (part) (inside[i] ??= {})[id] = part;
        if (!e.inFlight) done.add(id);
        if (lacking(e, d, 'request') ?? lacking(e, d, 'response')) partly.add(id);
        else partly.delete(id);
        if (performance.now() - turn < TURN_MS) continue;
        await aside();
        turn = performance.now();
      }
    }
    const more = left.some((e) => !e.inFlight);
    return { inside, partly: partly.size, more };
  };
}
