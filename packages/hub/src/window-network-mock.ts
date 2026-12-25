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
 * The value at `path` of the JSON a server answered, written as `set=` reads one, for a person to change; empty where
 * it is hidden or not there.
 */
export function valueWord({ detail }: Mocked, path: string, clean: (text: string) => string) {
  const body = jsonOf(readable(clean(detail?.responseBody ?? '')));
  const value = body && valueAt(body.value, pathKeys(path) ?? []);
  const text = JSON.stringify(value) as string | undefined;
  // a text goes in with no quotes, but for one that would read as another value without them
  const word = typeof value === 'string' && !jsonOf(value) ? value : (text ?? '');
  return word.includes(HIDDEN) ? '' : word;
}

/** A rule's line that lets the server answer a request and changes the one value at `path` of its JSON. */
export function setLine(one: Mocked, path: string, clean: (text: string) => string) {
  const word = `${path}=${valueWord(one, path, clean)}`;
  return [...asked(one.entry), `set=${JSON.stringify(word)}`].join(' ');
}
