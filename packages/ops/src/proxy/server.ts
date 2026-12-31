import {
  Agent as HttpAgent,
  createServer,
  request as httpRequest,
  type IncomingMessage,
  type RequestOptions,
  type ServerResponse,
} from 'node:http';
import { constants } from 'node:http2';
import { Agent as HttpsAgent, request as httpsRequest } from 'node:https';
import {
  connect,
  createServer as createNetServer,
  type LookupFunction,
  type Server,
  type Socket,
} from 'node:net';
import { readFileSync } from 'node:fs';
import { connect as tlsConnect } from 'node:tls';
import {
  caName,
  caProfile,
  Folder,
  macName,
  PROFILE_TYPE,
  sleep,
  type NetworkControl,
} from '@appdyno/core';
import { exchange } from './exchange.js';
import { H2 } from './h2.js';
import { HOLD_MS, streamOf } from './wire.js';
import { Link } from './link.js';
import { Passing } from './passing.js';
import { EMULATOR_HOST, guardedLookup, isLoopback, onlyFrom, serverName } from './reach.js';
import { RuleBook } from './rules.js';
import { keptCa, sessionCa, type SessionCa } from './tls.js';
import { tunnel } from './tunnel.js';
import { upgrade } from './upgrade.js';

/** How often the capture's folder is looked at: gone, the proxy ends. */
const LOOK_MS = 1_000;
/** How long a closing proxy lets what is on its way end, before it cuts the rest: a tunnel kept open among them. */
const ENDING_MS = 2_000;

export type ProxyOptions = {
  /** The capture's folder: what the proxy is told, and where it writes, as the simulator's probe does. */
  dir: string;
  /** An address of this Mac's to listen on beside its loopback, for a device a person points here: a flag's. */
  address?: string | undefined;
  /** The one address the listener on `address` takes connections from: that device's, a flag's. */
  client?: string | undefined;
  /** The device is an emulator: its name for this Mac's loopback is taken as that, from the device alone. */
  emulator?: boolean | undefined;
  /** The device is a phone, whose person reads the CA's name in its Settings: it is named for this Mac there. */
  phone?: boolean | undefined;
  /** How a host's name becomes an address; by default the system's, with this Mac's own refused. */
  lookup?: LookupFunction | undefined;
  /** The CAs a server's certificate is checked against, beside the system's. */
  ca?: string | undefined;
  /** How long a failure that holds a connection holds it at most. */
  holdMs?: number | undefined;
  /** The port to listen on, as the last proxy for the same device did: a free one where it is taken. */
  port?: number | undefined;
  /** The folder of a CA kept for the device, in place of one made for the capture. */
  caHome?: string | undefined;
  /** Where its requests' numbers start: past a probe's, which writes in the same log. */
  numbersFrom?: number | undefined;
  /**
   * Where the Mac app's gate takes a paired iPhone in on this Mac's network, and passes it on here: the CA asked for
   * there is given here as the phone installs it, and the proxy sends nothing to it.
   */
  gate?: { address: string; port: number } | undefined;
  /** How long a host a paired iPhone refused the certificate for waits, at first, to be tried again. */
  trustWaitMs?: number | undefined;
};

/** Where the proxy gives its CA's certificate, to a person's browser on a device: Safari on an iPhone installs it as a profile. */
export const CA_PATH = '/appdyno-ca.crt';

export type RunningProxy = { port: number; ca: SessionCa; closed: Promise<void>; close(): void };

/** What the proxy's requests and connections share: its folder, its rules' uses, its link, and its sockets. */
export class ProxyState {
  readonly link = new Link();
  readonly h2 = new H2(this);
  readonly passing: Passing;
  /** The plain socket under an ended TLS, which a reset is made on. */
  readonly raw = new WeakMap<Socket, Socket>();
  /** Where a tunnel's requests go: what their paths are of. */
  readonly origins = new WeakMap<Socket, string>();
  /** The sockets a request or an upgrade came on. */
  private readonly asked = new WeakSet<Socket>();
  readonly sockets = new Set<Socket>();
  readonly holdMs: number;
  private readonly uses = new Map<string, number>();
  private books = new WeakMap<NetworkControl, RuleBook>();
  private count: number;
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
    this.passing = new Passing(!o.gate, o.trustWaitMs);
    this.count = o.numbersFrom ?? 0;
    this.lookup = o.lookup ?? guardedLookup();
    this.agents = {
      http: new HttpAgent({ keepAlive: true }),
      https: new HttpsAgent({ keepAlive: true, ...(o.ca && { ca: o.ca }) }),
    };
  }

  next = () => ++this.count;

  /** A request or an upgrade came on that socket: inside a TLS connection ended here, its app took the certificate. */
  asks(socket: Socket) {
    this.asked.add(socket);
    if (this.raw.has(socket)) this.passing.taken();
  }

  hasAsked = (socket: Socket) => this.asked.has(socket);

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

  /** A request ended as a lost connection ends one: its connection reset, or on HTTP/2 its stream alone. */
  lose(res: ServerResponse) {
    const stream = streamOf(res);
    if (stream) stream.close(constants.NGHTTP2_INTERNAL_ERROR);
    else if (res.socket) this.reset(res.socket);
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
   * which Android sends through the proxy too, goes there. The proxy does not send to itself, nor to the gate that
   * passes a paired iPhone on to it. `target` is changed to the address it dials.
   */
  refusal(target: URL, byRule: boolean, from: Socket) {
    const fromDevice = isLoopback((this.raw.get(from) ?? from).localAddress ?? '');
    const port = Number(target.port || (target.protocol === 'https:' ? 443 : 80));
    const host = target.hostname.replace(/^\[(.*)\]$/, '$1');
    if (host === this.o.gate?.address && port === this.o.gate.port)
      return 'this is the proxy itself';
    const mac =
      !!this.o.emulator &&
      fromDevice &&
      (target.hostname === EMULATOR_HOST || isLoopback(target.hostname));
    if (!mac && !isLoopback(target.hostname)) return undefined;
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
    const host = target.hostname.replace(/^\[(.*)\]$/, '$1');
    return request({
      ...o,
      host,
      port: target.port || (https ? 443 : 80),
      agent: https ? this.agents.https : this.agents.http,
      lookup: this.lookup,
      ...(https && { servername: serverName(host) }),
    });
  }

  /**
   * A connection to a host, as a tunnel or an upgrade passes one on; TLS where `tls` asks for it, with `alpn` the
   * protocols its server is offered.
   */
  dial(target: URL, tls = false, alpn?: string[]): Socket {
    const host = target.hostname.replace(/^\[(.*)\]$/, '$1');
    const port = Number(target.port || (target.protocol === 'https:' || tls ? 443 : 80));
    const s = tls
      ? tlsConnect({
          host,
          port,
          servername: serverName(host),
          lookup: this.lookup,
          ...(this.o.ca && { ca: this.o.ca }),
          ...(alpn && { ALPNProtocols: alpn }),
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

const listening = (server: Server, port: number, host: string) =>
  new Promise<number>((resolve, reject) => {
    // each try lets go of its own two: 20 of them, waiting for a port, are more than Node takes for a leak
    const refused = (e: Error) => {
      server.off('listening', listens);
      reject(e);
    };
    const listens = () => {
      server.off('error', refused);
      resolve((server.address() as { port: number }).port);
    };
    server.once('error', refused).once('listening', listens).listen(port, host);
  });

/**
 * The port asked for, waited for while the proxy that held it a moment ago lets go of it, for 2 s; then a free one, or
 * with `only` none but that one.
 */
async function listeningAt(server: Server, port: number | undefined, host: string, only = false) {
  for (let tries = 0; port !== undefined && tries < 20; tries++) {
    const at = await listening(server, port, host).catch((e: unknown) => {
      if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw e;
      return undefined;
    });
    if (at !== undefined) return at;
    await sleep(100);
  }
  return listening(server, only ? (port ?? 0) : 0, host);
}

/**
 * The port `http` has on this Mac's loopback, had on `address` too: where another program has it there, both take
 * another, a few times over, as a port free on the one is mostly free on the other.
 */
async function listeningBeside(extra: Server, address: string, http: Server, first: number) {
  let port = first;
  for (let tries = 0; ; tries++) {
    try {
      return await listeningAt(extra, port, address, true);
    } catch (e) {
      // the loopback's listener goes with it: nothing is left listening for a capture that did not start
      await new Promise((r) => http.close(r));
      if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE' || tries === 4)
        throw new Error(
          `appdyno's proxy cannot listen on ${address}: ${e instanceof Error ? e.message : String(e)}`,
          { cause: e },
        );
      port = await listening(http, 0, '127.0.0.1');
    }
  }
}

/**
 * Whether a request asks the proxy itself for its CA: by its path alone, or through it with the proxy's own address, or
 * the gate's that passes a paired iPhone on to it. What follows the path, as the QR's code, is not looked at.
 */
function asksCa(req: IncomingMessage, url: URL | undefined, port: number, o: ProxyOptions) {
  if (req.method !== 'GET') return false;
  if (!url) return (req.url ?? '').split('?')[0] === CA_PATH;
  const host = url.hostname.replace(/^\[(.*)\]$/, '$1');
  const at = Number(url.port || 80);
  return (
    url.pathname === CA_PATH &&
    ((at === port && (isLoopback(host) || host === o.address)) ||
      (host === o.gate?.address && at === o.gate.port))
  );
}

/**
 * appdyno's own proxy for one capture, in this process: HTTP read whole, HTTPS whole where the app takes the
 * capture's certificate and by its host where it does not, the capture's rules and throttle on each, and the probe's
 * log, bodies and caps in its folder. On this Mac's loopback, and on `address` only where a person's flag gives one.
 * It ends with `close`, or by itself once its folder's control file is gone.
 */
export async function startProxy(o: ProxyOptions): Promise<RunningProxy> {
  const folder = new Folder(o.dir);
  const ca = o.caHome
    ? await keptCa(o.caHome, await macName())
    : await sessionCa(o.dir, o.phone ? caName(await macName()) : undefined);
  const http = createServer({ keepAlive: true });
  const p = new ProxyState(folder, ca, http, o);
  // an iPhone, whose CA is kept, installs it as a profile named for this Mac
  const profile =
    (o.gate ?? o.caHome) && caProfile(readFileSync(ca.certFile, 'utf8'), await macName());
  http.on('connection', (s: Socket) => p.track(s));
  http.on('clientError', (_, s: Socket) => s.destroy());
  // what goes wrong with one request or connection ends it alone: the server the proxy runs in goes on
  http.on('request', (req, res) => {
    p.asks(req.socket);
    const url = urlOf(p, req);
    if (asksCa(req, url, p.port, o))
      res
        .writeHead(
          200,
          profile
            ? { 'Content-Type': PROFILE_TYPE, 'Cache-Control': 'no-store' }
            : {
                'Content-Type': 'application/x-x509-ca-cert',
                'Content-Disposition': 'attachment; filename="appdyno-ca.crt"',
              },
        )
        .end(profile || readFileSync(ca.certFile));
    else if (url) exchange(p, req, res, url).catch(() => req.socket.destroy());
    else
      res
        .writeHead(400, { 'Content-Type': 'text/plain' })
        .end("appdyno's proxy takes requests for other hosts");
  });
  http.on(
    'connect',
    (req: IncomingMessage, s: Socket, head: Buffer) =>
      void tunnel(p, req, s, head).catch(() => s.destroy()),
  );
  http.on('upgrade', (req: IncomingMessage, s: Socket, head: Buffer) => {
    p.asks(s);
    void upgrade(p, req, s, head, urlOf(p, req)).catch(() => s.destroy());
  });
  p.port = await listeningAt(http, o.port, '127.0.0.1');
  const address = o.address;
  const from = o.client === undefined ? undefined : onlyFrom(o.client);
  // on an address the network reaches, the device a person named and no other: the proxy asks no password
  const extra = address
    ? createNetServer((s) => (from?.(s) ? http.emit('connection', s) : s.destroy()))
    : undefined;
  if (extra && address) p.port = await listeningBeside(extra, address, http, p.port);
  let ended: () => void = () => undefined;
  const closed = new Promise<void>((r) => (ended = r));
  const look = setInterval(() => {
    if (!folder.control()) close();
  }, LOOK_MS).unref();
  let closing = false;
  const close = () => {
    if (closing) return;
    closing = true;
    clearInterval(look);
    extra?.close();
    // nothing new comes, and what is on its way ends first: a hold let go as the capture stopped goes on as it was
    const cut = setTimeout(() => {
      http.closeAllConnections();
      p.close();
    }, ENDING_MS).unref();
    http.close(() => {
      clearTimeout(cut);
      p.close();
      ended();
    });
    http.closeIdleConnections();
    p.h2.close();
  };
  return { port: p.port, ca, closed, close };
}
