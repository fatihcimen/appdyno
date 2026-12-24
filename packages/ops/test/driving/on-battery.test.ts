import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DeviceSettings, SettingName } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Session } from '../../src/session.js';
import { holdingCondition } from '../../src/conditions-change.js';
import { conditions } from '../../src/conditions-kept.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { connect } from './shared.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-battery-')));
});

/** A device on its charger, whose power states unplug it as Android's do, and that says each command it was given. */
function charged() {
  const values: Record<string, string> = {
    battery: 'default (now 100)',
    doze: 'off (now ACTIVE)',
    battery_saver: 'default (now off)',
    standby_bucket: 'active',
  };
  const sent: string[] = [];
  const settings: DeviceSettings = {
    get: (name: SettingName, app?: string) =>
      name === 'standby_bucket' && !app
        ? Promise.reject(new DeviceError('INTERNAL', 'no app'))
        : Promise.resolve(values[name] ?? 'none'),
    set: (name: SettingName, value: string, app?: string) => {
      sent.push(`${name} ${value}${app ? ` ${app}` : ''}`);
      if (name === 'battery') {
        values.battery =
          value === 'unplugged' ? '100' : value.startsWith('default') ? 'default (now 100)' : value;
        return Promise.resolve(undefined);
      }
      const head = value.split(' (')[0] ?? value;
      values[name] = name === 'doze' ? `${head} (now ${head === 'on' ? 'IDLE' : 'ACTIVE'})` : value;
      return Promise.resolve(undefined);
    },
  };
  return { device: Object.assign(new FakeDevice(), { settings }), values, sent };
}

describe('what holds only on battery', () => {
  it('writes the charger down once, before the first state, and puts it back after them all', async () => {
    const { device, values, sent } = charged();
    const { call } = await connect(device);
    await call('set_device', { name: 'doze', value: 'on' });
    await call('set_device', { name: 'battery_saver', value: 'on' });
    expect(Object.keys(conditions.read(device.serial) ?? {})).toEqual([
      'battery',
      'doze',
      'battery_saver',
    ]);
    // unplugged before each state is set, after its charger is written down
    expect(sent).toEqual(['battery unplugged', 'doze on', 'battery unplugged', 'battery_saver on']);
    const back = await call('set_device', { name: 'restore' });
    expect(back.data.notRestored).toBeUndefined();
    // newest first: each state while the device still reads unplugged, the charger last, and no unplug
    expect(sent.slice(4)).toEqual([
      'battery_saver default (now off)',
      'doze off (now ACTIVE)',
      'battery default (now 100)',
    ]);
    expect(values.battery).toBe('default (now 100)');
    expect(conditions.read(device.serial)).toBeUndefined();
  });

  it('unplugs for no state turned off, puts the charger back for one that did not move, and writes none down for one held already', async () => {
    const { device, values, sent } = charged();
    const { call } = await connect(device);
    const r = await call('set_device', { name: 'doze', value: 'off' });
    expect(r.text).toBe('doze reads off (now ACTIVE), as before: nothing changed');
    expect(sent).toEqual(['doze off']);
    values.standby_bucket = 'rare';
    await call('set_device', { name: 'standby_bucket', value: 'rare' });
    expect(sent.slice(1)).toEqual([
      'battery unplugged',
      'standby_bucket rare dev.app',
      'battery default (now 100)',
    ]);
    expect([conditions.read(device.serial), values.battery]).toEqual([
      undefined,
      'default (now 100)',
    ]);
    await call('set_device', { name: 'battery', value: '50' });
    await call('set_device', { name: 'doze', value: 'on' });
    expect(conditions.read(device.serial)?.battery?.was).toBe('default (now 100)');
  });

  it("holds an app's own state for the app named, or the selected one, and refuses one with neither", async () => {
    const { device, sent } = charged();
    const { call } = await connect(device);
    await call('set_device', { name: 'standby_bucket', value: 'rare' });
    expect(sent).toEqual(['battery unplugged', 'standby_bucket rare dev.app']);
    expect(conditions.read(device.serial)?.standby_bucket?.app).toBe('dev.app');
    const none = await connect(charged().device, { defaults: { app: '' } });
    const r = await none.call('set_device', { name: 'background', value: 'restricted' });
    expect([r.error, r.text]).toEqual([true, expect.stringContaining('give app')]);
  });
});

describe('a measure that unplugs the device for its time', () => {
  it('keeps the charger written down where the device was lost before it could be put back', async () => {
    const { device, values } = charged();
    const s = new Session(device, 'dev.app');
    const lost = holdingCondition(s, 'battery', () => {
      values.battery = '100';
      device.settings.get = () => Promise.reject(new DeviceError('DEVICE_GONE', 'offline'));
      return Promise.reject(new DeviceError('DEVICE_GONE', 'offline'));
    });
    await expect(lost).rejects.toThrow('offline');
    expect(conditions.read(device.serial)?.battery?.was).toBe('default (now 100)');
  });

  it('leaves nothing written down once the device reads as before', async () => {
    const { device } = charged();
    await holdingCondition(new Session(device, 'dev.app'), 'battery', () => Promise.resolve());
    expect(conditions.read(device.serial)).toBeUndefined();
  });
});
