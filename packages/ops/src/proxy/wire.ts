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

/** Headers as they came, in their own case, without those of one hop; a name given twice once, its values joined. */
export function headersOf(raw: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const [name, value] = [String(raw[i]), String(raw[i + 1])];
    if (HOP.test(name)) continue;
    const had = Object.keys(out).find((k) => k.toLowerCase() === name.toLowerCase()) ?? name;
    out[had] = out[had] === undefined ? value : `${out[had]}, ${value}`;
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

/** Waits until `ms` from now, or until the app's side has closed. */
export const heldUntil = (gone: { once(e: 'close', f: () => void): unknown }, ms: number) =>
  Promise.race([sleep(ms), new Promise<void>((r) => gone.once('close', () => r()))]);
