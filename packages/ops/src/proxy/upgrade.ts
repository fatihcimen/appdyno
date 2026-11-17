import { readFile } from 'node:fs/promises';
import { STATUS_CODES, type IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import { sleep } from '@appdyno/core';
import { Link } from './link.js';
import type { ProxyState } from './server.js';

/**
 * A WebSocket, or any other upgrade: taken by the capture's rules as a request is, a failure, the rule's own answer, a
 * wait or another host, and then passed through whole to its server, counted in the log as what this capture does not
 * read the messages of. Its frames pass here both ways, where they would be read.
 */
export async function upgrade(
  p: ProxyState,
  req: IncomingMessage,
  client: Socket,
  head: Buffer,
  url: URL | undefined,
) {
  client.on('error', () => undefined);
  const c = p.folder.control();
  if (!url || !c) return void client.destroy();
  p.folder.line({ unseen: 'websocket' });
  const rule = p.book(c).take({
    method: req.method ?? 'GET',
    url,
    header: (name) => {
      const v = req.headers[name.toLowerCase()];
      return Array.isArray(v) ? v.join(', ') : v;
    },
  });
  const fail = Link.lost(c.throttle)
    ? 'reset'
    : !rule && c.unmatched === 'fail'
      ? 'offline'
      : rule?.fail;
  await sleep((rule?.delayMs ?? 0) + p.link.waitMs(c.throttle, 0));
  if (client.destroyed) return;
  if (fail === 'dns')
    return void client.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n');
  if (fail === 'offline') return void client.destroy();
  if (fail) {
    p.reset(client);
    return;
  }
  if (rule?.status !== undefined) {
    const body = rule.bodyFile
      ? await readFile(rule.bodyFile).catch(() => Buffer.alloc(0))
      : Buffer.from(rule.body ?? '');
    const headers = Object.entries({ ...rule.headers, 'Content-Length': String(body.length) });
    client.end(
      Buffer.concat([
        Buffer.from(
          `HTTP/1.1 ${rule.status} ${STATUS_CODES[rule.status] ?? ''}\r\n${headers.map(([k, v]) => `${k}: ${v}\r\n`).join('')}\r\n`,
        ),
        body,
      ]),
    );
    return;
  }
  if (rule?.to) {
    if (rule.to.scheme) url.protocol = `${rule.to.scheme}:`;
    url.hostname = rule.to.host;
    url.port = rule.to.port === undefined ? '' : String(rule.to.port);
  }
  if (p.refusal(url, !!rule?.to, client))
    return void client.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n');
  const server = p.dial(url, url.protocol === 'https:' || url.protocol === 'wss:');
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
