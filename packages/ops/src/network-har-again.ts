import { detailOf, eachEntry, PHASES, queryOf, reasonOf, type HarEntry } from './network-har.js';

type Clean = (text: string) => string;
type Pair = { name?: string; value?: string };

/** A header or a form's field with its value hidden where its name or the value's own shape says so. */
const pairOf = ({ name = '', value = '' }: Pair, clean: Clean, joint: string) => ({
  name,
  value: clean(`${name}${joint}${value}`).slice(name.length + joint.length),
});

type Messages = NonNullable<HarEntry['_webSocketMessages']>;
/** A WebSocket's messages: a text cleaned, and bytes by their type alone, as a capture's are written. */
const messagesOf = (list: Messages, clean: Clean) =>
  list.map(({ type, time, opcode, data = '' }) => ({
    type,
    time,
    opcode,
    data: opcode === 1 ? clean(data) : '',
  }));

/**
 * One request of a HAR as another HAR holds it: each part the format has, as the first gave it but for what is hidden
 * of it, as of an answer. `left`: its answer's body is no text, of which nothing can be hidden, so its type and size
 * alone are written.
 */
function again(e: HarEntry, clean: Clean) {
  const { request = {}, response = {} } = e;
  const { postData: sent } = request;
  const { content = {} } = response;
  const url = clean(request.url ?? '');
  const coded = content.encoding === 'base64' && !!content.text;
  const text = coded ? detailOf({ response: { content } }, Infinity).responseBody : content.text;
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
        bodySize: request.bodySize ?? -1,
        ...(sent && {
          postData: {
            mimeType: sent.mimeType,
            ...(sent.text === undefined
              ? { params: (sent.params ?? []).map((p) => pairOf(p, clean, '=')) }
              : { text: clean(sent.text) }),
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
          size: content.size,
          mimeType: content.mimeType,
          ...(text !== undefined && { text: clean(text) }),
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
      ...(error !== undefined && { _error: clean(error) }),
      ...(e._webSocketMessages && {
        _webSocketMessages: messagesOf(e._webSocketMessages, clean),
      }),
    },
  };
}

/** The requests of a HAR file at `places`, from 0, as another HAR holds them, and how many lost a body to it. */
export async function harAgain(file: string, places: ReadonlySet<number>, clean: Clean) {
  const entries: ReturnType<typeof again>['entry'][] = [];
  let at = 0;
  let left = 0;
  await eachEntry(file, (e) => {
    if (places.has(at++)) {
      const one = again(e, clean);
      entries.push(one.entry);
      if (one.left) left++;
    }
    return entries.length === places.size;
  });
  return { entries, left };
}
