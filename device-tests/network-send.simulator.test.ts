import { appendFileSync, mkdtempSync, realpathSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { checkedOps } from '@appdyno/testing/calls.js';
import { opCaller, SIM_FIXTURE, type Call } from './helpers.js';
import { Simctl, simulatorProvider, sleep } from './workspace.js';

/**
 * A request the fixture made on a simulator (APPDYNO_IOS_UDID), sent again from this Mac by its id, edited, its
 * credential as the probe kept it; and whether the cookie its session added is among what the probe kept.
 * APPDYNO_HOLD_REPEATS runs it that many times; APPDYNO_NETWORK_OUT gets what each measured.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const REPEATS = Number(process.env.APPDYNO_HOLD_REPEATS ?? 1);
const OUT = process.env.APPDYNO_NETWORK_OUT;
const out = (line: string) => OUT && appendFileSync(OUT, `${line}\n`);
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-send-')));
process.env.APPDYNO_STATE_DIR = join(dir, 'state');

async function server() {
  const got: { method: string; url: string; headers: IncomingHttpHeaders; body: string }[] = [];
  const web = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (c: Buffer) => parts.push(c));
    req.on('end', () => {
      got.push({
        method: req.method ?? '',
        url: req.url ?? '',
        headers: req.headers,
        body: Buffer.concat(parts).toString(),
      });
      res.setHeader('Set-Cookie', 'session=server-cookie-55; Path=/');
      res.setHeader('Content-Type', 'application/json');
      res.end('{"ok":true}');
    });
  });
  await new Promise<void>((r) => web.listen(0, '127.0.0.1', r));
  return { at: `127.0.0.1:${(web.address() as AddressInfo).port}`, got, close: () => web.close() };
}

describe.skipIf(!udid)('a request sent again from this Mac', () => {
  let ctx: ServerContext;
  let ok: Call;
  let call: Call;
  let web: Awaited<ReturnType<typeof server>>;
  const tap = async (url: string, button: string) => {
    await ok('open_link', { url: 'appdyno-fixture://open/network' });
    await ok('type_text', { selector: { id: 'url_input' }, text: url, replace: true });
    await ok('tap_screen', { selector: { id: button } });
  };

  beforeAll(async () => {
    web = await server();
    await new Simctl().install(udid, SIM_FIXTURE);
    // the fixture's links and the test's own server allowed ahead, as a person allows them: a POST goes with nothing asked
    ctx = new ServerContext(
      { ...DEFAULT_POLICY, urls: /^(appdyno-fixture:|http:\/\/127\.0\.0\.1:\d+\/)/ },
      [simulatorProvider()],
      {
        device: udid,
        app: 'dev.appdyno.fixture',
      },
    );
    call = opCaller(checkedOps(ctx));
    ok = async (name, args = {}) => {
      const r = await call(name, args);
      expect(r.error ? r.text : '').toBe('');
      return r;
    };
    await ok('launch_app');
    return async () => {
      await call('capture_network', { action: 'stop' });
      ctx.close();
      web.close();
    };
  }, 240_000);

  afterEach(async () => {
    await call('capture_network', { action: 'stop' });
  });

  it('sends a POST the app made again from this Mac, edited, with the credential it was sent with', async () => {
    for (let go = 1; go <= REPEATS; go++) {
      await ok('capture_network', { action: 'start', via: 'probe', bodies: true });
      // a first request, whose answer sets a cookie the app's session keeps
      await tap(`http://${web.at}/json/${go}`, 'fetch');
      await sleep(1_000);
      await tap(`http://${web.at}/echo/${go}`, 'post');
      let id: number | undefined;
      for (let i = 0; i < 40 && id === undefined; i++) {
        const listed = (await ok('capture_network', { action: 'read', contains: '/echo/' })).data;
        id = listed.entries?.find((e) => e.method === 'POST' && !e.inFlight)?.id;
        if (id === undefined) await sleep(250);
      }
      const kept = (await ok('capture_network', { action: 'read', id })).text;
      const appCookie = web.got.at(-1)?.headers.cookie;
      const before = web.got.length;
      const sent = await ok('capture_network', {
        action: 'send',
        id,
        edit: ['path=/echo/again', 'user=again'],
      });
      const again = web.got.at(-1);
      out(
        `send ${go}: ${sent.text.split('\n')[0] ?? ''}; the app sent cookie ${appCookie ?? 'none'}, kept ${/request headers:[\s\S]*\n {2}Cookie: [\s\S]*response headers:/.test(kept) ? 'yes' : 'no'}, sent again ${again?.headers.cookie ?? 'none'}`,
      );
      expect(web.got.length).toBe(before + 1);
      expect(again).toMatchObject({
        method: 'POST',
        url: '/echo/again',
        body: '{"user":"again","password":"fixture-pass-77"}',
        headers: { authorization: 'Bearer fixture-bearer-0123456789' },
      });
      expect(sent.text).toMatch(
        /^sent again from this Mac, not the device: \d+ POST http:\/\/127\.0\.0\.1:\d+\/echo\/again 200 /,
      );
      expect(sent.text).not.toContain('fixture-bearer');
      // the cookie the app's session added as it sent is no header the probe saw: it is not sent again, and is said
      expect(again?.headers.cookie).toBeUndefined();
      expect(sent.text).toContain('it carries no Cookie header');
      const rows = (await ok('capture_network', { action: 'read', contains: '/echo/again' })).text;
      expect(rows).toContain(`[sent again from this Mac, of request ${String(id)}]`);
      await ok('capture_network', { action: 'stop' });
    }
  }, 600_000);
});
