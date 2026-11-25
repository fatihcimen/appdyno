import { beforeAll, describe, expect, it } from 'vitest';
import { Simctl, simulatorProvider, sleep } from './workspace.js';
import { opsOn, SIM_FIXTURE } from './helpers.js';

/**
 * A launch or a link onto a screen that keeps moving, on a simulator (APPDYNO_IOS_UDID): the fixture started on its
 * carousel, as an app whose first screen has one, settles beside it and names it; its slow-loading screen is still
 * waited for until its content is there.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const APP = 'dev.appdyno.fixture';
const ROUNDS = 20;
const MOVING = /\(moving: promo_slide at y \d+-\d+\)/;

describe.skipIf(!udid)('a launch onto a screen that keeps moving, on a simulator', () => {
  const t = opsOn(simulatorProvider(), udid, APP);
  const startOn = (screen: string) =>
    t.call('launch_app', {
      app: APP,
      restart: true,
      env: { APPDYNO_FIXTURE_SCREEN: screen },
      read: 'full',
    });

  beforeAll(async () => {
    await new Simctl().install(udid, SIM_FIXTURE);
    // a runner up and warm, as a session has it after its first seconds: its start, and its first word on the slides'
    // copies, are a session's once, and no launch's settle
    await startOn('web');
    return () => t.ctx.close();
  }, 240_000);

  it(`settles beside the carousel, its settle under 1.5 s, ${String(ROUNDS)} of ${String(ROUNDS)}`, async () => {
    const started = await startOn('copies_carousel');
    expect(started.data).toMatchObject({ settled: true });
    expect(started.text.split('\n')[0]).toMatch(MOVING);
    const s = await t.ctx.session();
    const ms: number[] = [];
    for (let i = 0; i < ROUNDS; i++) {
      await t.call('press_key', { key: 'home', read: 'none' });
      await sleep(300);
      // the settle launch_app runs once the app is in front, timed by itself
      await s.device.launch(APP);
      const from = Date.now();
      const r = await s.settle(200, 3_000);
      ms.push(Date.now() - from);
      expect(r.settled).toBe(true);
      expect(r.moving).toMatch(/^promo_slide/);
      expect(r.screen.list.map((e) => e.label)).toContain('Satır ekle');
    }
    console.log(`settle beside the carousel, ms: ${ms.join(' ')}`);
    expect(Math.max(...ms)).toBeLessThan(1_500);
    const front = await t.call('launch_app', { app: APP });
    expect(front.data).toMatchObject({ settled: true });
    expect(front.text.split('\n')[0]).toMatch(MOVING);
  }, 300_000);

  it('settles a link onto the carousel and names it', async () => {
    await startOn('form');
    const r = await t.call('open_link', {
      url: 'appdyno-fixture://open/copies_carousel',
      read: 'full',
    });
    expect(r.data).toMatchObject({ settled: true });
    expect(r.text.split('\n')[0]).toMatch(MOVING);
    expect(r.text).toContain('Satır ekle');
  }, 120_000);

  it('waits for the slow-loading screen to show its content, a launch and a link (5 of 5 each)', async () => {
    for (let i = 0; i < 5; i++) {
      const launched = await startOn('delayed');
      expect(launched.data).toMatchObject({ settled: true });
      expect(launched.text).toContain('"Loaded"');
      await startOn('form');
      const linked = await t.call('open_link', {
        url: 'appdyno-fixture://open/delayed',
        read: 'full',
      });
      expect(linked.data).toMatchObject({ settled: true });
      expect(linked.text).toContain('"Loaded"');
    }
  }, 300_000);
});
