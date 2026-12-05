import type { IncomingMessage, ServerResponse } from 'node:http';
import { constants, type ServerHttp2Stream } from 'node:http2';
import { sleep, type NetworkFail } from '@appdyno/core';

/** What the app is told and the log says of each way a rule fails a request here, on the proxy's own connection. */
export const FAILED: Record<NetworkFail, string> = {
  offline: 'closed with no answer, as with no network',
  timeout: 'held with no answer until the app gave up',
  reset: 'the connection was reset',
  dns: 'answered 502 by the proxy: no such host',
  tls: 'the connection was reset: its TLS was already past',
  stall: 'its headers, then nothing until the app gave up',
  cut: 'its body cut half way, then the connection closed',
};

/** A failure held open ends here at the latest, where the app never gives up. */
export const HOLD_MS = 600_000;

/** Headers that speak of one hop: neither passed on nor kept. */
export const HOP =
  /^(connection|keep-alive|proxy-connection|proxy-authorization|proxy-authenticate|te|trailer|transfer-encoding|upgrade)$/i;

/**
 * Headers as they came, in their own case, without those of one hop; a name given twice once, its values joined, a
 * cookie's by `; `, as HTTP/2 may send each cookie as a header of its own.
 */
export function headersOf(raw: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const [name, value] = [String(raw[i]), String(raw[i + 1])];
    if (HOP.test(name)) continue;
    const had = Object.keys(out).find((k) => k.toLowerCase() === name.toLowerCase()) ?? name;
    const between = /^cookie$/i.test(name) ? '; ' : ', ';
    out[had] = out[had] === undefined ? value : `${out[had]}${between}${value}`;
  }
  return out;
}

/** Headers as they came, in pairs in one list, without those of one hop: a name given twice stays twice. */
export function wireOf(raw: string[]) {
  const out: string[] = [];
  for (let i = 0; i + 1 < raw.length; i += 2)
    if (!HOP.test(String(raw[i]))) out.push(String(raw[i]), String(raw[i + 1]));
  return out;
}

export const valueOf = (h: Record<string, string>, name: string) =>
  Object.entries(h).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];

/**
 * A server's answer as the proxy reads one, whichever protocol brought it: its status and headers, its body in parts,
 * and its trailers, there once the body has ended.
 */
export type ServerAnswer = Pick<
  IncomingMessage,
  'statusCode' | 'rawHeaders' | 'headers' | 'rawTrailers'
> &
  AsyncIterable<Buffer> & { destroy(): unknown };

/** The HTTP/2 stream a request came on; none for one that came on a connection read as HTTP/1.1. */
export const streamOf = (res: ServerResponse) =>
  (res as unknown as { stream?: ServerHttp2Stream }).stream;

/** Whether the app's side of a request has gone: its connection, or on HTTP/2 its stream alone. */
export const goneOn = (res: ServerResponse) => streamOf(res)?.destroyed ?? res.destroyed;

/**
 * The app's side of a request closed with nothing more said: its connection, or on HTTP/2 its stream alone, cancelled,
 * so that the connection's other requests go on.
 */
export function closeOn(res: ServerResponse) {
  const stream = streamOf(res);
  if (stream) stream.close(constants.NGHTTP2_CANCEL);
  else res.socket?.destroy();
}

/** Waits until `ms` from now, or until the app's side has closed. */
export const heldUntil = (gone: { once(e: 'close', f: () => void): unknown }, ms: number) =>
  Promise.race([sleep(ms), new Promise<void>((r) => gone.once('close', () => r()))]);
