import type { IncomingMessage } from 'node:http';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { Folder, must, type NetworkEntry, type Side } from '@appdyno/core';
import { approveResend } from './approval.js';
import { line } from './network-answer.js';
import { wayOf, type Capture } from './network-capture.js';
import { edited, editsOf } from './network-edit.js';
import type { Policy } from './policy.js';
import { guardedLookup, isLoopback, serverName } from './proxy/reach.js';
import { HOP } from './proxy/wire.js';
import type { Session } from './session.js';
import { reply, ToolError } from './tool.js';

/** How long a request sent again waits for its answer, at the most. */
const SEND_MS = 30_000;
/** Methods that change nothing on a server, by HTTP's word: sent again with nothing asked. */
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

const SEND_HINT =
  'capture_network read lists the requests, each by its id; start with bodies: true keeps them whole';

/** Headers as a request goes from here: none of one hop, no host and no length, which the request sets for itself. */
const sentHeaders = (
  h: Record<string, string>,
  body: Buffer | undefined,
): Record<string, string> => ({
  ...Object.fromEntries(
    Object.entries(h).filter(([k]) => !HOP.test(k) && !/^(host|content-length)$/i.test(k)),
  ),
  ...(body && { 'Content-Length': String(body.length) }),
});

/** The answer whole, its body read to the end. */
const answerOf = (res: IncomingMessage) =>
  new Promise<{ res: IncomingMessage; body: Buffer }>((resolve, reject) => {
    const parts: Buffer[] = [];
    res.on('data', (c: Buffer) => parts.push(c));
    res.on('end', () => resolve({ res, body: Buffer.concat(parts) }));
    res.on('error', reject);
  });

/**
 * A request sent from this Mac: no redirect followed, a server's certificate checked, and a name that leads to this
 * Mac's own loopback refused where the device's own loopback is not this Mac's.
 */
function sendFrom(
  url: URL,
  o: { method: string; headers: Record<string, string>; body?: Buffer | undefined; mine: boolean },
) {
  const https = url.protocol === 'https:';
  return new Promise<{ res: IncomingMessage; body: Buffer }>((resolve, reject) => {
    const host = url.hostname.replace(/^\[(.*)\]$/, '$1');
    const r = (https ? httpsRequest : httpRequest)({
      host,
      port: url.port || (https ? 443 : 80),
      path: `${url.pathname}${url.search}`,
      method: o.method,
      headers: o.headers,
      timeout: SEND_MS,
      ...(!o.mine && { lookup: guardedLookup() }),
      ...(https && { servername: serverName(host) }),
    });
    r.on('response', (res) => void answerOf(res).then(resolve, reject));
    r.on('timeout', () => r.destroy(new Error(`no answer in ${SEND_MS / 1000} s`)));
    r.on('error', reject);
    r.end(o.body);
  });
}

/**
 * The captured request of that id sent again, from this Mac and never from the device, changed by `words`: its
 * headers and body as the capture kept them, credentials too, so that an agent edits it with no real value in hand. A
 * method that may change what a server holds asks the person first. What came back is a row of the capture of its own,
 * `resent`, and the answer, cleaned, says it went from this Mac.
 */
export async function sendAgain(
  s: Session,
  policy: Policy,
  c: Capture | undefined,
  { id, edit: words }: { id?: number | undefined; edit?: string[] | undefined },
  clean: (text: string) => string,
) {
  if (id === undefined)
    throw new ToolError('send needs id: a request of the capture', 'INVALID_ARGUMENT', SEND_HINT);
  const way = wayOf(s, c);
  const dir = c?.handle?.dir;
  if (!c?.handle || !way?.detail || typeof dir !== 'string')
    throw new ToolError(
      "a request is sent again from what a capture by the probe or appdyno's proxy kept of it, and neither captures here",
      'NOT_FOUND',
    );
  const e = (await way.read(c.handle, true)).entries.find((x) => x.id === id);
  if (!e?.url || !/^https?:\/\//i.test(e.url))
    throw new ToolError(`no request ${id} to send again`, 'NOT_FOUND', SEND_HINT);
  if (e.inFlight)
    throw new ToolError(
      `request ${id} has not ended: what it sent is kept when it does`,
      'INVALID_ARGUMENT',
    );
  const d = await way.detail(c.handle, id);
  if (!d)
    throw new ToolError(
      `request ${id}'s headers and body were not kept`,
      'INVALID_ARGUMENT',
      SEND_HINT,
    );
  const edits = editsOf(policy, words);
  if (edits.fail || edits.status !== undefined)
    throw new ToolError(
      "fail= and status= are a held request's: send makes a request anew",
      'INVALID_ARGUMENT',
    );
  const size = d.requestBodySize ?? 0;
  const whole = d.requestBody !== undefined && Buffer.byteLength(d.requestBody) >= size;
  if (size > 0 && !whole && edits.body === undefined)
    throw new ToolError(
      `request ${id}'s body was not kept whole (${size} B, not text or over 64 kB): give it with body=`,
      'INVALID_ARGUMENT',
    );
  const made = edited(
    {
      method: e.method ?? 'GET',
      url: e.url,
      headers: d.requestHeaders,
      ...(whole && { body: d.requestBody }),
      size,
    },
    edits,
  );
  const method = (made.method ?? 'GET').toUpperCase();
  const url = new URL(made.url ?? e.url);
  // a simulator's loopback is this Mac's: any other device's own address is none of this Mac's
  const mine = s.device.network?.sharesMacNetwork === true;
  if (!mine && isLoopback(url.hostname))
    throw new ToolError(
      `${url.hostname} is the device's own address, which a request sent from this Mac does not reach`,
      'UNSUPPORTED',
    );
  if (!SAFE.has(method))
    await approveResend(policy, s, method, { real: url.href, shown: clean(url.href) });
  const body = made.body === undefined ? undefined : Buffer.from(made.body);
  const headers = sentHeaders(made.headers, body);
  const started = Date.now();
  const sent = await sendFrom(url, { method, headers, body, mine }).catch(
    (x: unknown) => x as Error,
  );
  const ms = Date.now() - started;
  // a row of its own, with no number of the app's: its own entry, after what the capture held
  const folder = new Folder(dir, `${process.pid}-${started}`);
  const type = Object.entries(headers).find(([k]) => /^content-type$/i.test(k))?.[1];
  const request: Side = { headers, type, body, size: body?.length ?? 0 };
  const answered = !(sent instanceof Error);
  const answer: Side & { encoding?: string | undefined } = answered
    ? {
        headers: Object.fromEntries(
          Object.entries(sent.res.headers).map(([k, v]) => [k, String(v)]),
        ),
        type: sent.res.headers['content-type'],
        encoding: sent.res.headers['content-encoding'],
        body: sent.body,
        size: sent.body.length,
      }
    : { headers: {}, size: 0 };
  const detail = c.bodies ? folder.keep(request, answer) : undefined;
  folder.line({
    at: Date.now(),
    method,
    url: url.href,
    status: answered ? (sent.res.statusCode ?? 0) : 0,
    ms,
    bytes: answer.size,
    how: 'resent',
    again: id,
    ...(!answered && { error: sent.message }),
    ...(detail && { detail }),
  });
  const now: NetworkEntry | undefined = (await way.read(c.handle, true)).entries
    .filter((x) => x.how === 'resent' && x.again === id)
    .at(-1);
  const cookie = Object.keys(made.headers).some((k) => /^cookie$/i.test(k));
  const t = [
    `sent again from this Mac, not the device: ${clean(line(must(now, 'its row'), true))}`,
    ...(cookie
      ? []
      : [
          "it carries no Cookie header: one the device's cookie store adds as it sends is not kept",
        ]),
  ].join('\n');
  return reply(t, { done: t, entries: now ? [{ ...now, url: clean(now.url ?? '') }] : [] });
}
