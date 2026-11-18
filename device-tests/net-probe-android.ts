import { appendFileSync, existsSync, mkdtempSync, readdirSync, realpathSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { checkedOps } from '@appdyno/testing/calls.js';
import { opCaller, type Call } from './helpers.js';
import { Adb, androidProvider, sleep } from './workspace.js';

/** What the Android probe's suites share: the device named, the fixture, servers on this Mac, and their calls. */
export const serial = process.env.APPDYNO_ANDROID_SERIAL ?? '';
export const APP = 'dev.appdyno.fixture';
export const SECRET = 'gizli-kod-9911';
const OUT = process.env.APPDYNO_NETWORK_OUT;
export const out = (line: string) => OUT && appendFileSync(OUT, `${line}\n`);

/** A server on this Mac that counts what reaches it: JSON with a cookie, 200 kB on /big, a 500, an answer held on /hang. */
export async function server(name: string) {
  const seen: string[] = [];
  const held: (() => void)[] = [];
  const web = createServer((req, res) => {
    seen.push(`${req.method ?? ''} ${req.url ?? ''}`);
    if (req.url?.startsWith('/big')) return void res.end(Buffer.alloc(200_000, 7));
    if (req.url?.startsWith('/fail')) {
      res.statusCode = 500;
      return void res.end('{"error":"boom"}');
    }
    if (req.url?.startsWith('/hang')) return void held.push(() => res.end('late'));
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Set-Cookie', 'session=server-cookie-55; Path=/');
    res.end(JSON.stringify({ from: name, note: SECRET, api_key: 'server-key-0042' }));
  });
  await new Promise<void>((r) => web.listen(0, '127.0.0.1', r));
  return { port: (web.address() as AddressInfo).port, seen, held, close: () => web.close() };
}

/**
 * The tool's calls on the device in a state folder of their own; `routes` are the rules that send made-up hosts to
 * this Mac's servers, which a phone reaches as an emulator does, kept under every rule a case sets.
 */
export function probeSession() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-probe-device-')));
  const stateDir = join(dir, 'state');
  process.env.APPDYNO_STATE_DIR = stateDir;
  const adb = new Adb();
  const s = {
    adb,
    dir,
    routes: [] as string[],
    ctx: undefined as unknown as ServerContext,
    call: undefined as unknown as Call,
    ok: undefined as unknown as Call,
    open() {
      s.ctx = new ServerContext({ ...DEFAULT_POLICY, secrets: [SECRET] }, [androidProvider(adb)], {
        device: serial,
        app: APP,
      });
      s.call = opCaller(checkedOps(s.ctx));
      s.ok = async (name, args = {}) => {
        const r = await s.call(name, args);
        expect(r.error ? r.text : '').toBe('');
        return r;
      };
    },
    sh: async (c: string) => (await adb.exec(serial, c)).trim(),
    /** The device's own proxy settings, which the probe never touches; HyperOS reads one never set as nothing. */
    deviceProxy: async () =>
      [
        await s.sh('settings get global http_proxy'),
        await s.sh('settings get global global_http_proxy_host'),
      ]
        .map((v) => v || 'null')
        .join(' '),
    reverses: () => adb.run(['-s', serial, 'reverse', '--list']),
    markers: () => s.sh(`run-as ${APP} ls code_cache`),
    /** The folders of captures: the state of the one that runs is a file beside them. */
    kept: () =>
      existsSync(join(stateDir, 'network'))
        ? readdirSync(join(stateDir, 'network')).filter((f) => !f.endsWith('.json'))
        : [],
    /** What the fixture's Network screen says once `button` asked for `url`, and how long that took from the tap. */
    async send(url: string, button = 'fetch') {
      await s.ok('open_link', { url: 'appdyno-fixture://open/network' });
      await s.ok('type_text', { selector: { id: 'url_input' }, text: url, replace: true });
      const began = Date.now();
      await s.ok('tap_screen', { selector: { id: button } });
      for (let i = 0; i < 60; i++) {
        const text = (await s.ok('read_screen')).text.replaceAll('\\"', '"');
        const said = /(fetched (\d+) (\d+)|failed: [^\n"]*)/.exec(text);
        if (said)
          return { said: String(said[1]), status: Number(said[2]), ms: Date.now() - began, text };
        await sleep(400);
      }
      throw new Error(`no answer to ${url}`);
    },
    rules: (...lines: string[]) =>
      s.ok('capture_network', { action: 'mock', rules: [...lines, ...s.routes] }),
    /** The list of the requests whose address has `contains`. */
    listed: async (contains: string) =>
      (await s.ok('capture_network', { action: 'read', contains })).text,
    /** One request whole, the first the list of `contains` names. */
    one: async (contains: string) =>
      (
        await s.ok('capture_network', {
          action: 'read',
          id: Number(/^ *(\d+) [A-Z]+ /m.exec(await s.listed(contains))?.[1]),
        })
      ).text,
  };
  return s;
}
