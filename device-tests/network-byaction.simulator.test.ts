import { appendFileSync, mkdtempSync, realpathSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { checkedOps } from '@appdyno/testing/calls.js';
import { opCaller, SIM_FIXTURE, type Call } from './helpers.js';
import { burstTold } from './net-byaction.js';
import { Simctl, simulatorProvider } from './workspace.js';

/**
 * The requests a tap began, told with it, by the probe on a simulator (APPDYNO_IOS_UDID): the fixture's Burst sends a
 * GET twice and a POST once, and the tap's answer, a timeline's marks and `read` of one say the same requests.
 * APPDYNO_NETWORK_OUT gets what each said.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const APP = 'dev.appdyno.fixture';
const OUT = process.env.APPDYNO_NETWORK_OUT;
const out = (line: string) => OUT && appendFileSync(OUT, `${line}\n`);
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-byaction-')));
process.env.APPDYNO_STATE_DIR = join(dir, 'state');

describe.skipIf(!udid)('the requests a tap began, by the probe on a simulator', () => {
  let call: Call;
  const seen: string[] = [];
  const web = createServer((req, res) => {
    seen.push(`${req.method ?? ''} ${req.url ?? ''}`);
    res.setHeader('Content-Type', 'application/json');
    res.end('{"ok":true}');
  });

  beforeAll(async () => {
    await new Promise<void>((r) => web.listen(0, '127.0.0.1', r));
    await new Simctl().install(udid, SIM_FIXTURE);
    const ctx = new ServerContext(DEFAULT_POLICY, [simulatorProvider()], {
      device: udid,
      app: APP,
    });
    call = opCaller(checkedOps(ctx));
    expect((await call('launch_app')).error).toBe(false);
    return async () => {
      await call('capture_network', { action: 'stop' });
      await call('manage_app', { action: 'stop' });
      // the keyboard's corrections, off since the address was typed, go back as the session ends
      await ctx.end();
      ctx.close();
      web.close();
    };
  }, 240_000);

  it('names them with the tap, the GET as made twice, as its timeline marks them', async () => {
    expect((await call('capture_network', { action: 'start', via: 'probe' })).error).toBe(false);
    const at = `127.0.0.1:${(web.address() as AddressInfo).port}`;
    await burstTold(call, `http://${at}/burst`, out);
    expect(seen.toSorted()).toEqual(['GET /burst', 'GET /burst', 'POST /burst']);
  }, 240_000);
});
