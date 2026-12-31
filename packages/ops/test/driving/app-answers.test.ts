import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DeviceSettings, SettingName } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { conditions } from '../../src/conditions-kept.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { connect } from './shared.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-answers-')));
});

/** A device whose app's answers and links read as kept, and that says what it was asked to set, and for which app. */
function answering(refused?: string) {
  const values: Record<string, string> = {
    permissions: 'ACCESS_FINE_LOCATION: denied user-set user-fixed',
    app_links: 'allowed true; example.com approved',
  };
  const sent: string[] = [];
  const settings: DeviceSettings = {
    get: (name: SettingName) =>
      refused
        ? Promise.reject(new DeviceError('UNSUPPORTED', refused))
        : Promise.resolve(values[name] ?? 'none'),
    set: (name: SettingName, value: string, app?: string) => {
      sent.push(`${name} ${value} ${app ?? ''}`);
      if (value.startsWith('reset ')) values.permissions = 'ACCESS_FINE_LOCATION: never asked';
      else if (value === 'verify') values.app_links = 'allowed true; example.com refused';
      else values[name] = value;
      return Promise.resolve(value === 'verify' ? 'example.com: 1024 (refused)' : undefined);
    },
  };
  const device = Object.assign(new FakeDevice(), { settings });
  device.apps = Object.assign(device.apps, {
    links: () => Promise.resolve([{ url: 'https://example.com', kind: 'domain', state: '1024' }]),
  });
  return { device, values, sent };
}

describe("an app's answers and links, put back", () => {
  it('takes a permission back to never asked once allowed, and puts the answers back at restore', async () => {
    const { device, values, sent } = answering();
    const { call } = await connect(device, { policy: { allowDataLoss: 'virtual' } });
    const r = await call('manage_app', { action: 'reset_permission', service: 'location' });
    expect(r.text).toMatch(/^location of dev\.app is as never asked: put back when/);
    expect(sent).toEqual(['permissions reset location dev.app']);
    expect(conditions.read(device.serial)?.permissions).toMatchObject({ app: 'dev.app' });
    const again = await call('manage_app', { action: 'reset_permission', service: 'location' });
    expect(again.text).toBe('location of dev.app was never asked: nothing changed');
    await call('set_device', { name: 'restore' });
    expect(values.permissions).toBe('ACCESS_FINE_LOCATION: denied user-set user-fixed');
  });

  it('asks the person first, as a revoke does, and a device with none to reset says so before it asks', async () => {
    const { device, sent } = answering();
    const { call } = await connect(Object.assign(device, { virtual: false }), {
      policy: { asks: 'person' },
    });
    const r = await call('manage_app', { action: 'reset_permission', service: 'location' });
    expect([r.error, r.text]).toEqual([
      true,
      expect.stringContaining('PERMISSION_REQUIRED: manage_app revoke asks the person first'),
    ]);
    expect(sent).toEqual([]);
    const ios = await connect(answering("permissions is Android's: iOS has none to set").device);
    const refused = await ios.call('manage_app', {
      action: 'reset_permission',
      service: 'location',
    });
    expect(refused.text).toContain("permissions is Android's");
  });

  it('verifies App Links again with the list after, and puts back what the verification moved', async () => {
    const { device, values } = answering();
    const { call } = await connect(device);
    const r = await call('open_link', { links: 'dev.app', verify: true });
    expect(r.text).toMatch(/^verified again: example\.com: 1024 \(refused\); put back when/);
    expect(r.text).toContain('domain https://example.com: 1024');
    await call('set_device', { name: 'restore' });
    expect(values.app_links).toBe('allowed true; example.com approved');
  });
});
