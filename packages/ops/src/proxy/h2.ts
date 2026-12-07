import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import {
  connect,
  constants,
  createServer,
  type ClientHttp2Session,
  type Http2Session,
  type ServerHttp2Session,
} from 'node:http2';
import type { Socket } from 'node:net';
import type { Writable } from 'node:stream';
import { TLSSocket } from 'node:tls';
import { exchange } from './exchange.js';
import type { ProxyState } from './server.js';
import { listed, valueOf, type ServerAnswer } from './wire.js';

/**
 * A connection's own window, on either side: HTTP/2 counts what a connection holds unread over all its streams, 64 kB
 * unless told, so one answer the throttle paces, or one upload a rule holds, would stop every other request of its
 * connection. With this much, each stream holds its own 64 kB and stops none.
 */
const WINDOW = 16 * 1024 * 1024;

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

/**
 * HTTP/2 through the proxy, for an app that asks for it as its TLS opens: its connection's requests are read as
 * HTTP/1.1's are, each stream one request, and go on by HTTP/2 to a server that speaks it, over one connection for each
 * host, else as HTTP/1.1's do.
 */
export class H2 {
  /**
   * Node's own HTTP/2 server, which never listens: it is handed each connection once its TLS has ended here. Its
   * settings are Node's, which leave the extended CONNECT of RFC 8441 off: a client that would open a WebSocket over
   * HTTP/2 where it is on opens it by HTTP/1.1, where the proxy reads one.
   */
  private readonly server = createServer();
  /** Where a connection's requests go, and the socket under it, by its session: a request's own socket is no key. */
  private readonly served = new WeakMap<Http2Session, { socket: Socket; origin: string }>();
  private serving: { socket: Socket; origin: string } | undefined;
  private readonly open = new Set<ServerHttp2Session>();
  /** The connection to each host that speaks HTTP/2, and the hosts that do not. */
  private readonly sessions = new Map<string, Promise<ClientHttp2Session | undefined>>();
  private readonly plain = new Set<string>();

  constructor(private readonly p: ProxyState) {
    this.server.on('sessionError', () => undefined);
    // made as the connection is handed over, in that same call
    this.server.on('session', (session) => {
      if (this.serving) this.served.set(session, this.serving);
      session.setLocalWindowSize(WINDOW);
      this.open.add(session);
      session.once('close', () => this.open.delete(session));
    });
    this.server.on('request', (req, res) => {
      const stream = req.stream;
      stream.on('error', () => undefined);
      const from = stream.session && this.served.get(stream.session);
      let url: URL | undefined;
      try {
        url = from && new URL(req.url, from.origin);
      } catch {
        // no path of its origin
      }
      if (!from || !url) {
        stream.close(constants.NGHTTP2_REFUSED_STREAM);
        return;
      }
      p.asked.add(from.socket);
      // Node's compatibility API gives an HTTP/2 stream as the request and the answer HTTP/1.1 has
      const asked = req as unknown as IncomingMessage;
      exchange(p, asked, res as unknown as ServerResponse, url, from.socket).catch(() =>
        stream.close(constants.NGHTTP2_INTERNAL_ERROR),
      );
    });
  }

  /** A connection whose TLS ended here with HTTP/2 asked for: its requests are read from now on, as of `origin`. */
  serve(socket: Socket, origin: string) {
    this.serving = { socket, origin };
    try {
      this.server.emit('connection', socket);
    } finally {
      this.serving = undefined;
    }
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
          session.setLocalWindowSize(WINDOW);
          resolve(session);
        } catch {
          socket.destroy();
        }
      });
    });
  }

  /** Nothing new comes on the apps' connections: what is under way on each ends first, and the connection with it. */
  close() {
    for (const session of this.open) session.close();
  }
}
