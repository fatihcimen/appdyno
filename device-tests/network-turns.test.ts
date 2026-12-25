import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { checkedOps } from '@appdyno/testing/calls.js';
import { opCaller, SIM_FIXTURE, type Call } from './helpers.js';
import { screenSays } from './net-servers.js';
import { androidProvider, Simctl, simulatorProvider } from './workspace.js';

/**
 * One request answered 401, 500 and then 201, kept in a file and given back in that order, by the probe in the fixture
 * on an emulator (APPDYNO_ANDROID_SERIAL) or a simulator (APPDYNO_IOS_UDID): each answer once with nothing let out after
 * the last, over a start of the app in between; and with the network left on, the last from then on.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const emulator = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const serial = emulator || udid;
const APP = 'dev.appdyno.fixture';
const STATUSES = [401, 500, 201];
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-turns-')));
process.env.APPDYNO_STATE_DIR = join(dir, 'state');

/** A server that answers each request to pay by its turn, and counts them. */
async function payServer() {
  let asked = 0;
  const web = createServer((_, res) => {
    const status = STATUSES[asked++] ?? 418;
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status }));
  });
  await new Promise<void>((r) => web.listen(0, '127.0.0.1', r));
  return {
    port: (web.address() as AddressInfo).port,
    asked: () => asked,
    close: () => {
      web.closeAllConnections();
      web.close();
    },
  };
}

describe.skipIf(!serial)("a request's answers given back in the order it got them", () => {
  const ctx = new ServerContext(
    DEFAULT_POLICY,
    [emulator ? androidProvider() : simulatorProvider()],
    { device: serial, app: APP },
  );
  const call = opCaller(checkedOps(ctx));
  const ok: Call = async (name, args = {}) => {
    const r = await call(name, args);
    expect(r.error ? r.text : '').toBe('');
    return r;
  };
  let web: Awaited<ReturnType<typeof payServer>>;
  let url = '';
  /** What the screen says of the next request to pay, by a client that tells a 4xx as an answer, not as a failure. */
  const paid = async () =>
    (await screenSays(ok, url, emulator ? 'okhttp' : 'fetch', /(fetched \d+|failed: [^\n"]*)/))
      .said;

  // where a saved file goes, and is read from by its name
  const cwd = process.cwd();

  beforeAll(async () => {
    web = await payServer();
    url = `http://${emulator ? '10.0.2.2' : '127.0.0.1'}:${String(web.port)}/v1/pay`;
    if (!emulator) await new Simctl().install(serial, SIM_FIXTURE);
    await ok('launch_app');
    process.chdir(dir);
  }, 240_000);
  afterAll(async () => {
    await call('capture_network', { action: 'stop' });
    await ctx.end();
    ctx.close();
    web.close();
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });

  it('gives each once, over a start of the app, and lets nothing out after the last', async () => {
    await ok('capture_network', { action: 'start', via: 'probe', app: APP });
    const said = [await paid(), await paid(), await paid()];
    expect(said).toEqual(STATUSES.map((s) => `fetched ${String(s)}`));
    await ok('capture_network', { action: 'read', save: 'pay.har' });
    await ok('capture_network', { action: 'stop' });

    const mocked = await ok('capture_network', {
      action: 'mock',
      app: APP,
      from: 'pay.har',
      unmatched: 'fail',
    });
    console.log(mocked.text);
    const again = [await paid()];
    await ok('launch_app', { restart: true });
    again.push(await paid(), await paid(), await paid());
    expect(again.slice(0, 3)).toEqual(said);
    expect(again[3]).toMatch(/^failed: /);
    expect(web.asked(), 'what reached the server').toBe(STATUSES.length);
    await ok('capture_network', { action: 'stop' });
  }, 240_000);

  it('goes on with the last where the network is left on', async () => {
    await ok('capture_network', { action: 'mock', app: APP, from: 'pay.har' });
    const again = [await paid(), await paid(), await paid(), await paid()];
    expect(again).toEqual([401, 500, 201, 201].map((s) => `fetched ${String(s)}`));
    expect(web.asked(), 'what reached the server').toBe(STATUSES.length);
  }, 240_000);
});
