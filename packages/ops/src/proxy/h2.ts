import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import {
  connect,
  constants,
  createSecureServer,
  type ClientHttp2Session,
  type ServerHttp2Session,
} from 'node:http2';
import type { Socket } from 'node:net';
import type { Writable } from 'node:stream';
import { TLSSocket } from 'node:tls';
import { exchange } from './exchange.js';
import type { ProxyState } from './server.js';
import type { Leaf } from './tls.js';
import { listed, valueOf, type ServerAnswer } from './wire.js';

/** What a request to a server is asked with. */
type Asked = { method: string; path: string; headers: Record<string, string> };

/** A request on an HTTP/2 connection to its server: its body is written to what it gives, and `answer` has its answer. */
export type Ask = (o: Asked, answer: (up: ServerAnswer) => void) => Writable;

/** Headers as HTTP/2 gives them, in pairs as HTTP/1.1 has them, without the ones its first line would say. */
const pairsOf = (h: IncomingHttpHeaders) =>
  Object.entries(h).flatMap(([name, value]) =>
    name.startsWith(':') || value === undefined ? [] : [value].flat().flatMap((v) => [name, v]),
  );

/** A request on `session`, as `ProxyState.send` makes one on a connection of its own. */
const askOn =
  (session: ClientHttp2Session, target: URL): Ask =>
  (o, answer) => {
    const pairs = Object.entries(o.headers).filter(([name]) => !/^host$/i.test(name));
    const stream = session.request(
      {
        ...listed(pairs.flat()),
        ':method': o.method,
        ':path': o.path,
        ':scheme': 'https',
        ':authority': valueOf(o.headers, 'host') ?? target.host,
      },
      // its body is ended as the app's ends, whatever its method
      { endStream: false },
    );
    let said = false;
    stream.once('error', () => (said = true));
    stream.once('response', (head) => {
      said = true;
      const up = {
        statusCode: head[':status'],
        headers: head,
        rawHeaders: pairsOf(head),
        rawTrailers: [] as string[],
        destroy: () => stream.close(constants.NGHTTP2_CANCEL),
        [Symbol.asyncIterator]: () => (stream as AsyncIterable<Buffer>)[Symbol.asyncIterator](),
      };
      // they come before the body's end, so they are there as it ends
      stream.once(
        'trailers',
        (trailers: IncomingHttpHeaders) => (up.rawTrailers = pairsOf(trailers)),
      );
      answer(up);
    });
    // a stream its server or its connection ended says nothing by itself, where a request of HTTP/1.1 fails
    stream.once('close', () => {
      if (!said) stream.emit('error', new Error('the server closed the stream with no answer'));
    });
    return stream;
  };

/** What a tunnel is told of the TLS the proxy ends for it. */
export type Secured = {
  /** Its handshake has ended: its requests are read from now on. */
  opened(secure: TLSSocket): void;
  /** Its handshake failed, and how. */
  failed(e: NodeJS.ErrnoException): void;
};

/**
 * The TLS a tunnel carries, ended here, and HTTP/2 through the proxy for an app that asks for it there: its connection's
 * requests are read as HTTP/1.1's are, each stream one request, and go on by HTTP/2 to a server that speaks it, over one
 * connection for each host, else as HTTP/1.1's do.
 */
export class H2 {
  /** What ends each connection read here as the proxy closes: at once where nothing is under way on it, else after. */
  private readonly open = new Set<() => void>();
  /** The connection to each host that speaks HTTP/2, and the hosts that do not. */
  private readonly sessions = new Map<string, Promise<ClientHttp2Session | undefined>>();
  private readonly plain = new Set<string>();

  constructor(private readonly p: ProxyState) {}

  /**
   * A tunnel's TLS ended by a server of Node's own, made for this one connection with its host's certificate and never
   * listening: it is given the tunnel's socket as it came, so Node alone does the handshake and writes to it after, and
   * reads what the app asked to speak there. HTTP/2's requests are read here; HTTP/1.1's, a WebSocket's upgrade among
   * them, are handed to the proxy's HTTP server, as a plain connection's are. Its settings are Node's, which leave the
   * extended CONNECT of RFC 8441 off: a client that would open a WebSocket over HTTP/2 opens it by HTTP/1.1.
   */
  serve(client: Socket, origin: string, leaf: Leaf, said: Secured) {
    const { p } = this;
    const server = createSecureServer({ ...leaf, allowHTTP1: true });
    let secure: TLSSocket | undefined;
    let session: ServerHttp2Session | undefined;
    // what is under way on it by HTTP/1.1, a socket it became for good among it
    let busy = 0;
    let ending = false;
    const end = () => {
      ending = true;
      if (session) session.close();
      else if (busy === 0) (secure ?? client).destroy();
    };
    this.open.add(end);
    client.once('close', () => this.open.delete(end));
    server.on('tlsClientError', (e: NodeJS.ErrnoException) => said.failed(e));
    server.on('sessionError', () => undefined);
    server.on('clientError', (_: Error, s: Socket) => s.destroy());
    // before Node's own listener, which makes an HTTP/2 session of the connection in the same turn
    server.prependListener('secureConnection', (s: TLSSocket) => {
      secure = s;
      s.on('error', () => undefined);
      p.raw.set(s, client);
      p.origins.set(s, origin);
      // an app's TLS closed with no HTTP/2 said, as a pin of its own closes it: the session would hold the socket open
      s.once('end', () => session?.close());
      said.opened(s);
    });
    server.on('session', (s) => (session = s));
    for (const event of ['upgrade', 'connect'])
      server.on(event, (req: IncomingMessage, s: Socket, head: Buffer) => {
        busy++;
        p.http.emit(event, req, s, head);
      });
    server.on('request', (req, res) => {
      if (!secure) return;
      if (req.httpVersionMajor < 2) {
        busy++;
        res.once('close', () => {
          if (--busy === 0 && ending) secure?.destroy();
        });
        p.http.emit('request', req, res);
        return;
      }
      const stream = req.stream;
      stream.on('error', () => undefined);
      let url: URL;
      try {
        url = new URL(req.url, origin);
      } catch {
        // no path of its origin
        stream.close(constants.NGHTTP2_REFUSED_STREAM);
        return;
      }
      p.asked.add(secure);
      // Node's compatibility API gives an HTTP/2 stream as the request and the answer HTTP/1.1 has
      const asked = req as unknown as IncomingMessage;
      exchange(p, asked, res as unknown as ServerResponse, url, secure).catch(() =>
        stream.close(constants.NGHTTP2_INTERNAL_ERROR),
      );
    });
    server.emit('connection', client);
  }

  /**
   * How a request goes to `target` by HTTP/2: over the one connection to its host, opened as the first asks; nothing
   * where it is no HTTPS, its server speaks HTTP/1.1 alone, or it cannot be reached, and the request then goes as
   * HTTP/1.1's do, which says why where it fails too.
   */
  async to(target: URL): Promise<Ask | undefined> {
    const host = target.host;
    if (target.protocol !== 'https:' || this.plain.has(host)) return undefined;
    let made = this.sessions.get(host);
    if (!made) {
      const mine = (made = this.connected(target));
      this.sessions.set(host, mine);
      const forget = () => {
        if (this.sessions.get(host) === mine) this.sessions.delete(host);
      };
      void mine.then((session) => {
        if (!session) {
          forget();
          return;
        }
        // one that is told to end takes no new request
        session.once('goaway', forget);
        session.once('close', forget);
      });
    }
    const session = await made;
    return session && !session.closed ? askOn(session, target) : undefined;
  }

  /** A connection to a host, by HTTP/2 where its server takes that of the two its TLS is offered. */
  private connected(target: URL) {
    return new Promise<ClientHttp2Session | undefined>((resolve) => {
      const socket = this.p.dial(target, true, ['h2', 'http/1.1']);
      socket.once('error', () => resolve(undefined));
      socket.once('close', () => resolve(undefined));
      socket.once('secureConnect', () => {
        if (!(socket instanceof TLSSocket) || socket.alpnProtocol !== 'h2') {
          this.plain.add(target.host);
          socket.destroy();
          return;
        }
        try {
          const session = connect(`https://${target.host}`, { createConnection: () => socket });
          session.on('error', () => undefined);
          resolve(session);
        } catch {
          socket.destroy();
        }
      });
    });
  }

  /** Nothing new comes on the apps' connections: what is under way on each ends first, and the connection with it. */
  close() {
    for (const end of this.open) end();
  }
}
