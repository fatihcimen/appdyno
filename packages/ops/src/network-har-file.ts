import { open } from 'node:fs/promises';
import type { NetworkEntry } from '@appdyno/core';
import { graphqlSaid } from './network-graphql.js';
import { detailOf, eachEntry, toEntry, wholeOf, type HarEntry } from './network-har.js';

/** A HAR file read through once, and each of its requests by itself after. */
export type HarFile = {
  /** Its requests in its order, each by its place from 0 as its id. */
  entries: NetworkEntry[];
  /** What a list says of a GraphQL request beside its address, as a capture's list does. */
  named: (e: NetworkEntry) => string | undefined;
  /** The content type of what came back, where something did. */
  typed: (e: NetworkEntry) => string | undefined;
  /** Each request's `_id`, by its place: a capture's own id, in a HAR appdyno wrote. */
  ids: unknown[];
  /** One request whole, by its place, from where it lies in the file, each body to `cap`; none where it holds none there. */
  whole: (id: number, cap?: number) => Promise<ReturnType<typeof wholeOf> | undefined>;
  /** Why the list may lack a request the session made; none where the file was read whole. */
  lacks?: string | undefined;
};

/** The request those bytes of a file hold, or none where they hold none any more. */
async function entryAt(file: string, [from, to]: readonly [number, number]) {
  const held = await open(file);
  try {
    const bytes = Buffer.alloc(to - from);
    await held.read(bytes, 0, bytes.length, from);
    return JSON.parse(bytes.toString('utf8')) as HarEntry;
  } catch {
    return undefined;
  } finally {
    await held.close();
  }
}

/** Opens a HAR file for a reader of its list, and of any of its requests after. */
export async function openHar(file: string): Promise<HarFile> {
  const entries: NetworkEntry[] = [];
  const names = new Map<number, string>();
  const types = new Map<number, string>();
  const ids: unknown[] = [];
  // where each lies: the last of 10,000 is read without the rest, and no body is held meanwhile
  const places: (readonly [number, number])[] = [];
  const lacks = await eachEntry(file, (e, from, to) => {
    const id = entries.length;
    ids.push(e._id);
    places.push([from, to]);
    entries.push({ ...toEntry(e), id });
    const { request, response } = e;
    const got = () => detailOf({ response: response ?? {} }, Infinity).responseBody;
    const named = graphqlSaid(request?.url, request?.postData?.text, got);
    if (named) names.set(id, named);
    // a file gives a type to an answer that held nothing, and to one that never came
    const content = response?.content;
    if (response?.status && content?.mimeType && (content.text || (content.size ?? 0) > 0))
      types.set(id, content.mimeType);
    return false;
  });
  return {
    entries,
    named: (e) => (e.id === undefined ? undefined : names.get(e.id)),
    typed: (e) => (e.id === undefined ? undefined : types.get(e.id)),
    ids,
    whole: async (id, cap) => {
      const place = places[id];
      const e = place && (await entryAt(file, place));
      return e && wholeOf(e, id, cap);
    },
    lacks,
  };
}
