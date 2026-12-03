import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inCall, type DeviceProvider, type DeviceSettings, type SettingName } from '@appdyno/core';
import { DeviceError, LOCKED_HINT } from '@appdyno/protocol';
import { opCaller } from '@appdyno/testing/calls.js';
import { asHost } from '@appdyno/testing/fake-host.js';
import { fakeSecretTool } from '@appdyno/testing/fake-secrets.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_POLICY, opsFor, ServerContext, type Policy } from '../src/index.js';
import { passcodeTool, UNLOCKED } from '../src/passcode.js';

// the store's fakes speak the Mac's commands: on Linux the store would take its secret service's
asHost('darwin');

const SERIAL = 'phone-1';
const PASSCODE = '246810';
const BY_SETTINGS: readonly string[] = ['web_inspector', 'auto_lock', 'assistive_touch'];

/**
 * An iPhone whose Settings app holds these conditions, as the runner reads and sets them there: a change of the whole
 * phone's language restarts it, and it comes back on its lock screen behind its passcode.
 */
function phone() {
  const device = new FakeDevice(SERIAL);
  const held: Record<string, string> = {
    web_inspector: 'off',
    auto_lock: '30s',
    assistive_touch: 'off',
    locale: 'tr_TR (languages tr-TR, en-TR)',
    keyboards: 'tr_TR@sw=Turkish-Q;hw=Automatic, emoji@sw=Emoji',
  };
  /** `breaks`: the next language change stops after its language and keyboard came, as a runner that did not come back. */
  const lock = { locked: false, relocks: true, stuck: new Set<string>(), opened: 0, breaks: false };
  const inSettingsApp = (name: SettingName, app?: string) =>
    BY_SETTINGS.includes(name) || name === 'keyboards' || (name === 'locale' && app === '');
  const locked = () => {
    if (lock.locked)
      throw new DeviceError(
        'DEVICE_LOCKED',
        `${SERIAL} is locked behind its passcode`,
        LOCKED_HINT,
      );
  };
  const settings: DeviceSettings = {
    inSettingsApp,
    get: (name, app) =>
      Promise.resolve().then(() => {
        if (!inSettingsApp(name, app)) return 'none';
        locked();
        return held[name] ?? '';
      }),
    set: (name, value) =>
      Promise.resolve().then(() => {
        locked();
        if (lock.stuck.has(name)) return undefined;
        const keyboards = (held.keyboards ?? '').split(', ');
        if (name === 'keyboards') {
          held.keyboards = keyboards.filter((k) => value.split(', ').includes(k)).join(', ');
          return undefined;
        }
        const whole = name === 'locale' && !value.includes('(languages');
        held[name] = whole ? `${value.replace('-', '_')} (languages ${value})` : value;
        // a language added brings its keyboard, which its removal leaves
        const base = value.slice(0, 2);
        if (name === 'locale' && !keyboards.some((k) => k.startsWith(`${base}_`)))
          held.keyboards = [...keyboards, `${value.slice(0, 5).replace('-', '_')}@sw=${base}`].join(
            ', ',
          );
        if (name === 'locale' && lock.breaks) {
          lock.breaks = false;
          throw new DeviceError('INTERNAL', 'the runner did not come back');
        }
        // the phone restarted for its language, on its lock screen
        if (name === 'locale') lock.locked = lock.relocks;
        return undefined;
      }),
  };
  Object.assign(device, {
    settings,
    typePasscode: async (secret: () => Promise<string>) => {
      if (!lock.locked) return 'not locked';
      lock.locked = (await secret()) !== PASSCODE;
      if (!lock.locked) lock.opened++;
      return lock.locked ? 'still locked' : 'unlocked';
    },
  });
  return { device, held, lock };
}

function serverOf(device: FakeDevice, policy: Partial<Policy> = {}) {
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  };
  const ctx = new ServerContext({ ...DEFAULT_POLICY, ...policy }, [provider], { app: 'dev.app' });
  return { ctx, call: opCaller(opsFor(ctx)) };
}

beforeEach(() => {
  const state = mkdtempSync(join(tmpdir(), 'appdyno-settings-app-'));
  vi.stubEnv('APPDYNO_STATE_DIR', state);
  passcodeTool(fakeSecretTool(), join(state, 'passcode'));
});
afterEach(() => {
  vi.unstubAllEnvs();
  passcodeTool(() => Promise.reject(new Error('no store outside a test')));
});

describe('conditions an iPhone holds in its Settings app', () => {
  it('reads one, sets it, puts back exactly what it read, and reads it again', async () => {
    const { device, held } = phone();
    const { call } = serverOf(device);
    expect((await call('set_device', { name: 'auto_lock' })).text).toBe('auto_lock: 30s');
    const set = await call('set_device', { name: 'auto_lock', value: 'never' });
    expect(set).toMatchObject({ error: false, data: { reads: { auto_lock: 'never' } } });
    expect(held.auto_lock).toBe('never');
    const back = await call('set_device', { name: 'restore' });
    expect(back.text).toContain('restored auto_lock: 30s');
    expect(back.data).toMatchObject({ reads: { auto_lock: '30s' } });
    expect(held.auto_lock).toBe('30s');
  });

  it('says plainly what a put back that did not take reads now', async () => {
    const { device, held, lock } = phone();
    const { call } = serverOf(device);
    await call('set_device', { name: 'web_inspector', value: 'on' });
    lock.stuck.add('web_inspector');
    const back = await call('set_device', { name: 'restore' });
    expect(back.text).toContain('could not restore web_inspector (was off): it reads on');
    expect(held.web_inspector).toBe('on');
    // still written down: the next restore tries it again
    lock.stuck.clear();
    expect((await call('set_device', { name: 'restore' })).text).toContain(
      'restored web_inspector: off',
    );
  });

  it("comes back past the lock screen a language's restart left, by the saved passcode, both ways", async () => {
    const { device, held, lock } = phone();
    const { call } = serverOf(device);
    await call('set_device', { name: 'passcode', value: PASSCODE });
    const set = await call('set_device', { name: 'locale', value: 'en-US', app: '' });
    expect(set.error).toBe(false);
    expect(set.text.split(UNLOCKED)).toHaveLength(2);
    expect(set.data).toMatchObject({ reads: { locale: 'en_US (languages en-US)' } });
    const back = await call('set_device', { name: 'restore' });
    expect(back.text).toContain('restored locale: tr_TR (languages tr-TR, en-TR)');
    expect(held.locale).toBe('tr_TR (languages tr-TR, en-TR)');
    expect(lock.opened).toBe(2);
  });

  it("puts back the language and the keyboard it brought after a change that stopped midway, as the iPhone suite's afterAll does", async () => {
    const { device, held, lock } = phone();
    Object.assign(lock, { relocks: false, breaks: true });
    const { call } = serverOf(device);
    const was = { locale: held.locale, keyboards: held.keyboards };
    // German has no words here: the person's yes to it, as the suite gives it in that one call
    const set = await inCall({ ask: () => Promise.resolve(true) }, () =>
      call('set_device', { name: 'locale', value: 'de-DE', app: '' }),
    );
    expect(set).toMatchObject({ error: true, data: { code: 'INTERNAL' } });
    expect(held.keyboards).toBe(`${String(was.keyboards)}, de_DE@sw=de`);
    const back = await call('set_device', { name: 'restore' });
    expect(back.text).toBe(
      `restored locale: ${String(was.locale)}; keyboards: ${String(was.keyboards)}`,
    );
    expect(held).toMatchObject(was);
  });

  it('refuses the lock it cannot open with none saved, and keeps what to put back', async () => {
    const { device, lock } = phone();
    const { call } = serverOf(device);
    const set = await call('set_device', { name: 'locale', value: 'en-US', app: '' });
    expect(set).toMatchObject({ error: true, data: { code: 'DEVICE_LOCKED' } });
    // a person opened it, and the put back restarts it open
    Object.assign(lock, { locked: false, relocks: false });
    expect((await call('set_device', { name: 'restore' })).text).toContain(
      'restored locale: tr_TR (languages tr-TR, en-TR)',
    );
  });

  it('opens Settings for them only where the server lets the app be left, and Settings be opened', async () => {
    const { device, held } = phone();
    const noHome = serverOf(device, { allowHome: false });
    for (const name of BY_SETTINGS) {
      const r = await noHome.call('set_device', { name, value: 'on' });
      expect(r, name).toMatchObject({ error: true, data: { code: 'POLICY_DENIED' } });
      expect(r.text).toContain('Settings is off on this server');
    }
    const apps = serverOf(device, { apps: ['dev.app'] });
    const r = await apps.call('set_device', { name: 'locale', app: '' });
    expect(r).toMatchObject({ error: true, data: { code: 'POLICY_DENIED' } });
    expect(r.text).toContain('Settings is an app of its own');
    expect(held).toMatchObject({ web_inspector: 'off', locale: 'tr_TR (languages tr-TR, en-TR)' });
  });
});
