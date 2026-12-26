import { beforeAll, describe, expect, it } from 'vitest';
import { Simctl, simulatorProvider } from './workspace.js';
import { opsOn, SIM_FIXTURE } from './helpers.js';

/**
 * A web view whose page joins the tree seconds after it shows, on a simulator (APPDYNO_IOS_UDID): the fixture's article
 * comes 4 s after its view, and its words join the tree 2 to 3 s later, as an encyclopedia app's came 5 to 7 s after a
 * tap, a link in it or a deep link, on iOS 27.2. Each answer is the page, and one the page comes too late for says so.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const APP = 'dev.appdyno.fixture';
const ROUNDS = 3;
const LOADING = 'the web page was still loading';

describe.skipIf(!udid)('a web page that comes seconds after its view, on a simulator', () => {
  const t = opsOn(simulatorProvider(), udid, APP);
  const startOn = (screen: string, env: Record<string, string> = {}) =>
    t.call('launch_app', {
      app: APP,
      restart: true,
      env: { APPDYNO_FIXTURE_SCREEN: screen, ...env },
      read: 'full',
    });

  beforeAll(async () => {
    await new Simctl().install(udid, SIM_FIXTURE);
    // a runner up and warm: what reads a web view is the runner, and its start is no page's wait
    await startOn('web');
    return () => t.ctx.close();
  }, 240_000);

  /** A call's answer, and the seconds it took. */
  const timed = async <T extends { text: string }>(call: () => Promise<T>) => {
    const from = Date.now();
    const r = await call();
    return { ...r, s: ((Date.now() - from) / 1000).toFixed(1) };
  };
  const tap = (text: string) => () => t.call('tap_screen', { selector: { text }, read: 'full' });
  const link = () =>
    t.call('open_link', { url: 'appdyno-fixture://open/web_slow_open', read: 'full' });

  it(`answers a launch, a link in the page, a tap and a deep link with the page, ${String(ROUNDS)} of ${String(ROUNDS)}`, async () => {
    const said: string[] = [];
    const missed: string[] = [];
    for (let i = 1; i <= ROUNDS; i++) {
      const launched = await timed(() => startOn('web_slow_open'));
      const next = await timed(tap('Next article'));
      await startOn('web_slow');
      const tapped = await timed(tap('Open article'));
      await startOn('form');
      const linked = await timed(link);
      for (const [what, r, words] of [
        ['launch', launched, 'First article'],
        ['link in the page', next, 'Second article'],
        ['tap', tapped, 'First article'],
        ['deep link', linked, 'First article'],
      ] as const) {
        said.push(`${what} ${String(i)}, ${r.s} s: ${r.text.split('\n')[0] ?? ''}`);
        if (!r.text.includes(words) || r.text.includes(LOADING))
          missed.push(`${what} ${String(i)}`);
      }
    }
    console.log(said.join('\n'));
    expect(missed).toEqual([]);
  }, 600_000);

  it('says the page was still loading where it comes after the wait, a tap and a link', async () => {
    const late = { APPDYNO_FIXTURE_WEB_PAGE_MS: '15000' };
    await startOn('web_slow', late);
    const tapped = await timed(tap('Open article'));
    await startOn('form', late);
    const linked = await timed(link);
    for (const [what, r] of [
      ['tap', tapped],
      ['link', linked],
    ] as const)
      console.log(`${what}, ${r.s} s: ${r.text.split('\n')[0] ?? ''}`);
    for (const r of [tapped, linked]) {
      expect(r.text.split('\n')[0]).toContain(LOADING);
      expect(r.data).toMatchObject({ settled: false });
    }
  }, 240_000);
});
