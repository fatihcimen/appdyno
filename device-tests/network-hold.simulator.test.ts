import { appendFileSync, mkdtempSync, realpathSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { checkedOps } from '@appdyno/testing/calls.js';
import { endSession, opCaller, SIM_FIXTURE, type Call } from './helpers.js';
import { Simctl, simulatorProvider, sleep } from './workspace.js';

/**
 * A rule's hold on a simulator (APPDYNO_IOS_UDID), by the probe in the fixture: a request held and let go edited while
 * another call waits on it, an answer held and changed, a hold that runs out, and a stream marked from its headers.
 * APPDYNO_HOLD_REPEATS runs each case that many times; APPDYNO_NETWORK_OUT gets what each measured.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const REPEATS = Number(process.env.APPDYNO_HOLD_REPEATS ?? 1);
const OUT = process.env.APPDYNO_NETWORK_OUT;
const out = (line: string) => OUT && appendFileSync(OUT, `${line}\n`);
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-hold-')));
process.env.APPDYNO_STATE_DIR = join(dir, 'state');

/** A server that keeps what reaches it, and a stream that waits before its first event. */
async function server() {
  const got: { method: string; url: string; headers: IncomingHttpHeaders; body: string }[] = [];
  const web = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (c: Buffer) => parts.push(c));
    req.on('end', () => {
      const body = Buffer.concat(parts).toString();
      got.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers, body });
      if (req.url?.startsWith('/events-late')) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.flushHeaders();
        return void setTimeout(() => res.end('data: late\n\n'), 3_000);
      }
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, path: req.url }));
    });
  });
  await new Promise<void>((r) => web.listen(0, '127.0.0.1', r));
  return { at: `127.0.0.1:${(web.address() as AddressInfo).port}`, got, close: () => web.close() };
}

describe.skipIf(!udid)('a hold on a simulator', () => {
  let ctx: ServerContext;
  let call: Call;
  let ok: Call;
  let web: Awaited<ReturnType<typeof server>>;

  /** The fixture's Network screen with an address typed, the button pressed by `press`. */
  const typed = async (url: string) => {
    await ok('open_link', { url: 'appdyno-fixture://open/network' });
    await ok('type_text', { selector: { id: 'url_input' }, text: url, replace: true });
  };
  /** What the screen says once a request has ended. */
  const said = async () => {
    for (let i = 0; i < 60; i++) {
      const text = (await ok('read_screen')).text;
      const s = /(fetched \d+ \d+ in \d+ ms|failed: [^\n"]*|events [^\n"]*)/.exec(text)?.[1];
      if (s) return s;
      await sleep(250);
    }
    throw new Error('the screen said nothing');
  };
  /** The id of the first request held, once one is. */
  const heldId = async () => {
    for (let i = 0; i < 80; i++) {
      const held = (await ok('capture_network', { action: 'read' })).data.held;
      if (held?.[0]) return held[0].id;
      await sleep(250);
    }
    throw new Error('nothing was held');
  };

  beforeAll(async () => {
    web = await server();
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
    await ok('launch_app');
    return async () => {
      await call('capture_network', { action: 'stop' });
      await endSession(ctx);
      web.close();
    };
  }, 240_000);

  afterEach(async () => {
    await call('capture_network', { action: 'stop' });
  });

  it("lets a held POST go edited while a call that waits on it holds the device's turn", async () => {
    for (let go = 1; go <= REPEATS; go++) {
      await ok('capture_network', { action: 'start', via: 'probe', bodies: true });
      await ok('capture_network', { action: 'mock', rules: [`${web.at}/echo* method=POST hold`] });
      await typed(`http://${web.at}/echo/${go}`);
      const before = web.got.length;
      // one call taps Post and waits for the request it makes, edited, to end
      const waiting = call('run_steps', {
        steps: [
          { tool: 'tap_screen', selector: { id: 'post' } },
          {
            tool: 'capture_network',
            action: 'check',
            method: 'PUT',
            contains: '/echo',
            timeoutMs: 25_000,
          },
        ],
      });
      const id = await heldId();
      expect(web.got.length).toBe(before);
      const t0 = Date.now();
      const released = await ok('capture_network', {
        action: 'release',
        id,
        edit: ['method=PUT', 'user=edited', 'X-Edited: yes'],
      });
      const releaseMs = Date.now() - t0;
      const steps = await waiting;
      const sent = web.got.at(-1);
      out(
        `hold ${go}: release ${releaseMs} ms while run_steps waited; ${released.text}; steps ${steps.error ? 'failed' : 'passed'}`,
      );
      expect(steps.error ? steps.text : '').toBe('');
      expect(steps.text).toContain('found:');
      expect(sent).toMatchObject({
        method: 'PUT',
        body: '{"user":"edited","password":"fixture-pass-77"}',
        headers: { authorization: 'Bearer fixture-bearer-0123456789', 'x-edited': 'yes' },
      });
      // what the agent was shown hides the credential it never needed
      expect(released.text).not.toContain('fixture-bearer');
      await ok('capture_network', { action: 'stop' });
    }
  }, 600_000);

  it('holds an answer whole, and the app has the one it was let go with', async () => {
    for (let go = 1; go <= REPEATS; go++) {
      await ok('capture_network', { action: 'start', via: 'probe', bodies: true });
      await ok('capture_network', { action: 'mock', rules: [`${web.at}/answer* hold=answer`] });
      await typed(`http://${web.at}/answer/${go}`);
      await ok('tap_screen', { selector: { id: 'fetch' } });
      const id = await heldId();
      await ok('capture_network', {
        action: 'release',
        id,
        edit: ['status=503', 'body={"ok":false}'],
      });
      const s = await said();
      out(`answer ${go}: ${s}`);
      expect(s).toMatch(/^fetched 503 12 in/);
      await ok('capture_network', { action: 'stop' });
    }
  }, 600_000);

  it('ends the line of a request whose app gave up while its answer was held', async () => {
    for (let go = 1; go <= REPEATS; go++) {
      await ok('capture_network', { action: 'start', via: 'probe', bodies: true });
      await ok('capture_network', { action: 'mock', rules: [`${web.at}/given-up* hold=answer`] });
      await typed(`http://${web.at}/given-up/${go}`);
      // a session of the app's own that waits two seconds
      await ok('tap_screen', { selector: { id: 'config' } });
      await heldId();
      const s = await said();
      const read = (await ok('capture_network', { action: 'read', contains: '/given-up' })).text;
      out(`given up ${go}: ${s}: ${read}`);
      expect(s).toMatch(/^failed: The request timed out/);
      expect(read).toContain(`/given-up/${go}`);
      expect(read).not.toContain('in flight');
      await ok('capture_network', { action: 'stop' });
    }
  }, 600_000);

  it('lets a request go as it was once its time runs out, and says so', async () => {
    for (let go = 1; go <= REPEATS; go++) {
      await ok('capture_network', { action: 'start', via: 'probe', bodies: true });
      await ok('capture_network', { action: 'mock', rules: [`${web.at}/late* hold holdMs=2000`] });
      await typed(`http://${web.at}/late/${go}`);
      await ok('tap_screen', { selector: { id: 'fetch' } });
      const s = await said();
      const line = (await ok('capture_network', { action: 'read', contains: '/late' })).text;
      out(`late ${go}: ${s}`);
      expect(s).toMatch(/^fetched 200 /);
      expect(Number(/in (\d+) ms/.exec(s)?.[1])).toBeGreaterThanOrEqual(2_000);
      expect(line).toContain('[held, let go as it was after 2 s: no one let it go]');
      await ok('capture_network', { action: 'stop' });
    }
  }, 600_000);

  it('lists a stream of events as one from its headers, before its first event comes', async () => {
    for (let go = 1; go <= REPEATS; go++) {
      await ok('capture_network', { action: 'start', via: 'probe', bodies: true });
      await typed(`http://${web.at}/events-late/${go}`);
      const t0 = Date.now();
      // its first event comes 3 s on: the tap's answer comes before it, as nothing waits for a stream
      await ok('tap_screen', { selector: { id: 'events' } });
      const tapMs = Date.now() - t0;
      const line = (await ok('capture_network', { action: 'read', contains: '/events-late' })).text;
      out(
        `stream ${go}: tap ${tapMs} ms; ${line.split('\n').find((l) => l.includes('/events-late')) ?? ''}`,
      );
      expect(line).toMatch(/events-late\/\d+ open/);
      expect(tapMs).toBeLessThan(3_000);
      await ok('capture_network', { action: 'stop' });
    }
  }, 600_000);
});
