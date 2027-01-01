import type { NetworkMark, ViewerControl } from '@appdyno/core';
import { captures, markOf, type HarFile } from '@appdyno/ops';

/** Marks by their request's number: its id in a capture, its place in a file. */
export type Marks = Map<number, NetworkMark>;

/** What a person marked of each device's capture, by its serial: here past a window's close, as the capture is. */
const all = new Map<string, { since: number | undefined; marks: Marks }>();

/** What a file says its requests are marked with, with no value hidden elsewhere. */
export const marksRead = (said: HarFile['marks'], clean: (text: string) => string): Marks =>
  new Map(
    [...said].flatMap(([id, m]) => {
      const mark = markOf(m, clean);
      return mark ? [[id, mark] as const] : [];
    }),
  );

/**
 * A colour or a note put on some requests of those there are, each without the other; an empty one is taken off. What is
 * then told of all that are marked.
 */
export function putMark(
  marks: Marks,
  { ids, color, note }: Omit<ViewerControl<'networkMark'>, 'name' | 'op'>,
  clean: (text: string) => string,
  count = Infinity,
) {
  for (const id of ids.filter((one) => one < count)) {
    const had = marks.get(id);
    const now = markOf({ color: color ?? had?.color, note: note ?? had?.note }, clean);
    if (now) marks.set(id, now);
    else marks.delete(id);
  }
  return marksTold(marks);
}

/**
 * The marks of a device's capture: the one that runs, or the last, whose requests the list still has. Another numbers
 * its own from the start, and begins with none.
 */
export function marksOf(serial: string): Marks {
  const since = captures.read(serial)?.since;
  const had = all.get(serial);
  if (had && (since === undefined || had.since === since)) return had.marks;
  const marks: Marks = new Map();
  all.set(serial, { since, marks });
  return marks;
}

/** What is told of them beside a list: nothing where there is none. */
export const marksBeside = (marks: Marks) => (marks.size > 0 ? marksTold(marks) : {});
const marksTold = (marks: Marks) => ({ marks: Object.fromEntries(marks) });
