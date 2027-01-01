import type { NetworkMark } from '@appdyno/core';
import type { HarEntry } from './network-har.js';

/** The colours a person marks a request with. */
const COLORS: ReadonlySet<string> = new Set(['red', 'orange', 'yellow', 'green', 'blue', 'purple']);
/** The longest note: a few lines beside a request, and no page. */
const NOTE_CHARS = 1_000;

/** A mark of what was asked for or read: a colour known, and a note with no value an answer hides; none of neither. */
export function markOf(
  { color, note }: { color?: unknown; note?: unknown },
  clean: (text: string) => string,
): NetworkMark | undefined {
  const said = typeof note === 'string' ? clean(note.trim()).slice(0, NOTE_CHARS) : '';
  const hue = typeof color === 'string' && COLORS.has(color) ? color : undefined;
  return hue || said ? { ...(hue && { color: hue }), ...(said && { note: said }) } : undefined;
}

/** What a request of a HAR says it is marked with, as it came: its note where the format has one, its colour beside it. */
export const markIn = (e: HarEntry) =>
  e._color === undefined && e.comment === undefined
    ? undefined
    : { color: e._color, note: e.comment };

/** A mark as a HAR holds it. */
export const markWritten = (m: NetworkMark | undefined) => ({
  ...(m?.color && { _color: m.color }),
  ...(m?.note && { comment: m.note }),
});
