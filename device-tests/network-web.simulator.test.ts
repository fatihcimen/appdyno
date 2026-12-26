import { appendFileSync, mkdtempSync, realpathSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { checkedOps } from '@appdyno/testing/calls.js';
import { opCaller, SIM_FIXTURE, type Call } from './helpers.js';
import { inCall, Simctl, simulatorProvider, sleep } from './workspace.js';

/**
 * A web view's requests on a simulator (APPDYNO_IOS_UDID), through appdyno's proxy beside the probe: the fixture, which
 * keeps App Transport Security, refuses the capture's CA until the simulator trusts it, then its web page fetches an
 * HTTPS address a rule sends to this test's server, and the capture lists it read whole. On a Mac that sets no HTTP
 * proxy, as the route needs. APPDYNO_HOLD_REPEATS runs it that many times.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const REPEATS = Number(process.env.APPDYNO_HOLD_REPEATS ?? 1);
const OUT = process.env.APPDYNO_NETWORK_OUT;
const out = (line: string) => OUT && appendFileSync(OUT, `${line}\n`);
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-web-')));
process.env.APPDYNO_STATE_DIR = join(dir, 'state');

describe.skipIf(!udid)("a web view's requests on a simulator", () => {
  let ctx: ServerContext;
  let call: Call;
  let ok: Call;
  const got: string[] = [];
  let port = 0;
  let close = () => undefined as unknown;

  beforeAll(async () => {
    const web = createServer((req, res) => {
      got.push(`${req.method ?? ''} ${req.url ?? ''}`);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Type', 'application/json');
      res.end('{"from":"web"}');
    });
    await new Promise<void>((r) => web.listen(0, '127.0.0.1', r));
    port = (web.address() as AddressInfo).port;
    close = () => web.close();
    await new Simctl().install(udid, SIM_FIXTURE);
    ctx = new ServerContext(DEFAULT_POLICY, [simulatorProvider()], {
      device: udid,
      app: 'dev.appdyno.fixture',
    });
    call = opCaller(checkedOps(ctx));
    ok = async (name, args = {}) => {
      const r = await call(name, args);
      expect(r.error ? r.text : '').toBe('');
      return r;
    };
    return async () => {
      await call('capture_network', { action: 'stop' });
      // the session's end takes back a CA a failed case left trusted, which a close alone keeps on the simulator
      await ctx.end();
      ctx.close();
      close();
    };
  }, 240_000);

  afterEach(async () => {
    await call('capture_network', { action: 'stop' });
  });

  it("lists what a web view fetches over HTTPS, read whole once the simulator trusts the capture's CA", async () => {
    const fetchFromWeb = (url: string) =>
      ok('inspect_app', { action: 'web_eval', js: `fetch('${url}').then((r) => r.status)` });
    const lineOf = async (part: string) => {
      for (let i = 0; i < 40; i++) {
        const text = (await ok('capture_network', { action: 'read' })).text;
        const line = text.split('\n').find((l) => l.includes(part));
        if (line) return line;
        await sleep(250);
      }
      return '';
    };
    for (let go = 1; go <= REPEATS; go++) {
      await ok('capture_network', { action: 'start', via: 'probe', bodies: true });
      await ok('capture_network', {
        action: 'mock',
        rules: [`web.test to=http://127.0.0.1:${port}`, `refused.test to=http://127.0.0.1:${port}`],
      });
      await ok('open_link', { url: 'appdyno-fixture://open/web' });
      // a script run before the page is in runs in none
      for (let i = 0; i < 40; i++) {
        const title = await call('inspect_app', { action: 'web_eval', js: 'document.title' });
        if (title.text.includes('Fixture web')) break;
        await sleep(250);
      }
      // the fixture keeps App Transport Security: WebKit's own check refuses a CA the simulator does not trust
      await fetchFromWeb(`https://refused.test/before/${go}`);
      const refused = await lineOf('CONNECT https://refused.test');
      // judged before the CA is trusted: a refusal that is not there leaves nothing to take back
      expect(refused).toContain("the app did not accept appdyno's certificate");
      const trusted = await inCall({ ask: () => Promise.resolve(true) }, () =>
        call('set_device', { name: 'certificate', value: 'appdyno' }),
      );
      expect(trusted.error ? trusted.text : '').toBe('');
      const before = got.length;
      await fetchFromWeb(`https://web.test/from-web/${go}`);
      const line = await lineOf(`/from-web/${go} 200`);
      out(
        `web ${go}: untrusted ${refused.trim()}; trusted ${line.trim()}; the server got ${got.slice(before).join(', ')}`,
      );
      expect(line).toMatch(/GET \/from-web\/\d+ 200 .*\[sent to 127\.0\.0\.1:\d+\]/);
      expect(got.slice(before)).toContain(`GET /from-web/${go}`);
      const id = Number(/^\s*(\d+) GET/.exec(line)?.[1]);
      expect((await ok('capture_network', { action: 'read', id })).text).toContain(
        '{"from":"web"}',
      );
      await ok('set_device', { name: 'certificate', value: 'none' });
      await ok('capture_network', { action: 'stop' });
    }
  }, 600_000);
});
