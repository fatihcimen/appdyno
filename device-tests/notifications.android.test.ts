import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Adb, androidProvider } from './workspace.js';
import { opsOn, type Answer } from './helpers.js';

/**
 * An app's notifications read as data, on the fixture's conditions screen, which posts its own on its own channel and
 * takes it back (APPDYNO_ANDROID_SERIAL, an emulator or a phone with the fixture of this checkout): read by read_logs
 * and waited for by a flow's step, three times over, and nothing of another app's.
 */
const serial = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const APP = 'dev.appdyno.fixture';
const screen = (title: string) =>
  `appdyno-fixture://open/conditions?title=${encodeURIComponent(title)}&text=${encodeURIComponent('Box #42 arrives tomorrow')}`;

describe.skipIf(!serial)("an app's notifications, read and never posted", () => {
  const { ctx, call } = opsOn(androidProvider(new Adb(), {}), serial, APP);
  const ok = <A extends Answer>(r: A) => {
    expect(r.error ? r.text : '').toBe('');
    return r;
  };
  const tap = async (id: string) =>
    ok(await call('tap_screen', { selector: { id }, read: 'none' }));
  const notifications = () => call('read_logs', { source: 'notifications' });

  beforeAll(async () => {
    ok(await call('launch_app', { read: 'none' }));
  }, 120_000);
  afterAll(async () => {
    await tap('cond_dismiss').catch(() => undefined);
    ctx.close();
  });

  for (const n of [1, 2, 3])
    it(`reads the one the app posts by its title, text, channel and importance, go ${n}`, async () => {
      const title = `Order ${n} shipped`;
      ok(await call('open_link', { url: screen(title), read: 'none' }));
      await tap('cond_notify');
      // an update the system holds a moment among those enqueued shows the one before until it is posted
      const posted = Date.now();
      let r = ok(await notifications());
      while (!r.text.includes(title) && Date.now() - posted < 8_000) r = ok(await notifications());
      console.log(`go ${n}: shown in ${Date.now() - posted} ms`);
      expect(r.text).toMatch(
        new RegExp(`fixture_orders importance 3: "${title}" Box #42 arrives tomorrow`),
      );
      expect(r.data.notifications.filter((x) => !x.dismissed)).toHaveLength(1);
      // another app's are never read, as the dialer's missed call is on an emulator called before
      expect(r.text).not.toMatch(/Missed call|dialer/i);
    });

  it('waits for one in a flow, and says the dismissed one is not kept where history is off', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-notification-'));
    const file = join(dir, 'notify.flow');
    writeFileSync(
      file,
      [
        `app ${APP}`,
        `open_link "${screen('Flow order')}"`,
        'tap id=cond_notify',
        'notification contains="Flow order" timeoutMs=8000',
        '',
      ].join('\n'),
    );
    ok(await call('run_flow', { action: 'run', file }));
    await tap('cond_dismiss');
    const r = ok(await notifications());
    expect(r.data.notifications.filter((x) => !x.dismissed)).toHaveLength(0);
    expect(r.text).toContain('dismissed ones are not kept');
  });
});
