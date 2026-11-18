import { beforeAll, describe, expect, it } from 'vitest';
import { Simctl, simulatorProvider } from './workspace.js';
import { opsOn, SIM_FIXTURE } from './helpers.js';

/**
 * A launch or a link onto a screen that is not yet still, on a simulator (APPDYNO_IOS_UDID): the fixture's slow-loading
 * screen, started on or linked to, is waited for until its content is there.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const APP = 'dev.appdyno.fixture';

describe.skipIf(!udid)('a launch onto a screen that is not yet still, on a simulator', () => {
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
    return () => t.ctx.close();
  }, 240_000);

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
