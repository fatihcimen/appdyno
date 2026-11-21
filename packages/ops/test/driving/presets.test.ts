import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must, type DeviceSettings, type SettingName } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { connect } from './shared.js';

let state = '';
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-presets-'));
  vi.stubEnv('APPDYNO_STATE_DIR', state);
});

/** A device that keeps what is set, and has no network to slow, as a simulator has none. */
class Settings implements DeviceSettings {
  values: Record<string, string> = { dark_mode: 'no', text_size: '1.0', locale: 'en-US' };
  get = (name: SettingName) =>
    name === 'network'
      ? Promise.reject(new DeviceError('UNSUPPORTED', "a simulator uses the Mac's network"))
      : Promise.resolve(must(this.values[name], name));
  set = (name: SettingName, value: string): Promise<undefined> => {
    if (name === 'text_size' && value === 'huge')
      return Promise.reject(new DeviceError('INVALID_ARGUMENT', 'text_size: 0.85 to 2, not huge'));
    this.values[name] = value;
    return Promise.resolve(undefined);
  };
}

describe('a preset of conditions', () => {
  it('sets each through the record restore reads, names what it skipped and what failed, and leaves what it set', async () => {
    const settings = new Settings();
    const { call } = await connect(Object.assign(new FakeDevice(), { settings }));
    const r = await call('set_device', {
      name: 'preset',
      value: 'dark_mode=yes network=slow bogus=1 text_size=huge, locale=tr-TR',
    });
    expect(r.error).toBe(false);
    expect(r.text).toBe(
      [
        'preset: dark_mode: on; locale: tr-TR',
        'put back when this session ends, or by restore; it cannot be kept past the session',
        "skipped: network (a simulator uses the Mac's network); bogus (no condition a preset sets)",
        'failed: text_size (text_size: 0.85 to 2, not huge)',
      ].join('\n'),
    );
    expect(r.data.changed).toEqual({ dark_mode: 'yes', locale: 'tr-TR' });
    expect(r.data.skipped).toHaveLength(2);
    // restore puts back each of them, by the record each was written down in first
    const back = await call('set_device', { name: 'restore' });
    expect(back.text).toContain('dark_mode: off');
    expect(back.text).toContain('locale: en-US');
    expect(settings.values).toEqual({ dark_mode: 'no', text_size: '1.0', locale: 'en-US' });
  });

  it('saves what is set under a name, lists it, and sets it again by that name', async () => {
    const settings = new Settings();
    const { call } = await connect(Object.assign(new FakeDevice(), { settings }));
    expect((await call('set_device', { name: 'preset' })).text).toBe('no preset is saved');
    expect((await call('set_device', { name: 'preset', title: 'night' })).text).toMatch(
      /^INVALID_ARGUMENT: nothing is set to save as a preset/,
    );
    await call('set_device', { name: 'dark_mode', value: 'yes' });
    await call('set_device', { name: 'text_size', value: '1.3' });
    expect((await call('set_device', { name: 'preset', title: 'night' })).text).toBe(
      'saved preset night: dark_mode=on text_size=1.3',
    );
    expect(JSON.parse(readFileSync(join(state, 'presets.json'), 'utf8'))).toEqual({
      night: 'dark_mode=on text_size=1.3',
    });
    expect((await call('set_device', { name: 'preset' })).text).toBe(
      'presets:\nnight: dark_mode=on text_size=1.3',
    );
    await call('set_device', { name: 'restore' });
    const again = await call('set_device', { name: 'preset', value: 'night' });
    expect(again.text.split('\n')[0]).toBe('preset night: dark_mode: on; text_size: 1.3');
    expect(settings.values.text_size).toBe('1.3');
    expect((await call('set_device', { name: 'preset', value: 'day' })).text).toMatch(
      /^INVALID_ARGUMENT: no preset is saved as day: night are/,
    );
    expect(
      (await call('set_device', { name: 'preset', value: 'dark_mode=on', title: 'a/b' })).text,
    ).toMatch(/^INVALID_ARGUMENT: a preset's name is letters/);
  });
});
