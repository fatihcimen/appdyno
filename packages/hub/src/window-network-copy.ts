import type { ViewerControl } from '@appdyno/core';

/** The forms a person copies a request in, to make it again: a shell's command, a web page's, and an Apple app's. */
export type CopyForm = 'curl' | 'fetch' | 'urlsession';

/**
 * A request's parts as a copy writes them, each already as the window shows it: hidden where the person keeps real
 * values hidden, as sent where they chose to see them.
 */
export type Sent = {
  method: string;
  url: string;
  headers: { name: string; value: string }[];
  body?: string;
};

/** The controls that copy a request, each by the form it asks for. */
export const copyControls = (copy: (id: number, form: CopyForm, real?: boolean) => unknown) => ({
  networkCurl: (m: ViewerControl<'networkCurl'>) => copy(m.id, 'curl', m.real),
  networkFetch: (m: ViewerControl<'networkFetch'>) => copy(m.id, 'fetch', m.real),
  networkUrlSession: (m: ViewerControl<'networkUrlSession'>) => copy(m.id, 'urlsession', m.real),
});

/** A word of a shell, whatever it holds. */
const shell = (s: string) => `'${s.replaceAll("'", "'\\''")}'`;

const SWIFT_ESCAPES: Record<string, string> = {
  '\\': '\\\\',
  '"': '\\"',
  '\n': '\\n',
  '\r': '\\r',
  '\t': '\\t',
};

/** A string as Swift writes it: a control character, which it cannot hold as it is, by its code. */
const swift = (s: string) =>
  `"${Array.from(s)
    .map(
      (c) =>
        SWIFT_ESCAPES[c] ??
        (c < ' ' || c === '\u007f' ? `\\u{${c.charCodeAt(0).toString(16)}}` : c),
    )
    .join('')}"`;

const curl = (r: Sent) =>
  [
    `curl -X ${r.method} ${shell(r.url)}`,
    ...r.headers.map((h) => `-H ${shell(`${h.name}: ${h.value}`)}`),
    ...(r.body === undefined ? [] : [`--data-raw ${shell(r.body)}`]),
  ].join(' ');

/** JSON's strings are JavaScript's, so its text is the call's: each header once, as a request's are kept by name. */
const fetchOf = (r: Sent) => {
  const init = {
    method: r.method,
    ...(r.headers.length > 0 && {
      headers: Object.fromEntries(r.headers.map((h) => [h.name, h.value])),
    }),
    ...(r.body !== undefined && { body: r.body }),
  };
  return `await fetch(${JSON.stringify(r.url)}, ${JSON.stringify(init, null, 2)});`;
};

const urlSession = (r: Sent) =>
  [
    `var request = URLRequest(url: URL(string: ${swift(r.url)})!)`,
    `request.httpMethod = ${swift(r.method)}`,
    ...r.headers.map(
      (h) => `request.setValue(${swift(h.value)}, forHTTPHeaderField: ${swift(h.name)})`,
    ),
    ...(r.body === undefined ? [] : [`request.httpBody = Data(${swift(r.body)}.utf8)`]),
    'let (data, response) = try await URLSession.shared.data(for: request)',
  ].join('\n');

const FORMS: Record<CopyForm, (r: Sent) => string> = {
  curl,
  fetch: fetchOf,
  urlsession: urlSession,
};

/** A request as code that sends it again, in the form asked: the same parts in each. */
export const copyAs = (form: CopyForm, r: Sent) => FORMS[form](r);
