import type { NetworkEntry } from '@appdyno/core';
import { graphqlSaid } from './network-graphql.js';
import { detailOf, toEntry, wholeOf } from './network-har.js';
import { eachEntry, entryAt, fileStamp, type Lies } from './network-har-walk.js';
import { markIn } from './network-mark.js';
import { ToolError } from './tool.js';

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
  /** What a request says it is marked with, as it came, by its place: none of one that says nothing. */
  marks: Map<number, NonNullable<ReturnType<typeof markIn>>>;
  /** One request whole, by its place, from where it lies in the file, each body to `cap`; none where it holds none there. */
  whole: (id: number, cap?: number) => Promise<ReturnType<typeof wholeOf> | undefined>;
  /** Refuses where the file is no more the one its list was read of. */
  unchanged: () => void;
  /** Why the list may lack a request the session made; none where the file was read whole. */
  lacks?: string | undefined;
};

/** The refusal of a file written over, or put in another's place, since its list was read. */
const changed = (file: string) =>
  new ToolError(
    `${file} changed while it was read`,
    'INVALID_ARGUMENT',
    'ask again: the file is then read as it stands now',
  );

/** Opens a HAR file for a reader of its list, and of any of its requests after. */
export async function openHar(file: string): Promise<HarFile> {
  const entries: NetworkEntry[] = [];
  const names = new Map<number, string>();
  const types = new Map<number, string>();
  const marks: HarFile['marks'] = new Map();
  const ids: unknown[] = [];
  // where each lies: the last of 10,000 is read without the rest, and no body is held meanwhile
  const places: Lies[] = [];
  const stamp = fileStamp(file);
  const unchanged = () => {
    if (fileStamp(file) !== stamp) throw changed(file);
  };
  const lacks = await eachEntry(file, (e, from, to) => {
    const id = entries.length;
    ids.push(e._id);
    places.push([from, to]);
    entries.push({ ...toEntry(e), id });
    const mark = markIn(e);
    if (mark) marks.set(id, mark);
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
  unchanged();
  return {
    entries,
    named: (e) => (e.id === undefined ? undefined : names.get(e.id)),
    typed: (e) => (e.id === undefined ? undefined : types.get(e.id)),
    ids,
    marks,
    whole: async (id, cap) => {
      const place = places[id];
      const e = place && (await entryAt(file, place, stamp));
      // its places are another file's now: what lies there is another request, which was given as the one asked for
      if (!e) unchanged();
      return e && wholeOf(e, id, cap);
    },
    unchanged,
    lacks,
  };
}
