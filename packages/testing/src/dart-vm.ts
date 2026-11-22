import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DartVm } from '@appdyno/core';

const recorded = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8')) as Record<
    string,
    unknown
  >;

/**
 * A Flutter 3.50.1 debug build's VM service, as it answered each method over HTTP GET on an API 37 emulator, with a
 * second page pushed over its first: this Mac's folders turned into example ones.
 */
export const WIDGET_ANSWERS = recorded('flutter-widgets');

/**
 * The same app's profile of its requests, as its service answered over HTTP GET: a GET and a POST to this Mac, and a GET
 * once nothing listened there; what it says of its profiling, off before a start and on after.
 */
export const HTTP_ANSWERS = recorded('flutter-http');

/** What the same service answered a method it has not, as a profile build answers for its widget inspector. */
export const NO_METHOD = {
  jsonrpc: '2.0',
  error: { code: -32601, message: 'Method not found', data: { request: {} } },
  id: '',
};

/** The code the served address holds. */
export const VM_CODE = 'Vbc-z8Dk47w=';

/** An answer to a call, by its method and parameters; none: the service has no such method. */
export type Answer = (method: string, params: URLSearchParams) => unknown;

/**
 * A Dart VM service on this Mac's loopback, answering each method as `answers` has it (an inspector's by its name
 * alone), else as one it has not; the methods it was asked, and `close`.
 */
export async function servedVm(answers: Record<string, unknown> | Answer = WIDGET_ANSWERS) {
  const asked: string[] = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const [code, method = ''] = url.pathname.slice(1).split('/');
    if (code !== VM_CODE) {
      res.writeHead(403).end();
      return;
    }
    asked.push(method);
    const named = method.replace(/^ext\.flutter\.inspector\./, '');
    const answer =
      typeof answers === 'function'
        ? answers(method, url.searchParams)
        : (answers[named] ?? answers[method]);
    res.end(JSON.stringify(answer ?? NO_METHOD));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  return {
    vm: DartVm.at({ port, code: VM_CODE }),
    asked,
    port,
    close: () => new Promise<void>((done) => server.close(() => done())),
  };
}
