import { fold, type NetworkDetail } from '@appdyno/core';
import { cleanHeaders, detailOf } from './network-har.js';
import { eachEntry } from './network-har-walk.js';

/**
 * Where a request holds a word: its headers or its body, as it was sent or as it was answered; or the messages of a
 * socket or a stream.
 */
export type HeldIn = 'sentHeaders' | 'sent' | 'gotHeaders' | 'got' | 'messages';

/** Each part of a request as its card shows it, hidden where that hides it, by a way to read it only where asked. */
const partsOf = (
  d: NetworkDetail,
  clean: (text: string) => string,
  socket: boolean,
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
  // the rows a protobuf body was read as are its body: only a socket's or a stream's are messages
  const said = (dir?: 'in' | 'out') =>
    (d.messages ?? []).flatMap((m) => (!dir || m.dir === dir ? [m.text ?? ''] : [])).join('\n');
  return [
    ['gotHeaders', ...headers(d.responseHeaders)],
    ['got', ...body(d.responseBody ?? (socket ? '' : said('in')))],
    ['sentHeaders', ...headers(d.requestHeaders)],
    ['sent', ...body(d.requestBody ?? (socket ? '' : said('out')))],
    ['messages', ...body(socket ? said() : '')],
  ];
};

/**
 * The part of a request that holds each of `asked`, folded words, the first of them; none for a word it does not hold.
 * It looks in what the request's card shows, so that a hidden value finds nothing.
 */
export function heldIn(
  d: NetworkDetail,
  asked: string[],
  clean: (text: string) => string,
  socket = false,
) {
  const held: (HeldIn | undefined)[] = asked.map(() => undefined);
  for (const [part, raw, shown] of partsOf(d, clean, socket)) {
    const text = fold(raw);
    // what is hidden is taken out only of a part that holds a word as it was: of every part, it took the longest
    const hit = asked.flatMap((w, i) => (!held[i] && text.includes(w) ? [i] : []));
    if (hit.length === 0) continue;
    const seen = fold(shown());
    for (const i of hit) if (seen.includes(asked[i] ?? '')) held[i] = part;
  }
  return held;
}

/** Whether one of the request's bodies had something in it, or may have had by a file that does not say, and holds none. */
const bare = (d: NetworkDetail) =>
  !!d.unsaid?.some((part) => part !== 'headers') ||
  (!!d.requestBodySize && d.requestBody === undefined && !d.requestImage) ||
  (!!d.responseBodySize && d.responseBody === undefined && !d.responseImage);

/**
 * The requests of a HAR file whose headers or bodies hold each word, by their places in it, with the part that does;
 * and how many of them the file kept a body from, which nothing can be looked for in. It looks in what their cards
 * show, each body to its end, so that a hidden value finds nothing. None once `going` says no one waits for it. `also`
 * is given each by its place, for what else a person asks of it.
 */
export async function harFind(
  file: string,
  words: string[],
  clean: (text: string) => string,
  going: () => boolean,
  also?: (at: number, d: NetworkDetail) => void,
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
    also?.(id, d);
    for (const [i, part] of heldIn(d, asked, clean, !!d.messages).entries())
      if (part) (inside[i] ??= {})[id] = part;
    return false;
  });
  return going() ? { inside, bare: lacking } : undefined;
}
