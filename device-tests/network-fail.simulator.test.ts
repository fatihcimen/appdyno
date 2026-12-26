import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { checkedOps } from '@appdyno/testing/calls.js';
import { opCaller, SIM_FIXTURE, type Call } from './helpers.js';
import { screenSays, talkServer } from './net-servers.js';
import { Simctl, simulatorProvider } from './workspace.js';

/**
 * Each way a rule fails a request, by the probe in an app on a simulator (APPDYNO_IOS_UDID): what the fixture is told,
 * as the system's code for it, and what the list says; a stall and a cut reach the server first.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const APP = 'dev.appdyno.fixture';
process.env.APPDYNO_STATE_DIR = join(
  realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-fail-'))),
  'state',
);

describe.skipIf(!udid)('a rule that fails a request, by the probe on a simulator', () => {
  const ctx = new ServerContext(DEFAULT_POLICY, [simulatorProvider()], { device: udid, app: APP });
  const call = opCaller(checkedOps(ctx));
  const ok: Call = async (name, args = {}) => {
    const r = await call(name, args);
    expect(r.error ? r.text : '').toBe('');
    return r;
  };
  let web: Awaited<ReturnType<typeof talkServer>>;
  beforeAll(async () => {
    web = await talkServer();
    await new Simctl().install(udid, SIM_FIXTURE);
    await ok('launch_app');
  }, 240_000);
  afterAll(async () => {
    await call('capture_network', { action: 'stop' });
    await ctx.end();
    ctx.close();
    web.close();
  });

  it('fails one before any answer as the system says each, and one on the server’s own answer, as the proxy does', async () => {
    const at = `127.0.0.1:${web.port}`;
    await ok('capture_network', {
      action: 'mock',
      app: APP,
      rules: [
        `${at}/dns fail=dns`,
        `${at}/tls fail=tls`,
        `${at}/stall fail=stall`,
        `${at}/big fail=cut`,
      ],
    });
    const failed = /failed: [^\n"]*/;
    const dns = await screenSays(ok, `http://${at}/dns`, 'fetch', failed);
    const tls = await screenSays(ok, `http://${at}/tls`, 'fetch', failed);
    // the config button's session gives up after 2 s
    const started = Date.now();
    const stall = await screenSays(ok, `http://${at}/stall`, 'config', failed);
    const stalledMs = Date.now() - started;
    const cut = await screenSays(ok, `http://${at}/big`, 'fetch', failed);
    expect([dns.code, tls.code, stall.code, cut.code]).toEqual([
      '-1003',
      '-1200',
      '-1001',
      '-1005',
    ]);
    expect(stalledMs).toBeLessThan(15_000);
    // neither of the first two reached the server; the stall and the cut did
    expect(web.seen).toEqual(['GET /stall', 'GET /big']);
    const read = (await ok('capture_network', { action: 'read', status: 'failed' })).text;
    expect(read).toMatch(
      /GET http:\/\/127\.0\.0\.1:\d+\/dns \d+ ms 0 B failed: .* \[failed by a rule\]/,
    );
    expect(read).toMatch(/\/tls \d+ ms 0 B failed: .* \[failed by a rule\]/);
    expect(read).toMatch(
      /\/stall 200 \d+ ms 0 B failed: its headers, then nothing until the app gave up \[failed by a rule\]/,
    );
    expect(read).toMatch(
      /\/big 200 \d+ ms 100000 B failed: its body cut half way, then the connection closed \[failed by a rule\]/,
    );
  }, 240_000);
});
