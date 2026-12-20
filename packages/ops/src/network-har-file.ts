import type { NetworkEntry } from '@appdyno/core';
import { graphqlSaid } from './network-graphql.js';
import { detailOf, eachEntry, toEntry } from './network-har.js';

/** A HAR file read through once. */
export type HarFile = {
  /** Its requests in its order, each by its place from 0 as its id. */
  entries: NetworkEntry[];
  /** What a list says of a GraphQL request beside its address, as a capture's list does. */
  named: (e: NetworkEntry) => string | undefined;
  /** The content type of what came back, where something did. */
  typed: (e: NetworkEntry) => string | undefined;
  /** Why the list may lack a request the session made; none where the file was read whole. */
  lacks?: string | undefined;
};

/** Opens a HAR file for a reader of its list. */
export async function openHar(file: string): Promise<HarFile> {
  const entries: NetworkEntry[] = [];
  const names = new Map<number, string>();
  const types = new Map<number, string>();
  const lacks = await eachEntry(file, (e) => {
    const id = entries.length;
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
    lacks,
  };
}
