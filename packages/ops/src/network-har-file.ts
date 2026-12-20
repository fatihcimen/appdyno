import type { NetworkEntry } from '@appdyno/core';
import { graphqlSaid } from './network-graphql.js';
import { detailOf, eachEntry, toEntry } from './network-har.js';

/** A HAR file read through once. */
export type HarFile = {
  /** Its requests in its order, each by its place from 0 as its id. */
  entries: NetworkEntry[];
  /** What a list says of a GraphQL request beside its address, as a capture's list does. */
  named: (e: NetworkEntry) => string | undefined;
  /** Why the list may lack a request the session made; none where the file was read whole. */
  lacks?: string | undefined;
};

/** Opens a HAR file for a reader of its list. */
export async function openHar(file: string): Promise<HarFile> {
  const entries: NetworkEntry[] = [];
  const names = new Map<number, string>();
  const lacks = await eachEntry(file, (e) => {
    const id = entries.length;
    entries.push({ ...toEntry(e), id });
    const { request, response } = e;
    const got = () => detailOf({ response: response ?? {} }, Infinity).responseBody;
    const named = graphqlSaid(request?.url, request?.postData?.text, got);
    if (named) names.set(id, named);
    return false;
  });
  return {
    entries,
    named: (e) => (e.id === undefined ? undefined : names.get(e.id)),
    lacks,
  };
}
