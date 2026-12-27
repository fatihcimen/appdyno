import {
  createServer as createHttpServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { PROFILE_TYPE } from '@appdyno/core';
import type { Pairing } from './pairing.js';
import { CA_PATH } from './server.js';

/** What a browser is told where the QR it opened is spent or old, and on the paired phone where no capture runs. */
export const SPENT =
  "This code was used, or is older than 10 minutes: make a new QR in the Mac app's Network pane, under iPhone over Wi-Fi.";
export const NO_CAPTURE =
  "No capture runs for this iPhone: start one in the Mac app's Network pane, or turn this iPhone's Wi-Fi proxy off.";
/** How long a request that is not piped on has to say what it asks. */
const HEADERS_MS = 10_000;

export type GateOptions = {
  /** This Mac's address on the phone's network, and the port kept for the phone, a free one where it is taken. */
  address: string;
  port?: number | undefined;
  pairing: Pairing;
  /** The loopback port of appdyno's proxy capturing for the phone now, if one is. */
  capture(): number | undefined;
  /** The CA as the phone installs it. */
  profile: string;
  /** A request brought the good code: its address is the one taken now. */
  paired(client: string): void;
};

export type Gate = {
  port: number;
  /** The port kept was taken, and another is used. */
  moved: boolean;
  /** Ends every connection that is not the paired phone's. */
  drop(): void;
  close(): void;
};

const listenOn = (server: Server, port: number, host: string) =>
  new Promise<number>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve((server.address() as AddressInfo).port);
    });
  });

/** A request for the CA: by its path, as Safari asks a host, or through the proxy for this address and port. */
function asksCa(req: IncomingMessage, address: string, port: number) {
  if (req.method !== 'GET') return undefined;
  try {
    const absolute = !(req.url ?? '').startsWith('/');
    const url = new URL(req.url ?? '/', 'http://gate');
    const host = url.hostname.replace(/^\[(.*)\]$/, '$1');
    const here = !absolute || (host === address && Number(url.port || 80) === port);
    return here && url.pathname === CA_PATH ? url : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The Mac app's way in to appdyno's proxy for one iPhone over Wi-Fi, on this Mac's address on its network: a connection
 * of the paired phone's goes on to the capture's proxy on the loopback while one runs; the CA's profile goes to a
 * request that brings the QR's code, which pairs its address, or that comes from the paired phone. Every other
 * connection is ended, unanswered. It asks no password: the code, which only the person's screen shows, is the key.
 */
export async function openGate(o: GateOptions): Promise<Gate> {
  const sockets = new Set<Socket>();
  let port = 0;
  const drop = () => {
    for (const s of sockets) if (!o.pairing.allows(s.remoteAddress)) s.destroy();
  };
  const say = (res: ServerResponse, status: number, text: string) =>
    res
      .writeHead(status, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'close',
      })
      .end(text);
  const front = createHttpServer({ headersTimeout: HEADERS_MS, requestTimeout: HEADERS_MS });
  front.on('request', (req, res) => {
    const from = req.socket.remoteAddress;
    const ca = asksCa(req, o.address, port);
    if (ca) {
      const was = o.pairing.client;
      // a good code is used whoever brings it; the paired phone gets the profile again without one
      const took = o.pairing.take(ca.searchParams.get('k'), from);
      if (!took && !o.pairing.allows(from)) {
        say(res, 403, SPENT);
        return;
      }
      res
        .writeHead(200, {
          'Content-Type': PROFILE_TYPE,
          'Cache-Control': 'no-store',
          Connection: 'close',
        })
        .end(o.profile);
      if (took && o.pairing.client) {
        if (o.pairing.client !== was) drop();
        o.paired(o.pairing.client);
      }
      return;
    }
    if (o.pairing.allows(from)) say(res, 503, NO_CAPTURE);
    else req.socket.destroy();
  });
  front.on('connect', (_req: IncomingMessage, s: Socket) => {
    if (o.pairing.allows(s.remoteAddress))
      s.end(`HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n${NO_CAPTURE}`);
    else s.destroy();
  });
  front.on('upgrade', (_req: IncomingMessage, s: Socket) => s.destroy());
  front.on('clientError', (_e: Error, s: Socket) => s.destroy());
  const server = createServer((s) => {
    sockets.add(s);
    s.on('error', () => undefined);
    s.once('close', () => sockets.delete(s));
    const to = o.pairing.allows(s.remoteAddress) ? o.capture() : undefined;
    if (to === undefined) {
      front.emit('connection', s);
      return;
    }
    const inside = connect({ host: '127.0.0.1', port: to });
    inside.on('error', () => s.destroy());
    // what it said last may still be on its way to the phone
    inside.once('close', () => s.destroySoon());
    s.once('close', () => inside.destroy());
    s.pipe(inside).pipe(s);
  });
  // the port the phone was set to, unless something else holds it now
  port = await listenOn(server, o.port ?? 0, o.address).catch((e: unknown) => {
    if (o.port === undefined || (e as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw e;
    return listenOn(server, 0, o.address);
  });
  return {
    port,
    moved: o.port !== undefined && port !== o.port,
    drop,
    close() {
      server.close();
      for (const s of sockets) s.destroy();
    },
  };
}
