import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SettingName } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { conditions } from '../../src/index.js';
import { connect } from './shared.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-placed-')));
});

/**
 * An Android device whose fixed place turns on the shell's right to mock a location, as a real one's does, and finds
 * its location switch on already: what it sets and when, in the order it came.
 */
class Placed extends FakeDevice {
  values: Record<string, string> = { mock_location: 'default', location_switch: 'on' };
  /** What a place fixed turns on. */
  onFix: Record<string, string> = { mock_location: 'allow' };
  seen: string[] = [];
  settings = {
    get: (name: SettingName) => {
      const v = this.values[name];
      return v === undefined
        ? Promise.reject(new DeviceError('UNSUPPORTED', `no ${name} here`))
        : Promise.resolve(v);
    },
    set: (name: SettingName, value: string) => {
      this.seen.push(`${name} ${value}`);
      this.values[name] = value;
      return Promise.resolve(undefined);
    },
  };
  setLocation(lat: number, lon: number) {
    Object.assign(this.values, this.onFix);
    this.seen.push('fixed');
    return super.setLocation(lat, lon);
  }
  clearLocation() {
    this.seen.push(`cleared, mock_location ${String(this.values.mock_location)}`);
    return super.clearLocation();
  }
}

describe('what a fixed place turns on', () => {
  it('is written down before the place, what it changed alone, and goes back after it', async () => {
    const d = new Placed();
    const { call } = await connect(d);
    await call('set_device', { name: 'location', value: '41.01,28.98' });
    const held = conditions.read(d.serial) ?? {};
    expect(Object.keys(held)).toEqual(['mock_location', 'location']);
    expect(held.mock_location).toMatchObject({ was: 'default', set: 'allow' });
    await call('set_device', { name: 'location', value: '41.02,28.99' });
    await call('set_device', { name: 'location', value: 'none' });
    expect(d.seen).toEqual([
      'fixed',
      'fixed',
      'cleared, mock_location allow',
      'mock_location default',
    ]);
    expect(conditions.read(d.serial)).toBeUndefined();
  });

  it('goes back at restore, the place first, as its providers go by the right', async () => {
    const d = new Placed();
    d.values.location_switch = 'off';
    d.onFix = { mock_location: 'allow', location_switch: 'on' };
    const { call } = await connect(d);
    await call('set_device', { name: 'location', value: '41.01,28.98' });
    expect((await call('set_device', { name: 'restore' })).text).toBe(
      'restored location: the real one; location_switch: off; mock_location: default',
    );
    expect(d.seen.slice(1)).toEqual([
      'cleared, mock_location allow',
      'location_switch off',
      'mock_location default',
    ]);
    expect(d.values).toEqual({ mock_location: 'default', location_switch: 'off' });
  });

  it('is not left written down where the place changed neither', async () => {
    const d = new FakeDevice();
    const { call } = await connect(d);
    await call('set_device', { name: 'location', value: '41.01,28.98' });
    expect(Object.keys(conditions.read(d.serial) ?? {})).toEqual(['location']);
  });
});
