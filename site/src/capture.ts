import { repoFile } from './repo.ts';

/**
 * The sample capture the repository keeps, as the home page shows it: a shop whose checkout failed twice and then
 * worked. The guide to the network reads the same file, so what a visitor tries here they can try there.
 */

type Entry = {
  startedDateTime: string;
  time: number;
  request: { method: string; url: string; postData?: { text: string } };
  response: { status: number; content: { text?: string } };
};

export type Call = {
  method: string;
  url: string;
  host: string;
  path: string;
  /** 0 where no answer came. */
  status: number;
  /** When it went out, in ms from the first, and how long it took. */
  at: number;
  ms: number;
  sent: string;
  got: string;
  /** What the page's filters keep it for. */
  is: ('bad' | 'slow' | 'checkout')[];
};

const entries: Entry[] = JSON.parse(repoFile('packages/testing/src/fixtures/shop.har')).log.entries;
const first = Date.parse(entries[0]?.startedDateTime ?? '');

export const CAPTURE: Call[] = entries.map(({ startedDateTime, time, request, response }) => {
  const { host, pathname, search } = new URL(request.url);
  const { status } = response;
  return {
    method: request.method,
    url: request.url,
    host,
    path: pathname + search,
    status,
    at: Date.parse(startedDateTime) - first,
    ms: time,
    sent: request.postData?.text ?? '',
    got: response.content.text ?? '',
    is: [
      ...(status === 0 || status >= 400 ? (['bad'] as const) : []),
      ...(time > 500 ? (['slow'] as const) : []),
      ...(pathname.endsWith('/checkout') ? (['checkout'] as const) : []),
    ],
  };
});

/** From the first request to the last answer, in ms. */
export const span = Math.max(...CAPTURE.map((call) => call.at + call.ms));

const checkout = (status: number) => {
  const call = CAPTURE.find((c) => c.is.includes('checkout') && c.status === status);
  if (!call) throw new Error(`the sample capture has no checkout that came to ${status}`);
  return call;
};
export const FAILED = checkout(500);
export const WORKED = checkout(201);

/** What one answer's JSON has that the other's has not, or has otherwise: the key, then each one's value as JSON. */
export const differOf = (failed: Call, worked: Call) => {
  const [a, b] = [failed, worked].map((call) => JSON.parse(call.got) as Record<string, unknown>);
  return [...new Set([...Object.keys(b ?? {}), ...Object.keys(a ?? {})])]
    .filter((key) => JSON.stringify(a?.[key]) !== JSON.stringify(b?.[key]))
    .map((key) => [key, JSON.stringify(b?.[key]), JSON.stringify(a?.[key])] as const);
};

/** A request as code: what Copy Request gives, each by its language's own way of sending one. */
export const copiesOf = ({ method, url, sent }: Call): [string, string][] => {
  const quoted = JSON.stringify(sent);
  const json = 'application/json';
  return [
    ['cURL', `curl -X ${method} '${url}' \\\n  -H 'Content-Type: ${json}' \\\n  -d '${sent}'`],
    [
      'fetch',
      `await fetch('${url}', {\n  method: '${method}',\n  headers: { 'Content-Type': '${json}' },\n  body: '${sent}',\n});`,
    ],
    [
      'URLSession',
      `var request = URLRequest(url: URL(string: "${url}")!)\nrequest.httpMethod = "${method}"\nrequest.setValue("${json}", forHTTPHeaderField: "Content-Type")\nrequest.httpBody = Data(${quoted}.utf8)\nlet (data, _) = try await URLSession.shared.data(for: request)`,
    ],
    [
      'Kotlin',
      `val body = ${quoted}\n  .toRequestBody("${json}".toMediaType())\nval request = Request.Builder()\n  .url("${url}")\n  .post(body)\n  .build()\nval response = OkHttpClient().newCall(request).execute()`,
    ],
    [
      'Python',
      `import requests\n\nresponse = requests.post(\n    "${url}",\n    headers={"Content-Type": "${json}"},\n    data='${sent}',\n)`,
    ],
  ];
};
