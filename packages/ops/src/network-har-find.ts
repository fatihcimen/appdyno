import { fold, type NetworkDetail } from '@appdyno/core';
import { cleanHeaders, detailOf, eachEntry } from './network-har.js';

/** Where a request holds a word: its headers or its body, as it was sent or as it was answered. */
export type HeldIn = 'sentHeaders' | 'sent' | 'gotHeaders' | 'got';

/** Each part of a request as its card shows it, hidden where that hides it, by a way to read it only where asked. */
const partsOf = (
  d: NetworkDetail,
  clean: (text: string) => string,
): [HeldIn, raw: string, shown: () => string][] => {
  const headers = (of: Record<string, string>) =>
    [
      Object.entries(of)
        .map(([name, value]) => `${name}: ${value}`)
        .join('\n'),
      () =>
        cleanHeaders(clean, of)
          .map(({ name, value }) => `${name}: ${value}`)
          .join('\n'),
    ] as const;
  const body = (text = '') => [text, () => clean(text)] as const;
  return [
    ['gotHeaders', ...headers(d.responseHeaders)],
    ['got', ...body(d.responseBody)],
    ['sentHeaders', ...headers(d.requestHeaders)],
    ['sent', ...body(d.requestBody)],
  ];
};

/** Whether the file says one of the request's bodies had something in it and holds none of it. */
const bare = (d: NetworkDetail) =>
  (!!d.requestBodySize && d.requestBody === undefined && !d.requestImage) ||
  (!!d.responseBodySize && d.responseBody === undefined && !d.responseImage);

/**
 * The requests of a HAR file whose headers or bodies hold each word, by their places in it, with the part that does;
 * and how many of them the file kept a body from, which nothing can be looked for in. It looks in what their cards
 * show, each body to its end, so that a hidden value finds nothing. None once `going` says no one waits for it.
 */
export async function harFind(
  file: string,
  words: string[],
  clean: (text: string) => string,
  going: () => boolean,
) {
  const asked = words.map(fold);
  const inside: Record<number, HeldIn>[] = asked.map(() => ({}));
  let lacking = 0;
  let id = -1;
  await eachEntry(file, (e) => {
    if (!going()) return true;
    id++;
    const d = detailOf(e, Infinity);
    if (bare(d)) lacking++;
    for (const [part, raw, shown] of partsOf(d, clean)) {
      const text = fold(raw);
      // what is hidden is taken out only of a part that holds a word as it was: of every part, it took the longest
      const hit = asked.flatMap((w, i) => (!inside[i]?.[id] && text.includes(w) ? [i] : []));
      if (hit.length === 0) continue;
      const seen = fold(shown());
      for (const i of hit) if (seen.includes(asked[i] ?? '')) (inside[i] ??= {})[id] = part;
    }
    return false;
  });
  return going() ? { inside, bare: lacking } : undefined;
}
