import type { ViewerControl } from '@appdyno/core';
import { isPseudo } from '@appdyno/ops';

/** The forms a person copies a request in, to make it again: for a shell, a web page, an app of either kind, a script. */
export type CopyForm = 'curl' | 'fetch' | 'urlsession' | 'kotlin' | 'python';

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
  networkKotlin: (m: ViewerControl<'networkKotlin'>) => copy(m.id, 'kotlin', m.real),
  networkPython: (m: ViewerControl<'networkPython'>) => copy(m.id, 'python', m.real),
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

/** The header by which a client asks for an answer packed. */
const ASKS_PACKED = /^accept-encoding$/i;

/** cURL opens a packed answer only where its own option asked for one. */
const curl = (r: Sent) =>
  [
    `curl -X ${r.method} ${shell(r.url)}`,
    ...r.headers
      .filter((h) => !ASKS_PACKED.test(h.name))
      .map((h) => `-H ${shell(`${h.name}: ${h.value}`)}`),
    ...(r.headers.some((h) => ASKS_PACKED.test(h.name)) ? ['--compressed'] : []),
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

/** What JSON writes that Kotlin reads otherwise: a `$`, which begins a name there, and a form feed, which has no letter. */
const KOTLIN_ESCAPES: Record<string, string> = { $: '\\$', '\\f': '\\u000c' };

/** A string as Kotlin writes it: an escape of JSON's taken whole, as the `f` after an escaped backslash is a letter. */
const kotlin = (s: string) =>
  JSON.stringify(s).replaceAll(/\\.|\$/g, (c) => KOTLIN_ESCAPES[c] ?? c);

/** What OkHttp's builder asks a body of, and what it takes none with. */
const NEEDS_BODY = /^(?:POST|PUT|PATCH|PROPPATCH|REPORT)$/;
const NO_BODY = /^(?:GET|HEAD)$/;

const okhttp = (r: Sent) => {
  const body = NO_BODY.test(r.method)
    ? undefined
    : (r.body ?? (NEEDS_BODY.test(r.method) ? '' : undefined));
  const left = r.body !== undefined && body === undefined;
  const takes = body === undefined ? 'null' : `${kotlin(body)}.toRequestBody()`;
  return [
    'import okhttp3.OkHttpClient',
    'import okhttp3.Request',
    ...(body === undefined ? [] : ['import okhttp3.RequestBody.Companion.toRequestBody']),
    '',
    'val request = Request.Builder()',
    `    .url(${kotlin(r.url)})`,
    ...r.headers.map((h) => `    .addHeader(${kotlin(h.name)}, ${kotlin(h.value)})`),
    // a GET is what a builder makes by itself
    ...(r.method === 'GET' && !left
      ? []
      : [
          `    .method(${kotlin(r.method)}, ${takes})${left ? ` // the body is left out: OkHttp sends none with ${r.method}` : ''}`,
        ]),
    '    .build()',
    'OkHttpClient().newCall(request).execute().use { println("${it.code} ${it.body?.string()}") }',
  ].join('\n');
};

/** JSON's strings are Python's too. */
const python = (r: Sent) =>
  [
    'import requests',
    '',
    'response = requests.request(',
    `    ${JSON.stringify(r.method)},`,
    `    ${JSON.stringify(r.url)},`,
    ...(r.headers.length === 0
      ? []
      : [
          '    headers={',
          ...r.headers.map((h) => `        ${JSON.stringify(h.name)}: ${JSON.stringify(h.value)},`),
          '    },',
        ]),
    ...(r.body === undefined ? [] : [`    data=${JSON.stringify(r.body)}.encode(),`]),
    ')',
    'print(response.status_code, response.text)',
  ].join('\n');

const FORMS: Record<CopyForm, (r: Sent) => string> = {
  curl,
  fetch: fetchOf,
  urlsession: urlSession,
  kotlin: okhttp,
  python,
};

/** What opens by itself only an answer whose packing it asked for by itself: named here, what came would print as bytes. */
const ASKS_ITSELF: ReadonlySet<CopyForm> = new Set(['kotlin', 'python']);

/** A request as code that sends it again, in the form asked: the same parts in each, and no name that is no header. */
export const copyAs = (form: CopyForm, r: Sent) => {
  const headers = r.headers.filter(
    ({ name }) => !isPseudo(name) && !(ASKS_ITSELF.has(form) && ASKS_PACKED.test(name)),
  );
  return FORMS[form]({ ...r, headers });
};
