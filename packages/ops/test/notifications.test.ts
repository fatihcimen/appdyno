import type { NotificationsAnswer } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { NotificationsOut } from '../src/diagnose-schemas.js';
import { connect } from './truth-client.js';

/** A device that reads the notifications the app posted as `posted` says, and writes down whose it was asked for. */
function reading(posted: NotificationsAnswer) {
  const device = new FakeDevice();
  const asked: string[] = [];
  Object.assign(device, {
    notifications: (app: string) => {
      asked.push(app);
      return Promise.resolve(posted);
    },
  });
  return { device, asked };
}

const POSTED: NotificationsAnswer = {
  notifications: [
    {
      at: '2026-11-21T16:55:42.402Z',
      title: 'Order shipped',
      text: 'Box #42 arrives tomorrow, code gizli-kod-9911',
      channel: 'fixture_orders',
      importance: 3,
    },
    { title: 'Sale', text: 'Half off', channel: 'promotions', importance: 2 },
    { channel: 'fixture_orders', dismissed: true },
  ],
  source: "the notification manager's dump",
};

describe('read_logs source notifications', () => {
  it("reads the selected app's own, each by its line, secrets hidden as a log's are", async () => {
    const { device, asked } = reading(POSTED);
    const { call } = await connect(device, { secrets: ['gizli-kod-9911'] });
    const r = await call('read_logs', { source: 'notifications' });
    expect(asked).toEqual(['dev.app']);
    expect(r.text.split('\n')).toEqual([
      "3 notifications of dev.app from the notification manager's dump",
      'shown 2026-11-21T16:55:42.402Z fixture_orders importance 3: "Order shipped" Box #42 arrives tomorrow, code •••',
      'shown promotions importance 2: "Sale" Half off',
      'dismissed fixture_orders: its words are not kept',
    ]);
    expect(NotificationsOut.parse(r.structuredContent).notifications).toHaveLength(3);
    expect(JSON.stringify(r.structuredContent)).not.toContain('gizli-kod-9911');
  });

  it('keeps those whose title, text or channel has contains, the newest within limit, and says what was not kept', async () => {
    const { device } = reading({ ...POSTED, note: 'dismissed ones are not kept' });
    const { call } = await connect(device);
    const r = await call('read_logs', { source: 'notifications', contains: 'ORDER', limit: 1 });
    expect(r.text.split('\n')).toEqual([
      `1 notification with "ORDER" of dev.app from the notification manager's dump`,
      'dismissed ones are not kept',
      'dismissed fixture_orders: its words are not kept',
    ]);
  });

  it('is refused where the device reads none, and for an app not allowed', async () => {
    const { call } = await connect(new FakeDevice());
    const r = await call('read_logs', { source: 'notifications' });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("this device's notifications are not read here");
    const { call: allowed } = await connect(reading(POSTED).device, { apps: ['dev.app'] });
    expect(
      (await allowed('read_logs', { source: 'notifications', app: 'com.other' })).isError,
    ).toBe(true);
  });
});
