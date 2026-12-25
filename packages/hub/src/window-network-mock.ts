import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { jsonOf, pathKeys, valueAt } from '@appdyno/flows';

/** The request a rule is made from, with its headers and its body where the capture kept them. */
export type Mocked = { entry: NetworkEntry; detail: NetworkDetail | undefined };

/** The words that say which requests a rule made from this one is of: its address with no query, and its method. */
const asked = ({ url, method }: NetworkEntry) => {
  const { host, pathname } = new URL(url ?? '');
  return [JSON.stringify(`${host}${pathname}`), ...(method ? [`method=${method}`] : [])];
};

/** A rule's line that answers a request, by its method and address, as the server did: its status, type and body, cleaned. */
export function mockLine({ entry, detail }: Mocked, clean: (text: string) => string) {
  const type = Object.entries(detail?.responseHeaders ?? {}).find(([name]) =>
    /^content-type$/i.test(name),
  )?.[1];
  return [
    ...asked(entry),
    `status=${entry.status ?? 200}`,
    ...(type ? [`type=${JSON.stringify(type)}`] : []),
    ...(detail?.responseBody === undefined
      ? []
      : [`body=${JSON.stringify(clean(detail.responseBody))}`]),
  ].join(' ');
}

/** What stands for a value that is hidden, in quotes of its own where the value had none. */
const HIDDEN = '•••';
const readable = (body: string) => body.replace(/([:[,]\s*)•••/g, `$1"${HIDDEN}"`);

/**
 * A rule's line that lets the server answer a request and changes the one value at `path` of its JSON: the value as it
 * is, written as `set=` reads one, for the person to change. One that is hidden or not there is left empty.
 */
export function setLine({ entry, detail }: Mocked, path: string, clean: (text: string) => string) {
  const body = jsonOf(readable(clean(detail?.responseBody ?? '')));
  const value = body && valueAt(body.value, pathKeys(path) ?? []);
  const text = JSON.stringify(value) as string | undefined;
  // a text goes in with no quotes, but for one that would read as another value without them
  const word = typeof value === 'string' && !jsonOf(value) ? value : (text ?? '');
  return [
    ...asked(entry),
    `set=${JSON.stringify(`${path}=${word.includes(HIDDEN) ? '' : word}`)}`,
  ].join(' ');
}
