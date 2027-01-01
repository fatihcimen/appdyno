import { createHash } from 'node:crypto';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { expect } from 'vitest';
import type { Call } from './helpers.js';
import { sleep } from './workspace.js';

/** A frame as a server sends one: unmasked, of a payload under 64 kB. */
const serverFrame = (opcode: number, payload: Buffer) =>
  Buffer.concat([
    Buffer.from(
      payload.length > 125
        ? [0x80 | opcode, 126, payload.length >> 8, payload.length & 0xff]
        : [0x80 | opcode, payload.length],
    ),
    payload,
  ]);

/** Each frame a client sent whole, unmasked: what an echo needs, of payloads under 64 kB. */
function clientFrames(socket: Socket, each: (opcode: number, payload: Buffer) => void) {
  let held = Buffer.alloc(0);
  socket.on('data', (d: Buffer) => {
    held = Buffer.concat([held, d]);
    for (;;) {
      if (held.length < 2) return;
      const opcode = held.readUInt8(0) & 0x0f;
      const short = held.readUInt8(1) & 0x7f;
      const at = short === 126 ? 4 : 2;
      if (held.length < at + 4) return;
      const length = short === 126 ? held.readUInt16BE(2) : short;
      const mask = held.subarray(at, at + 4);
      if (held.length < at + 4 + length) return;
      const payload = Buffer.from(
        held.subarray(at + 4, at + 4 + length).map((b, i) => b ^ (mask[i % 4] ?? 0)),
      );
      held = held.subarray(at + 4 + length);
      each(opcode, payload);
    }
  });
}

/** A payment the server below refuses, by a code only its body has. */
export const DECLINED = { path: '/v1/declined', code: 'CARD_DECLINED_DEMO' };
/** A path the server fails, which the status says by itself. */
export const REFUSED = { path: '/v1/refused', status: 500 };

/**
 * A server on this Mac for the fixture's Network screen: JSON on any path, 200 kB on `/big`, a stream of events on
 * `/events` that sends two and stays open until `endStreams`, and a WebSocket that echoes each message and can say one
 * of its own.
 */
export async function talkServer() {
  const seen: string[] = [];
  const streams: ServerResponse[] = [];
  const sockets: Socket[] = [];
  /** Sockets the server has said it closes: the app's close in answer ends them. */
  const closing = new Set<Socket>();
  const web = createServer((req, res) => {
    seen.push(`${req.method ?? ''} ${req.url ?? ''}`);
    if (req.url?.startsWith('/events')) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      res.write('event: tick\ndata: one\n\n');
      setTimeout(() => res.write('data: two\n\n'), 200);
      streams.push(res);
      return;
    }
    if (req.url?.startsWith('/big')) {
      res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Length': '200000' });
      return res.end('x'.repeat(200_000));
    }
    // what went wrong is in the body alone, as many a server says it: neither the address nor the status has it
    if (req.url?.startsWith(DECLINED.path)) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, code: DECLINED.code }));
    }
    if (req.url?.startsWith(REFUSED.path)) {
      res.writeHead(REFUSED.status, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false }));
    }
    // a request that names a state in its query is answered with it, so that two of one path differ by a value
    const state = new URL(req.url ?? '/', 'http://here').searchParams.get('state');
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: true, ...(state !== null && { state }) }));
  });
  web.on('upgrade', (req, socket: Socket) => {
    seen.push(`UPGRADE ${req.url ?? ''}`);
    const accept = createHash('sha1')
      .update(`${String(req.headers['sec-websocket-key'])}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    sockets.push(socket);
    socket.on('error', () => undefined);
    clientFrames(socket, (opcode, payload) => {
      if (opcode === 8 && closing.has(socket)) socket.end();
      else if (opcode === 8) socket.end(serverFrame(8, payload));
      else if (opcode === 1 || opcode === 2) socket.write(serverFrame(opcode, payload));
    });
  });
  await new Promise<void>((r) => web.listen(0, '127.0.0.1', r));
  const port = (web.address() as AddressInfo).port;
  return {
    port,
    seen,
    /** A text from the server on every socket open. */
    say: (text: string) => {
      for (const s of sockets) s.write(serverFrame(1, Buffer.from(text)));
    },
    /** Each socket closed by the server, as it says it goes away. */
    closeSockets: () => {
      for (const s of sockets) {
        closing.add(s);
        s.write(serverFrame(8, Buffer.from([0x03, 0xe9])));
      }
    },
    endStreams: () => {
      for (const r of streams) r.end('data: three\n\n');
    },
    close: () => {
      for (const s of sockets) s.destroy();
      web.closeAllConnections();
      web.close();
    },
  };
}

/**
 * The fixture's Network screen by its link, and `url` typed into its field once the field stands on the screen: a touch
 * made before it is there finds no field.
 */
export async function urlTyped(ok: Call, url: string) {
  await ok('open_link', { url: 'appdyno-fixture://open/network' });
  const field = await ok('check_element', { selector: { id: 'url_input' }, timeoutMs: 5_000 });
  expect(field.data.met, field.text).toBe(true);
  await ok('type_text', { selector: { id: 'url_input' }, text: url, replace: true });
}

/** What the fixture's Network screen says once a tap of `button` has an answer to `url`: its result line and its code. */
export async function screenSays(ok: Call, url: string, button: string, until: RegExp) {
  await urlTyped(ok, url);
  await ok('tap_screen', { selector: { id: button } });
  for (let i = 0; i < 60; i++) {
    const text = (await ok('read_screen')).text.replaceAll('\\"', '"');
    const said = until.exec(text)?.[0];
    if (said) return { said, code: /error (-?\d+)/.exec(text)?.[1], text };
    await sleep(500);
  }
  throw new Error(`the screen never said ${String(until)} of ${url}`);
}

/** The screen's line again, until it says `until`. */
export async function screenNow(ok: Call, until: RegExp) {
  for (let i = 0; i < 40; i++) {
    const said = until.exec((await ok('read_screen')).text)?.[0];
    if (said) return said;
    await sleep(500);
  }
  expect.fail(`the screen never said ${String(until)}`);
}
