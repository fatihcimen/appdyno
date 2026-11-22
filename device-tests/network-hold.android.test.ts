import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { out, probeSession, serial } from './net-probe-android.js';
import { sleep } from './workspace.js';

/**
 * A rule's hold on Android (APPDYNO_ANDROID_SERIAL: an emulator, whose 10.0.2.2 is this Mac), by the probe in the
 * debuggable fixture, through appdyno's proxy: a request let go edited while another call waits on it, one OkHttp
 * gives up on while it is held, and a stream marked from its headers. APPDYNO_HOLD_REPEATS runs each case that many
 * times.
 */
const REPEATS = Number(process.env.APPDYNO_HOLD_REPEATS ?? 1);

async function server() {
  const got: { method: string; url: string; headers: IncomingHttpHeaders }[] = [];
  const web = createServer((req, res) => {
    got.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers });
    if (req.url?.startsWith('/events-late')) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.flushHeaders();
      return void setTimeout(() => res.end('data: late\n\n'), 3_000);
    }
    res.end('{"ok":true}');
  });
  await new Promise<void>((r) => web.listen(0, '127.0.0.1', r));
  return { port: (web.address() as AddressInfo).port, got, close: () => web.close() };
}

// a phone has no 10.0.2.2 of this Mac's
describe.skipIf(!serial.startsWith('emulator-'))('a hold on Android', () => {
  const s = probeSession();
  let web: Awaited<ReturnType<typeof server>>;
  const at = () => `10.0.2.2:${web.port}`;
  const typed = async (url: string) => {
    await s.ok('open_link', { url: 'appdyno-fixture://open/network' });
    await s.ok('type_text', { selector: { id: 'url_input' }, text: url, replace: true });
  };
  const heldId = async () => {
    for (let i = 0; i < 80; i++) {
      const held = (await s.ok('capture_network', { action: 'read' })).data.held;
      if (held?.[0]) return held[0].id;
      await sleep(250);
    }
    throw new Error('nothing was held');
  };

  beforeAll(async () => {
    web = await server();
    s.open();
    await s.ok('launch_app');
    return async () => {
      await s.call('capture_network', { action: 'stop' });
      await s.ctx.end();
      s.ctx.close();
      web.close();
    };
  }, 120_000);

  afterEach(async () => {
    await s.call('capture_network', { action: 'stop' });
  });

  it("lets a held request go edited while a call that waits on it holds the device's turn", async () => {
    for (let go = 1; go <= REPEATS; go++) {
      await s.ok('capture_network', { action: 'start', via: 'probe', bodies: true });
      await s.ok('capture_network', { action: 'mock', rules: ['10.0.2.2/held* hold'] });
      await typed(`http://${at()}/held/${go}`);
      const waiting = s.call('run_steps', {
        steps: [
          { tool: 'tap_screen', selector: { id: 'fetch' } },
          { tool: 'capture_network', action: 'check', contains: '/held', timeoutMs: 25_000 },
        ],
      });
      const id = await heldId();
      const t0 = Date.now();
      await s.ok('capture_network', {
        action: 'release',
        id,
        edit: [`path=/held-edited/${go}`, 'X-Edited: yes'],
      });
      const releaseMs = Date.now() - t0;
      const steps = await waiting;
      out(
        `android hold ${go}: release ${releaseMs} ms while run_steps waited; steps ${steps.error ? steps.text : 'passed'}`,
      );
      expect(steps.error ? steps.text : '').toBe('');
      expect(web.got.at(-1)).toMatchObject({
        method: 'GET',
        url: `/held-edited/${go}`,
        headers: { 'x-edited': 'yes' },
      });
      await s.ok('capture_network', { action: 'stop' });
    }
  }, 600_000);

  it('ends a hold OkHttp gave up on, and lists it held no more', async () => {
    for (let go = 1; go <= REPEATS; go++) {
      await s.ok('capture_network', { action: 'start', via: 'probe', bodies: true });
      await s.ok('capture_network', {
        action: 'mock',
        rules: ['10.0.2.2/slow* hold holdMs=30000'],
      });
      const said = await s.send(`http://${at()}/slow/${go}`, 'okhttp');
      await sleep(500);
      const read = await s.ok('capture_network', { action: 'read', contains: '/slow' });
      out(
        `android okhttp ${go}: ${said.said} after ${said.ms} ms; ${read.text.split('\n').find((l) => l.includes('/slow')) ?? ''}`,
      );
      expect(said.said).toMatch(/^failed: SocketTimeoutException/);
      expect(read.data.held).toBeUndefined();
      expect(read.text).toContain('[held, the app gave up on it while it was held]');
      await s.ok('capture_network', { action: 'stop' });
    }
  }, 600_000);

  it('lists a stream of events as one from its headers, before its first event comes', async () => {
    for (let go = 1; go <= REPEATS; go++) {
      await s.ok('capture_network', { action: 'start', via: 'probe', bodies: true });
      await typed(`http://${at()}/events-late/${go}`);
      const t0 = Date.now();
      await s.ok('tap_screen', { selector: { id: 'events' } });
      const tapMs = Date.now() - t0;
      const line = (await s.ok('capture_network', { action: 'read', contains: '/events-late' }))
        .text;
      out(
        `android stream ${go}: tap ${tapMs} ms; ${line.split('\n').find((l) => l.includes('/events-late')) ?? ''}`,
      );
      expect(line).toMatch(/events-late\/\d+ open/);
      expect(tapMs).toBeLessThan(3_000);
      await s.ok('capture_network', { action: 'stop' });
    }
  }, 600_000);
});
