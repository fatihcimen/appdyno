import type { IncomingMessage, ServerResponse } from 'node:http';
import type { NetworkFail, NetworkRule } from '@appdyno/core';
import { changedAnswer } from './change.js';
import { holding, unheld, wentWith, type Hold } from './hold.js';
import type { ProxyState } from './server.js';
import { FAILED, headersOf, heldUntil, wireOf } from './wire.js';

/**
 * A rule's failure before any answer, on the proxy's connection to the app: a host with no address answered 502, no
 * network closed, no answer held until the app gives up, and the rest reset.
 */
export async function failBefore(o: {
  p: ProxyState;
  res: ServerResponse;
  fail: Exclude<NetworkFail, 'stall' | 'cut'>;
  host: string;
  answerWith: (code: number, headers: Record<string, string>) => void;
  /** The request's last line, which says how it failed. */
  end: (error: string) => void;
}) {
  const socket = o.res.socket;
  if (o.fail === 'dns') {
    o.answerWith(502, { 'Content-Type': 'text/plain' });
    o.res.end(`no such host: ${o.host}`);
  } else if (o.fail === 'offline') socket?.destroy();
  else if (o.fail === 'timeout') await heldUntil(o.res, o.p.holdMs).then(() => socket?.destroy());
  else if (socket) o.p.reset(socket);
  o.end(FAILED[o.fail]);
}

/**
 * The server's answer held whole before the app has it, then handed on as it was let go: its status, headers and body
 * changed, or failed as a rule fails one. One that cannot be held, an encoded body, a stream or one over 4 MB, goes as
 * it came, and its line says why.
 */
async function heldAnswer(up: IncomingMessage, h: Hold, a: Answering): Promise<void> {
  const why = unheld(up);
  if (why) {
    h.p.folder.line({ hold: h.n, at: Date.now(), let: why });
    return answered(up, { ...a, hold: undefined });
  }
  const parts: Buffer[] = [];
  try {
    for await (const chunk of up as AsyncIterable<Buffer>) parts.push(chunk);
  } catch (e) {
    a.res.socket?.destroy();
    a.end(e instanceof Error ? e.message : String(e));
    return;
  }
  const body = Buffer.concat(parts);
  const status = up.statusCode ?? 502;
  const headers = headersOf(up.rawHeaders);
  const go = await holding(h, { size: 0 }, { status, headers, body });
  // the app gave up while it was held: its line was written as it went
  if (a.res.destroyed) return;
  const fail = go?.fail;
  if (fail && fail !== 'stall' && fail !== 'cut') {
    const host = new URL(h.url).hostname;
    return failBefore({ p: h.p, res: a.res, fail, host, answerWith: a.answerWith, end: a.end });
  }
  const given = go?.body === undefined ? body : Buffer.from(go.body);
  const wire = wentWith(wireOf(up.rawHeaders), go, given.length);
  a.answerWith(go?.status ?? status, headersOf(wire), wire);
  if (fail === 'stall') {
    a.res.flushHeaders();
    await heldUntil(a.res, a.holdMs);
    a.res.socket?.destroy();
    a.end(FAILED.stall);
    return;
  }
  const sent = fail === 'cut' ? given.subarray(0, Math.floor(given.length / 2)) : given;
  if (sent.length > 0) await a.pass(sent);
  if (fail === 'cut') {
    a.res.socket?.destroy();
    a.end(FAILED.cut);
    return;
  }
  a.res.end(() => a.end());
}

/** What a request's answer from its server is handed to the app with. */
export type Answering = {
  res: ServerResponse;
  fail: NetworkFail | undefined;
  holdMs: number;
  pass: (chunk: Buffer) => Promise<void>;
  answerWith: (code: number, headers: Record<string, string>, wire?: string[]) => void;
  end: (error?: string, unset?: string) => void;
  /** What a rule changes of it, which `changedAnswer` makes; or the hold of a rule that holds it. */
  change: NetworkRule['set'];
  hold: Hold | undefined;
};

/**
 * The server's answer to the app: its status and headers as they came, then its body at the throttle's pace; under
 * `stall` nothing after the headers, under `cut` half the body, or its first part where it states no length.
 */
export async function answered(up: IncomingMessage, a: Answering): Promise<void> {
  const { res, fail, holdMs, pass, answerWith, end, change, hold } = a;
  if (hold) return heldAnswer(up, hold, a);
  if (change)
    return changedAnswer(up, change, {
      wire: wireOf(up.rawHeaders),
      res,
      answerWith,
      headersOf,
      pass,
      end,
    });
  const socket = res.socket;
  answerWith(up.statusCode ?? 502, headersOf(up.rawHeaders), wireOf(up.rawHeaders));
  if (fail === 'stall') {
    res.flushHeaders();
    up.destroy();
    await heldUntil(res, holdMs);
    socket?.destroy();
    end(FAILED.stall);
    return;
  }
  const length = Number(up.headers['content-length'] ?? 0);
  let left = fail !== 'cut' ? Infinity : length > 1 ? Math.floor(length / 2) : undefined;
  try {
    for await (const chunk of up as AsyncIterable<Buffer>) {
      left ??= chunk.length;
      if (res.destroyed) break;
      await pass(chunk.subarray(0, left));
      left -= chunk.length;
      if (left <= 0) {
        up.destroy();
        socket?.destroy();
        end(FAILED.cut);
        return;
      }
    }
  } catch (e) {
    socket?.destroy();
    end(e instanceof Error ? e.message : String(e));
    return;
  }
  res.end(() => end());
}
