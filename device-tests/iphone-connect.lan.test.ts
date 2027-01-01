import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ServerContext } from '@appdyno/ops';
import { linkedClient } from '@appdyno/testing/calls.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { IPHONE_FIXTURE, ok, runnerPhones, SUITE_POLICY, toolCaller } from './helpers.js';
import { Devicectl, sleep as pause, type IosPhoneDevice } from './workspace.js';

/**
 * An iPhone connected to appdyno's proxy by an agent's own calls, on the phone APPDYNO_CONNECT_IPHONE names, on this
 * Mac's Wi-Fi, with no passcode and the signed fixture (APPDYNO_IPHONE_FIXTURE_APP). It sets the phone's Wi-Fi proxy and
 * installs and trusts a certificate, so its owner names it for this alone, and no sweep runs it: its server
 * asks first, as with `--ask`, and the suite's answer to the question is that person's yes. While it runs the whole phone goes through this Mac, for a minute or two; only
 * the fixture is opened, and one request of its own to example.com is looked at. A no changes nothing; and after `stop`
 * the proxy reads as it did and the certificate is gone.
 */
const PHONE = process.env.APPDYNO_CONNECT_IPHONE ?? '';
const APP = 'dev.appdyno.fixture';
const SITE = 'https://example.com/';

describe.runIf(PHONE && IPHONE_FIXTURE)('an iPhone connected to the proxy by an agent', () => {
  const kept = mkdtempSync(join(tmpdir(), 'appdyno-connect-'));
  const ctx = new ServerContext({ ...SUITE_POLICY, asks: 'person' }, [runnerPhones()], {
    device: PHONE,
    app: APP,
    storage: { measurements: kept, perf: kept },
  });
  const asked: string[] = [];
  let answer: 'accept' | 'decline' = 'decline';
  let client: Awaited<ReturnType<typeof linkedClient>>;
  const call = toolCaller(() => client);
  const net = (action: string, more: Record<string, unknown> = {}) =>
    call('capture_network', { action, ...more });
  const phone = async () => (await ctx.session()).device as IosPhoneDevice;
  /** What the phone's own Settings say of its proxy. */
  const proxy = async () => (await (await phone()).settings.wifi?.())?.proxy;
  /** One request of the fixture's, its own ask for the local network answered where it has one. */
  const fetchOnce = async () => {
    await call('tap_screen', { selector: { id: 'fetch' }, read: 'none' });
    await pause(2_000);
    const alert = await call('answer_alert', {});
    if (alert.text.includes('appdyno fixture')) {
      await call('answer_alert', { answer: 'allow', read: 'none' });
      await call('tap_screen', { selector: { id: 'fetch' }, read: 'none' });
    }
  };
  let was: string | undefined;

  beforeAll(async () => {
    await new Devicectl(PHONE).install(IPHONE_FIXTURE);
    client = await linkedClient(ctx, undefined, (question) => {
      asked.push(question);
      return answer;
    });
    was = await proxy();
  }, 240_000);
  afterAll(async () => {
    await ctx.end();
    ctx.close();
  }, 240_000);

  it('changes nothing on a no', async () => {
    const r = await net('start', { via: 'proxy', bodies: true });
    expect(r.text).toMatch(/^PERMISSION_REQUIRED: /);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatch(/install the certificate appdyno – .+\?/);
    expect(await proxy()).toBe(was);
  }, 240_000);

  it('sets the proxy, installs and trusts the certificate on one yes, and reads HTTPS whole', async () => {
    answer = 'accept';
    const began = Date.now();
    ok(await net('start', { via: 'proxy', bodies: true }));
    ok(await call('set_device', { name: 'certificate', value: 'appdyno' }));
    console.log(`connected in ${String(Math.round((Date.now() - began) / 1_000))} s`);
    // the no before it, and one yes for both
    expect(asked).toHaveLength(2);
    const env = { APPDYNO_FIXTURE_SCREEN: 'network', APPDYNO_FIXTURE_FETCH_URL: SITE };
    ok(await call('launch_app', { app: APP, restart: true, env }));
    await fetchOnce();
    const read = () => net('check', { contains: SITE, method: 'GET', status: '200' });
    await expect
      .poll(async () => (await read()).error, { timeout: 20_000, interval: 1_000 })
      .toBe(false);
  }, 300_000);

  it('puts the proxy back and takes the certificate off as the capture stops', async () => {
    const stopped = ok(await net('stop'));
    console.log(stopped.text);
    expect(await proxy()).toBe(was);
    const seen = await call('set_device', { name: 'certificate' });
    console.log(seen.text);
    expect(seen.text).not.toMatch(/appdyno – /);
  }, 240_000);
});
