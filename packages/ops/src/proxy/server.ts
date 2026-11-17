import {
  Agent as HttpAgent,
  createServer,
  request as httpRequest,
  type IncomingMessage,
  type RequestOptions,
} from 'node:http';
import { Agent as HttpsAgent, request as httpsRequest } from 'node:https';
import {
  connect,
  createServer as createNetServer,
  type LookupFunction,
  type Server,
  type Socket,
} from 'node:net';
import { connect as tlsConnect } from 'node:tls';
import type { NetworkControl } from '@appdyno/core';
import { exchange, HOLD_MS } from './exchange.js';
import { Folder } from './folder.js';
import { Link } from './link.js';
import { EMULATOR_HOST, guardedLookup, isLoopback } from './reach.js';
import { RuleBook } from './rules.js';
import { sessionCa, type SessionCa } from './tls.js';
import { tunnel } from './tunnel.js';

/** How often the capture's folder is looked at: gone, the proxy ends. */
const LOOK_MS = 1_000;

export type ProxyOptions = {
  /** The capture's folder: what the proxy is told, and where it writes, as the simulator's probe does. */
  dir: string;
  /** An address of this Mac's to listen on beside its loopback, for a device a person points here: a flag's. */
  address?: string | undefined;
  /** The device is an emulator: its name for this Mac's loopback is taken as that, from the device alone. */
  emulator?: boolean | undefined;
  /** How a host's name becomes an address; by default the system's, with this Mac's own refused. */
  lookup?: LookupFunction | undefined;
  /** The CAs a server's certificate is checked against, beside the system's. */
  ca?: string | undefined;
  /** How long a failure that holds a connection holds it at most. */
  holdMs?: number | undefined;
};

export type RunningProxy = { port: number; ca: SessionCa; closed: Promise<void>; close(): void };

/** What the proxy's requests and connections share: its folder, its rules' uses, its link, and its sockets. */
export class ProxyState {
  readonly link = new Link();
  /** Hosts whose app took no certificate of the capture's: their connections pass through. */
  readonly passing = new Set<string>();
  /** The plain socket under an ended TLS, which a reset is made on. */
  readonly raw = new WeakMap<Socket, Socket>();
  /** Where a tunnel's requests go: what their paths are of. */
  readonly origins = new WeakMap<Socket, string>();
  readonly sockets = new Set<Socket>();
  readonly holdMs: number;
  private readonly uses = new Map<string, number>();
  private books = new WeakMap<NetworkControl, RuleBook>();
  private count = 0;
  private readonly agents: { http: HttpAgent; https: HttpsAgent };
  private readonly lookup: LookupFunction;
  port = 0;

  constructor(
    readonly folder: Folder,
    readonly ca: SessionCa,
    readonly http: ReturnType<typeof createServer>,
    private readonly o: ProxyOptions,
  ) {
    this.holdMs = o.holdMs ?? HOLD_MS;
    this.lookup = o.lookup ?? guardedLookup();
    this.agents = {
      http: new HttpAgent({ keepAlive: true }),
      https: new HttpsAgent({ keepAlive: true, ...(o.ca && { ca: o.ca }) }),
    };
  }

  next = () => ++this.count;

  book(c: NetworkControl) {
    let b = this.books.get(c);
    if (!b) this.books.set(c, (b = new RuleBook(c.rules, this.uses)));
    return b;
  }

  /** A connection ended with a reset, as a lost one is: under TLS, the socket under it. */
  reset(socket: Socket) {
    const plain = this.raw.get(socket) ?? socket;
    socket.destroy();
    plain.resetAndDestroy();
  }

  /** A socket whose requests the HTTP server reads, as of `origin`: the tunnel's inside. */
  serve(socket: Socket, origin: string) {
    this.origins.set(socket, origin);
    socket.on('error', () => undefined);
    this.http.emit('connection', socket);
  }

  /**
   * Why a request may not go where it asks, if it may not; where it may, its address as the proxy dials it. A phone's own
   * loopback is no address of this Mac's, and the proxy does not hand the Mac's to it, unless a rule sent it there. An
   * emulator reaches this Mac's loopback by itself, at `10.0.2.2`: a request from it for that, or for its own loopback,
   * which Android sends through the proxy too, goes there. The proxy does not send to itself. `target` is changed to the
   * address it dials.
   */
  refusal(target: URL, byRule: boolean, from: Socket) {
    const fromDevice = isLoopback((this.raw.get(from) ?? from).localAddress ?? '');
    const mac =
      !!this.o.emulator &&
      fromDevice &&
      (target.hostname === EMULATOR_HOST || isLoopback(target.hostname));
    if (!mac && !isLoopback(target.hostname)) return undefined;
    const port = Number(target.port || (target.protocol === 'https:' ? 443 : 80));
    if (port === this.port) return 'this is the proxy itself';
    if (!mac && !byRule)
      return `${target.hostname} is the device's own address, which this proxy on the Mac does not reach`;
    // by its address: the lookup refuses a name that leads here
    target.hostname = '127.0.0.1';
    return undefined;
  }

  /** A request on to its server, over a connection kept for the next; a server's certificate always checked. */
  send(target: URL, o: RequestOptions) {
    const https = target.protocol === 'https:';
    const request = https ? httpsRequest : httpRequest;
    return request({
      ...o,
      host: target.hostname.replace(/^\[(.*)\]$/, '$1'),
      port: target.port || (https ? 443 : 80),
      agent: https ? this.agents.https : this.agents.http,
      lookup: this.lookup,
      ...(https && { servername: target.hostname }),
    });
  }

  /** A connection to a host, as a tunnel or an upgrade passes one on; TLS where `tls` asks for it. */
  dial(target: URL, tls = false): Socket {
    const host = target.hostname.replace(/^\[(.*)\]$/, '$1');
    const port = Number(target.port || (target.protocol === 'https:' || tls ? 443 : 80));
    const s = tls
      ? tlsConnect({
          host,
          port,
          servername: host,
          lookup: this.lookup,
          ...(this.o.ca && { ca: this.o.ca }),
        })
      : connect({ host, port, lookup: this.lookup });
    this.track(s);
    return s;
  }

  track(s: Socket) {
    this.sockets.add(s);
    s.on('error', () => undefined);
    s.once('close', () => this.sockets.delete(s));
  }

  close() {
    for (const s of this.sockets) s.destroy();
    this.agents.http.destroy();
    this.agents.https.destroy();
  }
}

/** A request's whole address: as the app wrote it to a proxy, or a tunnel's path on its origin. */
function urlOf(p: ProxyState, req: IncomingMessage) {
  const origin = p.origins.get(req.socket);
  try {
    return origin
      ? new URL(req.url ?? '/', origin)
      : /^https?:\/\//i.test(req.url ?? '')
        ? new URL(req.url ?? '')
        : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A WebSocket, or any other upgrade: passed through whole to its server, and counted in the log as what this capture
 * does not read the messages of.
 */
function upgrade(p: ProxyState, req: IncomingMessage, client: Socket, head: Buffer) {
  client.on('error', () => undefined);
  const url = urlOf(p, req);
  if (!url || !p.folder.control()) return void client.destroy();
  p.folder.line({ unseen: 'websocket' });
  if (p.refusal(url, false, client)) return void client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
  const server = p.dial(url, url.protocol === 'https:');
  server.once('error', () => client.destroy());
  client.once('close', () => server.destroy());
  server.once('close', () => client.destroy());
  const lines = [`${req.method ?? 'GET'} ${url.pathname}${url.search} HTTP/1.1`];
  for (let i = 0; i + 1 < req.rawHeaders.length; i += 2)
    lines.push(`${String(req.rawHeaders[i])}: ${String(req.rawHeaders[i + 1])}`);
  server.write(`${lines.join('\r\n')}\r\n\r\n`);
  if (head.length > 0) server.write(head);
  server.pipe(client);
  client.pipe(server);
}

const listening = (server: Server, port: number, host: string) =>
  new Promise<number>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve((server.address() as { port: number }).port));
  });

/**
 * appdyno's own proxy for one capture, in this process: HTTP read whole, HTTPS whole where the app takes the
 * capture's certificate and by its host where it does not, the capture's rules and throttle on each, and the probe's
 * log, bodies and caps in its folder. On this Mac's loopback, and on `address` only where a person's flag gives one.
 * It ends with `close`, or by itself once its folder's control file is gone.
 */
export async function startProxy(o: ProxyOptions): Promise<RunningProxy> {
  const folder = new Folder(o.dir);
  const ca = await sessionCa(o.dir);
  const http = createServer({ keepAlive: true });
  const p = new ProxyState(folder, ca, http, o);
  http.on('connection', (s: Socket) => p.track(s));
  http.on('clientError', (_, s: Socket) => s.destroy());
  http.on('request', (req, res) => {
    const url = urlOf(p, req);
    if (url) void exchange(p, req, res, url);
    else
      res
        .writeHead(400, { 'Content-Type': 'text/plain' })
        .end("appdyno's proxy takes requests for other hosts");
  });
  http.on(
    'connect',
    (req: IncomingMessage, s: Socket, head: Buffer) => void tunnel(p, req, s, head),
  );
  http.on('upgrade', (req: IncomingMessage, s: Socket, head: Buffer) => upgrade(p, req, s, head));
  p.port = await listening(http, 0, '127.0.0.1');
  const extra = o.address ? createNetServer((s) => http.emit('connection', s)) : undefined;
  if (extra && o.address) await listening(extra, p.port, o.address);
  let ended: () => void = () => undefined;
  const closed = new Promise<void>((r) => (ended = r));
  const look = setInterval(() => {
    if (!folder.control()) close();
  }, LOOK_MS).unref();
  const close = () => {
    clearInterval(look);
    extra?.close();
    http.close(() => ended());
    http.closeAllConnections();
    p.close();
  };
  return { port: p.port, ca, closed, close };
}
