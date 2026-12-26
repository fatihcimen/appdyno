import { createHash } from 'node:crypto';
import { open, rm } from 'node:fs/promises';
import { DeviceError } from '@appdyno/protocol';
import { callSignal, cancelled } from './call.js';

/** Why a download came to nothing, as fetch says in its cause: offline, a proxy that refuses or holds it, a file gone. */
function offline(e: unknown, url: string) {
  const why = e instanceof Error && e.cause instanceof Error ? e.cause : e;
  const said = why instanceof Error ? why.message : String(why);
  return new DeviceError('OFFLINE', `download failed (${said}): ${url}`);
}

/** A file from the network, whole, or a refusal that says why none came. */
export async function download(url: string, timeoutMs: number) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  } catch (e) {
    throw offline(e, url);
  }
}

/** A file from the network that is the one `sha256` names: one whose hash differs is refused, and never used. */
export async function downloadPinned(url: string, sha256: string, timeoutMs: number) {
  const data = await download(url, timeoutMs);
  const sha = createHash('sha256').update(data).digest('hex');
  if (sha !== sha256) throw new DeviceError('POLICY_DENIED', `sha256 mismatch for ${url}: ${sha}`);
  return data;
}

/**
 * What a large download must be: the sha256 pinned, and the sha1 its own repository lists, where it lists one; or that
 * sha1 alone, for a file chosen from a list read over HTTPS at the time, which gives no other.
 */
export type Pin = { sha256: string; sha1?: string } | { sha256?: undefined; sha1: string };

/**
 * A file too large to hold, written to `file` as it comes and hashed on the way: one whose hashes differ from `pin` is
 * deleted and refused, as is one cut short. Given no byte for `stallMs` it is given up, however long it has run, and the
 * client's cancel ends it. `progress` hears the bytes so far.
 */
export async function downloadPinnedTo(
  url: string,
  pin: Pin,
  file: string,
  { stallMs = 60_000, progress }: { stallMs?: number; progress?: (bytes: number) => void } = {},
) {
  const stall = new AbortController();
  let timer = setTimeout(() => stall.abort(), stallMs);
  const client = callSignal();
  const signal = client ? AbortSignal.any([stall.signal, client]) : stall.signal;
  const sha256 = createHash('sha256');
  const sha1 = createHash('sha1');
  let bytes = 0;
  const out = await open(file, 'w');
  try {
    const res = await fetch(url, { signal });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    for await (const chunk of res.body as AsyncIterable<Uint8Array>) {
      clearTimeout(timer);
      timer = setTimeout(() => stall.abort(), stallMs);
      sha256.update(chunk);
      sha1.update(chunk);
      await out.write(chunk);
      bytes += chunk.length;
      progress?.(bytes);
    }
  } catch (e) {
    await rm(file, { force: true });
    if (client?.aborted) throw cancelled('the download');
    throw offline(stall.signal.aborted ? new Error(`no byte came for ${stallMs} ms`) : e, url);
  } finally {
    clearTimeout(timer);
    await out.close();
  }
  const got = { sha256: sha256.digest('hex'), sha1: sha1.digest('hex') };
  const differs = (['sha256', 'sha1'] as const).find((k) => pin[k] && pin[k] !== got[k]);
  if (differs) {
    await rm(file, { force: true });
    throw new DeviceError('POLICY_DENIED', `${differs} mismatch for ${url}: ${got[differs]}`);
  }
  return bytes;
}
