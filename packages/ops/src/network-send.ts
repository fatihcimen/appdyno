import type { IncomingMessage } from 'node:http';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { Folder, must, type NetworkEntry, type NetworkHandle, type Side } from '@appdyno/core';
import { approveSend, URLS_AHEAD } from './approval.js';
import { line } from './network-line.js';
import { wayOf, type Capture } from './network-capture.js';
import { EDIT_FORMS, edited, editsOf, noneHidden, type Edits } from './network-edit.js';
import { packedBy, sentBody } from './network-kept.js';
import type { Policy } from './policy.js';
import { fromMac, guardedLookup, isLoopback, serverName } from './proxy/reach.js';
import { HOP, isPseudo } from './proxy/wire.js';
import type { Session } from './session.js';
import { reply, ToolError } from './tool.js';

/** How long a request sent again waits for its answer, at the most, and how much of one is held: the rest is counted. */
const SEND_MS = 30_000;
/** How many this process has sent: each keeps what came in a file of its own, sent in one millisecond or not. */
let sends = 0;
/** When the last of them ended: no two are said to end at one time, which is what tells a request's row from another's. */
let ended = 0;
const MOST_HELD = 4 * 1024 * 1024;
/** Methods that change nothing on a server, by HTTP's word: sent again with nothing asked. */
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

const SEND_HINT =
  'capture_network read lists the requests, each by its id; capture_network start with bodies: true keeps them whole';

/** The addresses a refusal of a new request names, of those the capture has seen: the latest. */
const SEEN_NAMED = 5;

/** A request's scheme, host and port: `http://` to a host seen by `https://` is another server, on another port. */
const originOf = (e: NetworkEntry) =>
  e.url && URL.canParse(e.url) ? new URL(e.url).origin : undefined;

/** Headers as a request goes from here: none of one hop, no host and no length, which the request sets for itself. */
const sentHeaders = (
  h: Record<string, string>,
  body: Buffer | undefined,
): Record<string, string> => ({
  ...Object.fromEntries(
    Object.entries(h).filter(
      ([k]) => !HOP.test(k) && !isPseudo(k) && !/^(host|content-length)$/i.test(k),
    ),
  ),
  ...(body && { 'Content-Length': String(body.length) }),
});

/** An answer: what is held of its body, the bytes that came, and whether it had not ended when its time was up. */
type Answer = { res: IncomingMessage; body: Buffer; size: number; open?: true };

/** An answer read to its end, or to what came of it `by` its time, as one that streams never ends. */
const answerOf = (res: IncomingMessage, by: Promise<void>) =>
  new Promise<Answer>((resolve, reject) => {
    const parts: Buffer[] = [];
    let [held, size] = [0, 0];
    const answer = () => ({ res, body: Buffer.concat(parts), size });
    res.on('data', (c: Buffer) => {
      size += c.length;
      if (held >= MOST_HELD) return;
      const part = c.subarray(0, MOST_HELD - held);
      held += part.length;
      parts.push(part);
    });
    res.on('end', () => resolve(answer()));
    res.on('error', reject);
    void by.then(() => {
      resolve({ ...answer(), open: true });
      res.destroy();
    });
  });

/**
 * A request sent from this Mac: no redirect followed, a server's certificate checked against this Mac's CAs whatever
 * the environment says, and a name that leads to this Mac's own loopback refused where the device's own loopback is not
 * this Mac's. An emulator's app reaches a server of this Mac at an address that is none here: it is dialled where it
 * stands, and named in the request as the app names it.
 */
function sendFrom(
  url: URL,
  o: {
    method: string;
    headers: Record<string, string>;
    body?: Buffer | undefined;
    mine: boolean;
    emulator: boolean;
  },
) {
  const https = url.protocol === 'https:';
  let timer: NodeJS.Timeout | undefined;
  return new Promise<Answer>((resolve, reject) => {
    const host = url.hostname.replace(/^\[(.*)\]$/, '$1');
    const r = (https ? httpsRequest : httpRequest)({
      host: fromMac(host, o.emulator),
      port: url.port || (https ? 443 : 80),
      path: `${url.pathname}${url.search}`,
      method: o.method,
      headers: { Host: url.host, ...o.headers },
      ...(!o.mine && { lookup: guardedLookup() }),
      ...(https && { servername: serverName(host), rejectUnauthorized: true }),
    });
    let answering = false;
    // of the whole of it: one of a quiet connection alone starts anew with each byte of a stream
    const by = new Promise<void>((up) => {
      timer = setTimeout(() => {
        up();
        if (!answering) r.destroy(new Error(`no answer in ${SEND_MS / 1000} s`));
      }, SEND_MS);
    });
    r.on('response', (res) => {
      answering = true;
      void answerOf(res, by).then(resolve, reject);
    });
    r.on('error', reject);
    r.end(o.body);
  }).finally(() => clearTimeout(timer));
}

/** What goes from this Mac: a method, an address, headers, and a body's text where it has one. */
type Made = { method: string; url: string; headers: Record<string, string>; body?: string };
type Way = NonNullable<ReturnType<typeof wayOf>>;

/** Edits that make a request: what only a held one takes is refused. */
const notHeld = (edits: Edits) => {
  if (edits.fail || edits.status !== undefined)
    throw new ToolError(
      "fail= and status= are a held request's: send makes a request anew",
      'INVALID_ARGUMENT',
    );
  return edits;
};

/**
 * The captured request of that id, changed by `words`: its headers and body as the capture kept them, credentials too,
 * so that an agent edits it with no real value in hand.
 */
async function keptRequest(
  policy: Policy,
  { way, handle, entries }: { way: Way; handle: NetworkHandle; entries: NetworkEntry[] },
  id: number,
  words: string[] | undefined,
): Promise<Made> {
  const e = entries.find((x) => x.id === id);
  if (!e?.url || !/^https?:\/\//i.test(e.url))
    throw new ToolError(`no request ${id} to send again`, 'NOT_FOUND', SEND_HINT);
  if (e.inFlight)
    throw new ToolError(
      `request ${id} has not ended: what it sent is kept when it does`,
      'INVALID_ARGUMENT',
    );
  const d = await way.detail?.(handle, id);
  if (!d)
    throw new ToolError(
      `request ${id}'s headers and body were not kept`,
      'INVALID_ARGUMENT',
      SEND_HINT,
    );
  const edits = notHeld(editsOf(policy, words));
  const size = d.requestBodySize ?? 0;
  const body = sentBody(d);
  const packed = packedBy(d);
  const part = d.unsaid?.includes('request');
  if ((size > 0 || part) && body === undefined && edits.body === undefined)
    throw new ToolError(
      packed
        ? `request ${id}'s body was sent as ${packed} (${size} B), and is not kept as it was: give it with body=`
        : `request ${id}'s body was not kept whole (${part ? 'it stated no length, and was not read to its end' : `${size} B: over 4 MB, no text, or come once the capture was full`}): give it with body=`,
      'INVALID_ARGUMENT',
    );
  const made = edited(
    {
      method: e.method ?? 'GET',
      url: e.url,
      headers: d.requestHeaders,
      ...(body !== undefined && { body }),
      size,
    },
    edits,
  );
  return { ...made, method: made.method ?? 'GET', url: made.url ?? e.url };
}

/**
 * A request made anew of `words` alone: `url=` its address, GET unless `method=` says, or POST with a body, and only the
 * headers given. Its scheme, host and port are those of a request the app made in this capture, or the person allowed
 * its address ahead: else this Mac would be an agent's client for any address. `url=` is the address only here: with an
 * id it is a value of a JSON body.
 */
function newRequest(
  policy: Policy,
  entries: NetworkEntry[],
  words: string[],
  clean: (text: string) => string,
): Made {
  const href = noneHidden(words.findLast((w) => w.startsWith('url='))?.slice(4) ?? '');
  const url = URL.canParse(href) ? new URL(href) : undefined;
  if (!url || !/^https?:$/.test(url.protocol))
    throw new ToolError(
      `url is an address by http:// or https://: ${clean(href)}`,
      'INVALID_ARGUMENT',
      `an edit is ${EDIT_FORMS}`,
    );
  const edits = notHeld(
    editsOf(
      policy,
      words.filter((w) => !w.startsWith('url=')),
    ),
  );
  const made = edited(
    { method: edits.body === undefined ? 'GET' : 'POST', url: url.href, headers: {}, size: 0 },
    edits,
  );
  const to = new URL(made.url ?? url.href);
  // the app's own requests: one sent from this Mac reached a host only as this rule let it
  const seen = new Set(entries.flatMap((e) => (e.how === 'resent' ? [] : (originOf(e) ?? []))));
  if (!seen.has(to.origin) && !policy.urls?.test(to.href))
    throw new ToolError(
      clean(
        `${to.origin} is no address this capture has seen${seen.size > 0 ? ` (it has seen ${[...seen].slice(-SEEN_NAMED).join(', ')})` : ''}, nor one this server allows`,
      ),
      'POLICY_DENIED',
      URLS_AHEAD,
    );
  return { ...made, method: made.method ?? 'GET', url: to.href };
}

/**
 * The captured request of that id sent again, or with no id a new one of `edit`'s words, from this Mac and never from
 * the device. A method that may change what a server holds asks the person first. What came back is a row of the
 * capture of its own, `resent`, and the answer, cleaned, says it went from this Mac.
 */
export async function sendAgain(
  s: Session,
  policy: Policy,
  c: Capture | undefined,
  { id, edit: words }: { id?: number | undefined; edit?: string[] | undefined },
  clean: (text: string) => string,
) {
  if (id === undefined && !words?.some((w) => w.startsWith('url=')))
    throw new ToolError(
      'send needs id, a request of the capture, or url= in edit, for a new one',
      'INVALID_ARGUMENT',
      SEND_HINT,
    );
  const way = wayOf(s, c);
  const dir = c?.handle?.dir;
  if (!c?.handle || !way?.detail || typeof dir !== 'string')
    throw new ToolError(
      id === undefined
        ? "a new request is sent while a capture by the probe or appdyno's proxy runs, as what came back is a row of it, and neither captures here"
        : "a request is sent again from what a capture by the probe or appdyno's proxy kept of it, and neither captures here",
      'NOT_FOUND',
    );
  const { entries } = await way.read(c.handle, true);
  const made =
    id === undefined
      ? newRequest(policy, entries, words ?? [], clean)
      : await keptRequest(policy, { way, handle: c.handle, entries }, id, words);
  const method = made.method.toUpperCase();
  const url = new URL(made.url);
  // a simulator's loopback is this Mac's: any other device's own address is none of this Mac's
  const mine = s.device.network?.sharesMacNetwork === true;
  if (!mine && isLoopback(url.hostname))
    throw new ToolError(
      `${url.hostname} is the device's own address, which a request sent from this Mac does not reach`,
      'UNSUPPORTED',
    );
  if (!SAFE.has(method)) {
    const address = { real: url.href, shown: clean(url.href) };
    await approveSend(policy, s, method, address, id !== undefined);
  }
  const body = made.body === undefined ? undefined : Buffer.from(made.body);
  const headers = sentHeaders(made.headers, body);
  const started = Date.now();
  const emulator = s.device.virtual && !mine;
  const sent = await sendFrom(url, { method, headers, body, mine, emulator }).catch(
    (x: unknown) => x as Error,
  );
  const ms = Date.now() - started;
  // a row of its own, with no number of the app's: its own entry, after what the capture held
  const folder = new Folder(dir, `${process.pid}-${started}-${++sends}`);
  const type = Object.entries(headers).find(([k]) => /^content-type$/i.test(k))?.[1];
  const request: Side = { headers, type, body, size: body?.length ?? 0 };
  const answered = !(sent instanceof Error);
  const answer: Side & { encoding?: string | undefined } = answered
    ? {
        headers: Object.fromEntries(
          // cookies alone come as several: put together as a capture's are, which tells one from the next
          Object.entries(sent.res.headers).map(([k, v]) => [k, [v].flat().join(', ')]),
        ),
        type: sent.res.headers['content-type'],
        encoding: sent.res.headers['content-encoding'],
        body: sent.body,
        size: sent.size,
      }
    : { headers: {}, size: 0 };
  const detail = c.bodies ? folder.keep(request, answer) : undefined;
  ended = Math.max(Date.now(), ended + 1);
  const row = {
    at: ended,
    method,
    url: url.href,
    status: answered ? (sent.res.statusCode ?? 0) : 0,
    ms,
    bytes: answer.size,
    how: 'resent',
    ...(id !== undefined && { again: id }),
    ...(!answered && { error: sent.message }),
    ...(detail && { detail }),
  };
  folder.line(row);
  // by all its line says of it: another sent at the same time may have written its own since
  const at = new Date(row.at).toISOString();
  const now: NetworkEntry | undefined = (await way.read(c.handle, true)).entries.findLast(
    (x) =>
      x.how === 'resent' && x.again === id && x.at === at && x.url === row.url && x.ms === row.ms,
  );
  const cookie = Object.keys(made.headers).some((k) => /^cookie$/i.test(k));
  const t = [
    `${id === undefined ? 'sent' : 'sent again'} from this Mac, not the device: ${clean(line(must(now, 'its row'), true))}`,
    ...(cookie || id === undefined
      ? []
      : [
          "it carries no Cookie header: one the device's cookie store adds as it sends is not kept",
        ]),
    ...(answered && sent.open
      ? [`its answer had not ended in ${SEND_MS / 1000} s: what came by then is kept`]
      : []),
  ].join('\n');
  return reply(t, { done: t, entries: now ? [{ ...now, url: clean(now.url ?? '') }] : [] });
}
