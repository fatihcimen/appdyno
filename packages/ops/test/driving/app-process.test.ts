import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type DeviceSettings, type SettingName } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { connect } from './shared.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-process-')));
});

/** A phone's process control as devicectl gives it: a stopped process reads as one this tool stopped. */
class Phone implements DeviceSettings {
  stopped = new Set<string>();
  sent: string[] = [];
  get = (name: SettingName, app?: string) =>
    name === 'suspended'
      ? Promise.resolve(app && this.stopped.has(app) ? 'on' : 'off')
      : Promise.reject(new DeviceError('UNSUPPORTED', `no ${name}`));
  set = (name: SettingName, value: string, app?: string) => {
    if (name !== 'suspended' || !app) return Promise.reject(new DeviceError('UNSUPPORTED', name));
    this.sent.push(`${value} ${app}`);
    if (value === 'on') this.stopped.add(app);
    else this.stopped.delete(app);
    return Promise.resolve(value === 'on' ? 'its process 501 is stopped' : undefined);
  };
}

const phone = () => {
  const settings = new Phone();
  const device = Object.assign(new FakeDevice(), { settings });
  Object.assign(device.apps, {
    signal: (app: string, signal: string) => Promise.resolve(`sent ${signal} to ${app} (pid 501)`),
    awaitExit: (app: string, ms: number) =>
      Promise.resolve(`${app} (pid 501) ended by signal 15 (SIGTERM), within ${String(ms)} ms`),
  });
  return { settings, device };
};

describe("manage_app on an app's process", () => {
  it('suspends it written down first, and restore sets it going again', async () => {
    const { settings, device } = phone();
    const { call } = await connect(device);
    const r = await call('manage_app', { action: 'suspend' });
    expect(r.error).toBe(false);
    expect(r.text).toMatch(/^suspended dev\.app; its process 501 is stopped; put back when/);
    expect((await call('manage_app', { action: 'suspend' })).text).toBe(
      'dev.app was suspended already',
    );
    const back = await call('set_device', { name: 'restore' });
    expect(back.text).toBe('restored suspended: off');
    // a second stop of a stopped process changes nothing, as the phone's do not nest
    expect(settings.sent).toEqual(['on dev.app', 'on dev.app', 'off dev.app']);
    expect((await call('set_device', { name: 'restore' })).text).toBe('nothing was changed');
  });

  it('resumes what it suspended, leaving nothing to put back, and an app it did not as well', async () => {
    const { settings, device } = phone();
    const { call } = await connect(device);
    await call('manage_app', { action: 'suspend' });
    expect((await call('manage_app', { action: 'resume' })).text).toBe('resumed dev.app');
    expect((await call('set_device', { name: 'restore' })).text).toBe('nothing was changed');
    expect((await call('manage_app', { action: 'resume', app: 'dev.other' })).text).toBe(
      'resumed dev.other',
    );
    expect(settings.sent).toEqual(['on dev.app', 'off dev.app', 'off dev.other']);
  });

  it('sends a signal, SIGTERM unless named, and waits for the end within a client call', async () => {
    const { device } = phone();
    const { call } = await connect(device);
    expect((await call('manage_app', { action: 'signal' })).text).toBe(
      'sent SIGTERM to dev.app (pid 501)',
    );
    expect((await call('manage_app', { action: 'signal', args: ['SIGUSR1'] })).text).toBe(
      'sent SIGUSR1 to dev.app (pid 501)',
    );
    expect((await call('manage_app', { action: 'await_exit' })).text).toBe(
      'dev.app (pid 501) ended by signal 15 (SIGTERM), within 40000 ms',
    );
  });

  it('is refused where the device has no process control, by the code a device gives', async () => {
    // a device whose apps take no signal and wait for no end: an Android phone's, a simulator's
    const { call } = await connect(
      Object.assign(new FakeDevice(), { apps: { opener: () => Promise.resolve(undefined) } }),
    );
    for (const action of ['signal', 'await_exit']) {
      const r = await call('manage_app', { action });
      expect([r.error, r.data.code]).toEqual([true, 'UNSUPPORTED']);
      expect(r.text).toMatch(/: an iPhone does/);
    }
  });
});

describe('open_link with restart', () => {
  it('ends the app first, so that the link starts it, and says so', async () => {
    const { device } = phone();
    const stopped: string[] = [];
    const terminate = device.terminate.bind(device);
    device.terminate = (app: string) => {
      stopped.push(app);
      return terminate(app);
    };
    const { call } = await connect(device);
    const r = await call('open_link', {
      url: 'https://example.com/a',
      restart: true,
      read: 'none',
    });
    expect(stopped).toEqual(['dev.app']);
    expect(r.done).toMatch(/, in a fresh start of dev\.app$/);
  });
});
