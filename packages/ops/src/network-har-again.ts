import type { NetworkMark } from '@appdyno/core';
import { wholeSize } from './network-kept.js';
import { markWritten } from './network-mark.js';
import { messagesAgain } from './network-messages.js';
import { detailOf, fieldOf, PHASES, queryOf, reasonOf, type HarEntry } from './network-har.js';
import { eachEntry } from './network-har-walk.js';

type Clean = (text: string) => string;
type Pair = { name?: string; value?: string };

/** A header or a form's field with its value hidden where its name or the value's own shape says so. */
const pairOf = ({ name = '', value = '' }: Pair, clean: Clean, joint: string) => ({
  name,
  value: clean(`${name}${joint}${value}`).slice(name.length + joint.length),
});

/** A form's field so, a credential's value hidden to its end. */
const fieldHidden = (field: Pair, clean: Clean) => ({
  ...pairOf(field, clean, '='),
  ...(clean(fieldOf(field)).endsWith('=•••') && { value: '•••' }),
});

/**
 * One request of a HAR as another HAR holds it: each part the format has, as the first gave it but for what is hidden
 * of it, as of an answer. `left`: its answer's body is no text, of which nothing can be hidden, so its type and size
 * alone are written.
 */
function again(e: HarEntry, clean: Clean, mark?: NetworkMark) {
  const { request = {}, response = {} } = e;
  const { postData: sent } = request;
  const { content = {} } = response;
  const url = clean(request.url ?? '');
  const coded = content.encoding === 'base64' && !!content.text;
  const text = coded ? detailOf({ response: { content } }, Infinity).responseBody : content.text;
  const [sentText, gotText] = [sent?.text, text].map((b) => b && clean(b));
  const error = reasonOf(e);
  const { _id: id, _how: how } = e;
  return {
    left: coded && text === undefined,
    entry: {
      startedDateTime: e.startedDateTime,
      time: e.time,
      request: {
        method: request.method,
        url,
        httpVersion: request.httpVersion,
        cookies: [],
        headers: (request.headers ?? []).map((h) => pairOf(h, clean, ': ')),
        queryString: queryOf(url),
        headersSize: request.headersSize ?? -1,
        bodySize: wholeSize(request.bodySize, sent?.text, sentText) ?? -1,
        ...(sent && {
          postData: {
            mimeType: sent.mimeType,
            ...(sent._opened === true && { _opened: true }),
            ...(sentText === undefined
              ? { params: (sent.params ?? []).map((p) => fieldHidden(p, clean)) }
              : { text: sentText }),
          },
        }),
      },
      response: {
        status: response.status ?? 0,
        statusText: clean(response.statusText ?? ''),
        httpVersion: response.httpVersion,
        cookies: [],
        headers: (response.headers ?? []).map((h) => pairOf(h, clean, ': ')),
        content: {
          size: wholeSize(content.size, text, gotText),
          mimeType: content.mimeType,
          ...(gotText !== undefined && { text: gotText }),
        },
        redirectURL: clean(response.redirectURL ?? ''),
        headersSize: response.headersSize ?? -1,
        bodySize: response.bodySize ?? -1,
      },
      cache: {},
      timings: e.timings && Object.fromEntries(PHASES.map((p) => [p, e.timings?.[p]])),
      ...(e.serverIPAddress && { serverIPAddress: e.serverIPAddress }),
      ...((typeof id === 'number' || typeof id === 'string') && { _id: id }),
      ...(typeof how === 'string' && { _how: clean(how) }),
      ...(e._made === true && { _made: true }),
      ...(error !== undefined && { _error: clean(error) }),
      ...messagesAgain(e, clean),
      ...markWritten(mark),
    },
  };
}

/**
 * The requests of a HAR file at `places`, from 0, or all of them, as another HAR holds them, and how many lost a body to
 * it. `marked`: what a person marked one with, by its `_id` and its place.
 */
export async function harAgain(
  file: string,
  places: ReadonlySet<number> | undefined,
  clean: Clean,
  marked?: (id: unknown, at: number) => NetworkMark | undefined,
) {
  const entries: ReturnType<typeof again>['entry'][] = [];
  let at = 0;
  let left = 0;
  await eachEntry(file, (e) => {
    if (!places || places.has(at)) {
      const one = again(e, clean, marked?.(e._id, at));
      entries.push(one.entry);
      if (one.left) left++;
    }
    at++;
    return entries.length === places?.size;
  });
  return { entries, left };
}
