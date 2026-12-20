import type { NetworkEntry } from '@appdyno/core';
import { eachEntry, toEntry } from './network-har.js';

/** A HAR file read through once. */
export type HarFile = {
  /** Its requests in its order, each by its place from 0 as its id. */
  entries: NetworkEntry[];
  /** Why the list may lack a request the session made; none where the file was read whole. */
  lacks?: string | undefined;
};

/** Opens a HAR file for a reader of its list. */
export async function openHar(file: string): Promise<HarFile> {
  const entries: NetworkEntry[] = [];
  const lacks = await eachEntry(file, (e) => {
    entries.push({ ...toEntry(e), id: entries.length });
    return false;
  });
  return { entries, lacks };
}
