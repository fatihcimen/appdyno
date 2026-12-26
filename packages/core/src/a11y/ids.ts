import { createHash } from 'node:crypto';
import type { ElementKey } from '@appdyno/protocol';
import { familyOf, type UiElement } from '../screen/elements.js';
import { idOf } from '../screen/model.js';

/** Crockford's base32, lower case: no i, l, o or u, so an id read aloud or typed is not mistaken. */
const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';
const SHORT = 4;
const LONG = 6;

/** The first `n` base32 characters of a digest. */
function base32(digest: Buffer, n: number) {
  let out = '';
  for (let k = 0; k < n; k++) {
    const bit = k * 5;
    const two = ((digest[bit >> 3] ?? 0) << 8) | (digest[(bit >> 3) + 1] ?? 0);
    out += ALPHABET.charAt((two >> (11 - (bit & 7))) & 31);
  }
  return out;
}

/**
 * What each element is anchored on, never its words, place or size: its id where no other element has it; else the
 * nearest ancestor with an id of its own, and its kind and place among that ancestor's elements of the kind, in the
 * tree's order; else that place from the root. An id so survives the element's own fix, a rotation and a density.
 */
export function anchorsOf(els: readonly UiElement[]): string[] {
  const { ancestors, descendants } = familyOf(els);
  const ids = els.map((e) => idOf(e.identifier));
  const seen = new Map<string, number>();
  for (const id of ids) if (id) seen.set(id, (seen.get(id) ?? 0) + 1);
  const unique = (i: number) => {
    const id = ids[i];
    return id && seen.get(id) === 1 ? id : undefined;
  };
  const all = els.map((_, i) => i);
  const within = new Map<number, number[]>();
  return els.map((e, i) => {
    const own = unique(i);
    if (own) return `#${own}`;
    const holder = ancestors(i).find((a) => unique(a) !== undefined);
    const name = holder === undefined ? undefined : unique(holder);
    const scope = holder === undefined ? all : (within.get(holder) ?? descendants(holder));
    if (holder !== undefined) within.set(holder, scope);
    const place = scope.filter((k) => els[k]?.type === e.type).indexOf(i);
    return `${name === undefined ? '' : `#${name}/`}${e.type}[${place}]`;
  });
}

/**
 * What to search the source for: the id, a Compose node's bare one being its test tag; else the words, else the
 * anchor, the weakest.
 */
export function elementKeyOf(
  e: UiElement,
  anchor: string,
  clean: (s: string) => string,
): ElementKey {
  const id = idOf(e.identifier);
  if (id) return { kind: e.compose && id === e.identifier ? 'testTag' : 'id', value: id };
  const words = (e.label || e.text || '').trim();
  return words ? { kind: 'label', value: clean(words) } : { kind: 'path', value: anchor };
}

/**
 * Each finding's id from what it is of: `platform|app|rule|anchor`, hashed, 4 characters, or 6 where two of one scan
 * would share 4. The same rule twice on one anchor is told apart by its place among them.
 */
export function findingIds(keys: readonly string[]): string[] {
  const times = new Map<string, number>();
  const whole = keys.map((k) => {
    const n = times.get(k) ?? 0;
    times.set(k, n + 1);
    return n ? `${k}#${n + 1}` : k;
  });
  const digests = whole.map((k) => base32(createHash('sha256').update(k).digest(), LONG));
  const byShort = new Map<string, Set<string>>();
  digests.forEach((d, i) => {
    const s = d.slice(0, SHORT);
    byShort.set(s, (byShort.get(s) ?? new Set()).add(whole[i] ?? ''));
  });
  return digests.map((d) =>
    (byShort.get(d.slice(0, SHORT))?.size ?? 0) > 1 ? d : d.slice(0, SHORT),
  );
}
