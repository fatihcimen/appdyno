import { appendFileSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { checkedOps } from '@appdyno/testing/calls.js';
import { endSession, opCaller, SIM_FIXTURE, type Call } from './helpers.js';
import { Simctl, simulatorProvider } from './workspace.js';

/**
 * A check that counts the fixture's requests on a simulator (APPDYNO_IOS_UDID), by the probe: none of one the app did
 * not make in the whole wait, exactly one of one it made once, a failure at the one more; and a flow's `request none`
 * and `count=` lines, run by the runner. APPDYNO_NETWORK_OUT gets what each said.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const APP = 'dev.appdyno.fixture';
const OUT = process.env.APPDYNO_NETWORK_OUT;
const out = (line: string) => OUT && appendFileSync(OUT, `${line}\n`);
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-count-')));
process.env.APPDYNO_STATE_DIR = join(dir, 'state');

describe.skipIf(!udid)('a check that counts requests, by the probe on a simulator', () => {
  let ctx: ServerContext;
  let ok: Call;
  let call: Call;
  const seen: string[] = [];
  const web = createServer((req, res) => {
    seen.push(`${req.method ?? ''} ${req.url ?? ''}`);
    res.setHeader('Content-Type', 'application/json');
    res.end('{"ok":true}');
  });
  let at = '';
  const fetch = async (path: string) => {
    await ok('open_link', { url: 'appdyno-fixture://open/network' });
    await ok('type_text', {
      selector: { id: 'url_input' },
      text: `http://${at}${path}`,
      replace: true,
    });
    await ok('tap_screen', { selector: { id: 'fetch' } });
  };

  beforeAll(async () => {
    await new Promise<void>((r) => web.listen(0, '127.0.0.1', r));
    at = `127.0.0.1:${(web.address() as AddressInfo).port}`;
    await new Simctl().install(udid, SIM_FIXTURE);
    // the flows below are written in this suite's folder, which the server is started to read and write in
    ctx = new ServerContext({ ...DEFAULT_POLICY, writeDirs: [dir] }, [simulatorProvider()], {
      device: udid,
      app: APP,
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
      await call('manage_app', { action: 'stop' });
      await endSession(ctx);
      web.close();
    };
  }, 240_000);

  afterEach(async () => {
    await call('capture_network', { action: 'stop' });
  });

  it('passes on none in the whole wait and on exactly one, and fails at one more', async () => {
    await ok('capture_network', { action: 'start', via: 'probe', bodies: true });
    const began = Date.now();
    const none = await ok('capture_network', {
      action: 'check',
      absent: true,
      contains: '/pay',
      timeoutMs: 3_000,
    });
    out(`COUNT none in ${Date.now() - began} ms: ${none.text}`);
    expect(none.text).toBe('none: no request /pay in 3000 ms');
    expect(Date.now() - began).toBeGreaterThanOrEqual(3_000);
    await fetch('/once');
    const once = await ok('capture_network', {
      action: 'check',
      count: 1,
      contains: '/once',
      timeoutMs: 5_000,
    });
    out(`COUNT once: ${once.text}`);
    expect(once.text).toMatch(/^found 1 in 5000 ms:\n\d+ GET http:\/\/127\.0\.0\.1:\d+\/once 200 /);
    expect(seen.filter((s) => s === 'GET /once')).toHaveLength(1);
    await fetch('/once');
    const twice = await call('capture_network', {
      action: 'check',
      count: 1,
      contains: '/once',
      timeoutMs: 5_000,
    });
    out(`COUNT twice: ${twice.text}`);
    expect(twice.data.code).toBe('CHECK_FAILED');
    expect(twice.text).toMatch(
      /^CHECK_FAILED: 2 requests \/once came, where only 1 may: GET 127\.0\.0\.1:\d+\/once 200 \(id \d+\); GET 127\.0\.0\.1:\d+\/once 200 \(id \d+\)$/m,
    );
    const made = await call('capture_network', {
      action: 'check',
      absent: true,
      contains: '/once',
    });
    expect(made.text).toMatch(
      /^CHECK_FAILED: 1 request \/once came, where none may: GET 127\.0\.0\.1:\d+\/once 200 /m,
    );
  }, 180_000);

  it("runs a flow's request none and count= lines", async () => {
    const flow = (name: string, ...steps: string[]) => {
      const file = join(dir, `${name}.flow`);
      writeFileSync(
        file,
        [
          `app ${APP}`,
          // its mock step starts the probe's capture, which restarts the app: it comes first
          `mock ${at}/unused status=204`,
          'launch',
          ...steps,
          '',
        ].join('\n'),
      );
      return file;
    };
    const fetched = [
      'open_link "appdyno-fixture://open/network"',
      `type "http://${at}/flow-once" id=url_input replace`,
      'tap id=fetch',
    ];
    const passed = await ok('run_flow', {
      action: 'run',
      file: flow(
        'counted',
        ...fetched,
        'request "/flow-once" count=1 timeoutMs=5000',
        'request none "/pay" timeoutMs=2000',
      ),
    });
    out(`FLOW counted: ${passed.text.split('\n')[0] ?? ''}`);
    expect(passed.text).toMatch(/^passed: \d+ steps$/m);
    expect(seen.filter((s) => s === 'GET /flow-once')).toHaveLength(1);
    await call('capture_network', { action: 'stop' });
    const failed = await call('run_flow', {
      action: 'run',
      file: flow('paid', ...fetched, 'request none "/flow-once" timeoutMs=5000'),
    });
    out(`FLOW paid: ${failed.text}`);
    expect(failed.error).toBe(true);
    expect(failed.text).toMatch(
      /1 request \/flow-once came, where none may: GET 127\.0\.0\.1:\d+\/flow-once 200 /,
    );
  }, 300_000);
});
