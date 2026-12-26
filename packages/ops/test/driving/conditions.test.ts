import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  must,
  type CallAct,
  type DeviceSettings,
  type SettingName,
  type Push,
  type PushRoute,
  type VirtualDevices,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { connect } from './shared.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-driving-')));
});

describe('device conditions', () => {
  class Settings implements DeviceSettings {
    values: Record<string, string> = { dark_mode: 'no', text_size: '1.0' };
    failing = false;
    pushed: unknown[] = [];
    get = (name: SettingName) => {
      if (name === 'network')
        return Promise.reject(new DeviceError('UNSUPPORTED', 'a phone has no network shaping'));
      if (name === 'keyboards' && !this.values.keyboards)
        return Promise.reject(new DeviceError('UNSUPPORTED', 'Android has no keyboards switch'));
      return Promise.resolve(must(this.values[name], name));
    };
    set = (name: SettingName, value: string): Promise<undefined> => {
      if (this.failing) return Promise.reject(new DeviceError('INTERNAL', 'broke'));
      this.values[name] = value;
      return Promise.resolve(undefined);
    };
    /** The app each listing of routes was for. */
    routesFor: (string | undefined)[] = [];
    pushRoutes = (app?: string): Promise<PushRoute[]> => {
      this.routesFor.push(app);
      return Promise.resolve([
        { type: 'alert', route: 'by hand', fields: ['title', 'data'], template: '{"aps":{}}' },
        { type: 'tapped', why: 'no hand' },
        { type: 'widgets', route: 'by APNs', fields: [], template: '{"aps":{}}' },
      ]);
    };
    push = (app: string, push: Push) => {
      this.pushed.push([app, push]);
      return Promise.resolve(`pushed to ${app}`);
    };
    biometric = () => Promise.reject(new DeviceError('UNSUPPORTED', 'simulator only'));
    resetKeychain = () => Promise.resolve(3);
    events: unknown[] = [];
    call = (number: string, act: CallAct) => {
      this.events.push(['call', number, act]);
      return Promise.resolve();
    };
    sms = (from: string, text: string) => {
      this.events.push(['sms', from, text]);
      return Promise.resolve();
    };
  }

  it('answers changed only when the device reads it moved, as a command may take what it cannot do and say nothing', async () => {
    const settings = new Settings();
    settings.values.text_size = 'large';
    const set = settings.set;
    // as a simulator takes 1.3: "Invalid argument", and exit 0
    settings.set = (name: SettingName, value: string) =>
      value === '1.3' ? Promise.resolve(undefined) : set(name, value);
    const { call } = await connect(Object.assign(new FakeDevice(), { settings }));
    const r = await call('set_device', { name: 'text_size', value: '1.3' });
    expect([r.error, r.text, r.data.changed, r.data.value]).toEqual([
      false,
      'text_size reads large, as before: nothing changed',
      undefined,
      'large',
    ]);
    // what it read back, which a window shows as its row and need not read again
    expect(r.data.reads).toEqual({ text_size: 'large' });
    expect((await call('set_device', { name: 'restore' })).text).toBe('nothing was changed');
    const moved = await call('set_device', { name: 'text_size', value: 'extra-large' });
    expect(moved.data.changed).toEqual({ text_size: 'extra-large' });
    expect(moved.data.reads).toEqual({ text_size: 'extra-large' });
  });

  it('writes Larger Accessibility Sizes down before an accessibility size, and puts both back, the size first', async () => {
    const settings = new Settings();
    settings.values = { text_size: 'large', larger_sizes: 'off' };
    const order: string[] = [];
    const set = settings.set;
    settings.set = (name: SettingName, value: string) => {
      order.push(`${name} ${value}`);
      return set(name, value);
    };
    const { call } = await connect(Object.assign(new FakeDevice(), { settings }));
    await call('set_device', { name: 'text_size', value: 'accessibility-large' });
    // held already: written down once, with what it was first
    await call('set_device', { name: 'text_size', value: 'accessibility-medium' });
    const r = await call('set_device', { name: 'restore' });
    expect(r.text).toBe('restored text_size: large; larger_sizes: off');
    expect(order).toEqual([
      'larger_sizes on',
      'text_size accessibility-large',
      'larger_sizes on',
      'text_size accessibility-medium',
      'text_size large',
      'larger_sizes off',
    ]);
    // a device that has no such switch, as Android, takes the size alone
    const plain = new Settings();
    const { call: other } = await connect(Object.assign(new FakeDevice(), { settings: plain }));
    plain.get = (name: SettingName) =>
      name === 'larger_sizes'
        ? Promise.reject(new DeviceError('UNSUPPORTED', 'no such switch'))
        : Promise.resolve(must(plain.values[name], name));
    expect(
      (await other('set_device', { name: 'text_size', value: 'accessibility-large' })).error,
    ).toBe(false);
  });

  it("writes the keyboards down with a whole device's language, and takes off those it brought after the language", async () => {
    const settings = new Settings();
    settings.values = { locale: 'tr_TR', keyboards: 'tr, emoji' };
    const order: string[] = [];
    const set = settings.set;
    settings.set = (name: SettingName, value: string, app?: string) => {
      order.push(`${name} ${value}`);
      const now = settings.values.keyboards;
      // a whole device's language added brings its keyboard, and its removal leaves it
      if (name === 'locale' && app === '' && now && !now.includes(value.slice(0, 2)))
        settings.values.keyboards = `${now}, ${value.slice(0, 2)}`;
      // a put back takes off what it does not list
      const kept = (now ?? '').split(', ').filter((k) => value.includes(k));
      return set(name, name === 'keyboards' ? kept.join(', ') : value);
    };
    const { call } = await connect(Object.assign(new FakeDevice(), { settings }));
    await call('set_device', { name: 'locale', value: 'en-US', app: '' });
    await call('set_device', { name: 'locale', value: 'en-GB', app: '' });
    expect(settings.values.keyboards).toBe('tr, emoji, en');
    const r = await call('set_device', { name: 'restore' });
    // the language first, as one put back may bring its keyboard again, and the keyboards then as they were
    expect(r.text).toBe('restored locale: tr_TR; keyboards: tr, emoji');
    expect(order).toEqual(['locale en-US', 'locale en-GB', 'locale tr_TR', 'keyboards tr, emoji']);
    // an app's language brings none, nor does one that did not move, and a device with no keyboards here sets it alone
    await call('set_device', { name: 'locale', value: 'en-US', app: 'a.one' });
    await call('set_device', { name: 'restore' });
    await call('set_device', { name: 'locale', value: 'tr_TR', app: '' });
    expect(order.slice(4)).toEqual(['locale en-US', 'locale tr_TR', 'locale tr_TR']);
    expect(settings.values.keyboards).toBe('tr, emoji');
    expect((await call('set_device', { name: 'restore' })).text).toBe('nothing was changed');
    delete settings.values.keyboards;
    await call('set_device', { name: 'locale', value: 'en-US', app: '' });
    expect((await call('set_device', { name: 'restore' })).text).toBe('restored locale: tr_TR');
  });

  it('lays a simulator flat, written down as a turn and put back as one, and reads so with the screen as it stood', async () => {
    const settings = new Settings();
    settings.values = { orientation: 'portrait' };
    const sim = Object.assign(new FakeDevice(), { settings, platform: 'ios' as const });
    const { call } = await connect(sim);
    const r = await call('set_device', { name: 'orientation', value: 'face_up' });
    expect(r.text).toBe(
      'orientation: face_up, the screen as it stood; put back when this session ends, or by restore; it cannot be kept past the session',
    );
    expect((await call('set_device', { name: 'restore' })).text).toBe(
      'restored orientation: portrait',
    );
    expect(settings.values.orientation).toBe('portrait');
    settings.values.orientation = 'face_down';
    expect((await call('set_device', { name: 'orientation' })).text).toBe(
      'orientation: face_down, the screen tall',
    );
  });

  it('restores only what reads as it was, and keeps the rest written down with what it reads', async () => {
    const settings = new Settings();
    const { call } = await connect(Object.assign(new FakeDevice(), { settings }));
    await call('set_device', { name: 'dark_mode', value: 'on' });
    const set = settings.set;
    // as Android's own write of a scale just before lands after the one that puts it back
    settings.set = () => Promise.resolve(undefined);
    const r = await call('set_device', { name: 'restore' });
    expect(r.text).toBe('could not restore dark_mode (was no): it reads on');
    expect(r.data.notRestored).toHaveLength(1);
    expect(r.data.reads).toEqual({ dark_mode: 'on' });
    settings.set = set;
    const back = await call('set_device', { name: 'restore' });
    expect([back.text, back.data.reads]).toEqual(['restored dark_mode: off', { dark_mode: 'off' }]);
  });

  it("reads a battery back at default whatever its level, which is the moment's and no part of what is set", async () => {
    const settings = new Settings();
    settings.values.battery = 'default (now 80)';
    const set = settings.set;
    settings.set = (name: SettingName, value: string) =>
      set(name, value.startsWith('default') ? 'default (now 79)' : value);
    const { call } = await connect(Object.assign(new FakeDevice(), { settings }));
    await call('set_device', { name: 'battery', value: '50' });
    expect((await call('set_device', { name: 'restore' })).text).toBe(
      'restored battery: default (now 80)',
    );
    expect((await call('set_device', { name: 'battery', value: 'default' })).text).toBe(
      'battery reads default (now 79), as before: nothing changed',
    );
  });

  it('takes one-shot events, and refuses what is not one', async () => {
    const settings = new Settings();
    const { call } = await connect(Object.assign(new FakeDevice(), { settings, events: settings }));
    await call('set_device', { name: 'call', value: '+905551112233' });
    await call('set_device', { name: 'call', value: 'end +905551112233' });
    const answered = await call('set_device', { name: 'call', value: 'accept +905551112233' });
    expect(answered.text).toBe('the call from +905551112233 was answered');
    await call('set_device', { name: 'sms', title: '5553434', value: 'Merhaba' });
    expect(settings.events).toEqual([
      ['call', '+905551112233', 'ring'],
      ['call', '+905551112233', 'end'],
      ['call', '+905551112233', 'accept'],
      ['sms', '5553434', 'Merhaba'],
    ]);
    expect((await call('set_device', { name: 'call', value: 'someone' })).text).toMatch(
      /phone number/,
    );
    expect((await call('set_device', { name: 'sms', title: 'x', value: 'y' })).text).toMatch(
      /phone number/,
    );
  });

  it('reads a fold with the poses the device lists, and answers a change with what the device adds', async () => {
    const settings = new Settings();
    settings.values.fold = 'default (now open)';
    const poses = ['closed', 'half_opened', 'open', 'rear_display'];
    Object.assign(settings, {
      choices: (name: SettingName) => Promise.resolve(name === 'fold' ? poses : undefined),
      set: (name: SettingName, value: string) => {
        settings.values[name] = value;
        return Promise.resolve('display 1080x2424 at 390 dpi; app/.Main was recreated');
      },
    });
    const { call } = await connect(Object.assign(new FakeDevice(), { settings }));
    const read = await call('set_device', { name: 'fold' });
    expect(read.text).toBe('fold: default (now open); of closed, half_opened, open, rear_display');
    expect(read.data.value).toBe('default (now open)');
    expect((await call('set_device', { name: 'dark_mode' })).text).toBe('dark_mode: off');
    expect((await call('set_device', { name: 'fold', value: 'closed' })).text).toBe(
      'fold: closed; display 1080x2424 at 390 dpi; app/.Main was recreated; put back when this session ends, or by restore; it cannot be kept past the session',
    );
  });

  it('keeps a change written down when the device refused after making it, and forgets one it never made', async () => {
    const settings = new Settings();
    settings.values.fold = 'default (now open)';
    // as a fold does that is asked for and does not read back in time: the request went, and holds
    settings.set = (name: SettingName, value: string) => {
      settings.values[name] = value;
      if (value === 'closed')
        return Promise.reject(new DeviceError('UNSUPPORTED', 'it stays in state 3'));
      return Promise.resolve(undefined);
    };
    const { call } = await connect(Object.assign(new FakeDevice(), { settings }));
    expect((await call('set_device', { name: 'fold', value: 'closed' })).data.code).toBe(
      'UNSUPPORTED',
    );
    expect((await call('set_device', { name: 'restore' })).text).toBe(
      'restored fold: default (now open)',
    );
    expect(settings.values.fold).toBe('default (now open)');
    settings.set = () => Promise.reject(new DeviceError('UNSUPPORTED', 'no fold here'));
    await call('set_device', { name: 'fold', value: 'closed' });
    expect((await call('set_device', { name: 'restore' })).text).toBe('nothing was changed');
  });

  it('changes a condition and puts it back at the end of the session', async () => {
    const settings = new Settings();
    const d = Object.assign(new FakeDevice(), { settings });
    const { call, ctx } = await connect(d);
    // read as it is set on both platforms: Android says no, iOS light
    expect((await call('set_device', { name: 'dark_mode' })).data.value).toBe('off');
    expect((await call('set_device', { name: 'dark_mode', value: 'on' })).text).toBe(
      'dark_mode: on; put back when this session ends, or by restore; it cannot be kept past the session',
    );
    settings.values.dark_mode = 'dark';
    expect((await call('set_device', { name: 'dark_mode' })).text).toBe('dark_mode: on');
    await call('set_device', { name: 'dark_mode', value: 'off' });
    await call('set_device', { name: 'text_size', value: '1.3' });
    settings.values.fold = 'default (now open)';
    await call('set_device', { name: 'fold', value: 'closed' });
    expect(settings.values).toEqual({ dark_mode: 'off', text_size: '1.3', fold: 'closed' });
    expect(await ctx.end()).toEqual([]);
    expect(settings.values).toEqual({
      dark_mode: 'no',
      text_size: '1.0',
      fold: 'default (now open)',
    });
  });

  it('says once in run_steps when what its steps change goes back', async () => {
    const d = Object.assign(new FakeDevice(), { settings: new Settings() });
    const { call } = await connect(d);
    const r = await call('run_steps', {
      steps: [
        { tool: 'set_device', name: 'dark_mode', value: 'on' },
        { tool: 'set_device', name: 'text_size', value: '1.3' },
      ],
      read: 'none',
    });
    expect(r.text).toBe(
      '1. dark_mode: on; put back when this session ends, or by restore; it cannot be kept past the session\n2. text_size: 1.3',
    );
  });

  it('puts back what the session changed before its device shuts down, while it still answers, and says so', async () => {
    const settings = new Settings();
    const off: string[] = [];
    const fleet: VirtualDevices = {
      kind: 'simulator',
      platform: 'ios',
      startable: () => Promise.resolve([{ id: 'B', name: 'two', state: 'running', serial: 'B' }]),
      boot: (id) => Promise.resolve(id),
      shutdown: (id) => {
        off.push(`${id} with ${JSON.stringify(settings.values)}`);
        return Promise.resolve();
      },
    };
    const d = Object.assign(new FakeDevice(), { settings });
    const { call, ctx } = await connect(d, { virtual: fleet });
    await ctx.use('B');
    await call('set_device', { name: 'dark_mode', value: 'on' });
    await call('set_device', { name: 'text_size', value: '1.3' });
    const r = await call('manage_simulator', { action: 'shutdown', name: 'B' });
    expect(r.text).toBe(
      'shut down two: the session on two ended, and what its apps held with it; what the session changed went back first: text_size: 1.0; dark_mode: off',
    );
    expect(off).toEqual(['B with {"dark_mode":"no","text_size":"1.0"}']);
    // what went back is no longer written down: the next session has nothing of it to put back
    expect(await ctx.end()).toEqual([]);
    await ctx.use('B');
    await call('set_device', { name: 'dark_mode', value: 'on' });
    settings.failing = true;
    expect((await call('manage_simulator', { action: 'shutdown', name: 'B' })).text).toMatch(
      // and what it reads instead
      /; could not put back dark_mode \(was no\): broke; it reads on$/,
    );
  });

  it("refuses a condition held for another app, as that app's could not be put back", async () => {
    const settings = new Settings();
    const { call } = await connect(Object.assign(new FakeDevice(), { settings }));
    settings.values.locale = '';
    await call('set_device', { name: 'locale', value: 'tr-TR', app: 'a.one' });
    await call('set_device', { name: 'locale', value: 'de', app: 'a.one' });
    const other = await call('set_device', { name: 'locale', value: 'de', app: 'a.two' });
    expect([other.data.code, other.text]).toEqual([
      'INVALID_ARGUMENT',
      'INVALID_ARGUMENT: locale is held for a.one until it is put back\nhint: set_device restore first',
    ]);
    expect(settings.values.locale).toBe('de');
    expect((await call('set_device', { name: 'restore' })).text).toBe('restored locale');
  });

  it('sets the whole device for app "", not the app selected, and puts it back', async () => {
    const settings = new Settings();
    const asked: (string | undefined)[] = [];
    const set = settings.set;
    settings.set = (name: SettingName, value: string, app?: string) => {
      asked.push(app);
      return set(name, value);
    };
    settings.values.locale = 'en-US';
    const { call } = await connect(Object.assign(new FakeDevice(), { settings }));
    await call('set_device', { name: 'locale', value: 'tr-TR', app: '' });
    expect(settings.values.locale).toBe('tr-TR');
    // two values under one name could not both be put back
    const own = await call('set_device', { name: 'locale', value: 'de-DE', app: 'a.one' });
    expect(own.text).toBe(
      'INVALID_ARGUMENT: locale is held for the whole device until it is put back\nhint: set_device restore first',
    );
    expect((await call('set_device', { name: 'restore' })).text).toBe('restored locale: en-US');
    expect(settings.values.locale).toBe('en-US');
    // the selected app, dev.app, was never asked for
    expect(asked.every((app) => !app)).toBe(true);
    await call('set_device', { name: 'locale', value: 'tr-TR' });
    expect(asked.at(-1)).toBe('dev.app');
  });

  it('reads a locale none holds the app in as none set, not as nothing', async () => {
    const settings = new Settings();
    const { call } = await connect(Object.assign(new FakeDevice(), { settings }));
    settings.values.locale = '';
    const r = await call('set_device', { name: 'locale', app: 'a.one' });
    expect([r.text, r.data.value]).toEqual(['locale: none set', '']);
  });

  it('restores on request, and reports what it cannot', async () => {
    const settings = new Settings();
    const d = Object.assign(new FakeDevice(), { settings });
    const { call, ctx } = await connect(d);
    await call('set_device', { name: 'dark_mode', value: 'on' });
    settings.failing = true;
    const r = await call('set_device', { name: 'restore' });
    expect(r.text).toContain('could not restore dark_mode');
    expect(r.data.notRestored).toHaveLength(1);
    expect((await ctx.end())[0]).toContain('dark_mode');
    settings.failing = false;
    expect((await call('set_device', { name: 'restore' })).text).toContain('restored dark_mode');
    expect(settings.values.dark_mode).toBe('no');
    expect((await call('set_device', { name: 'restore' })).text).toContain('nothing was changed');
  });

  it('counts a restore as the change it is: a picture taken before it no longer holds', async () => {
    const d = Object.assign(new FakeDevice(), { settings: new Settings() });
    const { call } = await connect(d);
    await call('set_device', { name: 'dark_mode', value: 'on' });
    await call('read_screen');
    expect((await call('take_screenshot')).text).toMatch(/^image /);
    expect((await call('take_screenshot')).text).toContain('not changed since the last image');
    await call('set_device', { name: 'restore' });
    expect((await call('take_screenshot')).text).toMatch(/^image /);
  });

  it('passes on a refusal, posts a push, and says biometrics are not here', async () => {
    const settings = new Settings();
    const d = Object.assign(new FakeDevice(), { settings, events: settings });
    const { call } = await connect(d, { policy: { allowDataLoss: 'virtual' } });
    const net = await call('set_device', { name: 'network', value: 'slow' });
    expect(net.data.code).toBe('UNSUPPORTED');
    expect(net.text).toContain('a phone has no network shaping');
    expect((await call('send_push')).text).toBe(
      'alert: by hand\ntapped: no: no hand\nwidgets: by APNs',
    );
    await call('send_push', { app: 'dev.other' });
    // the session's app, then the one named: a route may depend on the app's build
    expect(settings.routesFor).toEqual(['dev.app', 'dev.other']);
    const pushed = await call('send_push', {
      type: 'alert',
      title: 'T',
      data: { k: 'v' },
      read: 'none',
    });
    expect(pushed.text).toBe('pushed to dev.app');
    expect(settings.pushed).toEqual([['dev.app', { type: 'alert', title: 'T', data: { k: 'v' } }]]);
    expect((await call('send_push', { type: 'tapped' })).text).toBe(
      'UNSUPPORTED: no hand\nhint: type alert, widgets still work here',
    );
    expect((await call('send_push', { type: 'widgets', title: 'T' })).text).toBe(
      'INVALID_ARGUMENT: widgets here takes payload alone: not title',
    );
    expect((await call('send_push', { type: 'loud' })).text).toMatch(
      /^INVALID_ARGUMENT: type: alert, background, .*, not loud$/,
    );
    for (const [payload, why] of [
      ['[1]', 'payload is JSON: an object'],
      ['{', 'payload is JSON: an object'],
      [`{"a":"${'x'.repeat(4_100)}"}`, 'a payload is 4096 bytes at most'],
    ] as const)
      expect((await call('send_push', { type: 'alert', payload })).text).toBe(
        `INVALID_ARGUMENT: ${why}`,
      );
    const b = await call('set_device', { name: 'biometric', value: 'match' });
    expect(b.data.code).toBe('UNSUPPORTED');
    expect((await call('set_device', { name: 'biometric', value: 'x' })).error).toBe(true);
    const keychain = await call('set_device', { name: 'keychain', value: 'reset' });
    expect(keychain.text).toBe('the keychain is empty: it held 3 items');
    expect((await call('set_device', { name: 'keychain' })).text).toMatch(/needs value: reset/);
  });

  it("reads no app's routes off the allow list", async () => {
    const settings = new Settings();
    const d = Object.assign(new FakeDevice(), { settings, events: settings });
    const { call } = await connect(d, { policy: { apps: ['dev.app'] } });
    expect((await call('send_push', { app: 'dev.other' })).data.code).toBe('POLICY_DENIED');
    expect(settings.routesFor).toEqual([]);
  });

  it('sends a title or body with no type as an alert, saying so, and never drops it for the list of types', async () => {
    const settings = new Settings();
    const d = Object.assign(new FakeDevice(), { settings, events: settings });
    const { call } = await connect(d);
    const sent = await call('send_push', { title: 'Order 42 shipped', read: 'none' });
    expect(sent.text).toBe('pushed to dev.app (as alert: no type was given)');
    expect(settings.pushed).toEqual([['dev.app', { type: 'alert', title: 'Order 42 shipped' }]]);
    // what no alert takes with no type is refused, naming the types that go
    const data = await call('send_push', { data: { k: 'v' } });
    expect(data.text).toBe(
      'INVALID_ARGUMENT: data with no type: give one, as only a title or body goes as alert by itself\nhint: type alert, widgets still work here',
    );
    expect((await call('send_push')).text).toBe(
      'alert: by hand\ntapped: no: no hand\nwidgets: by APNs',
    );
    settings.pushRoutes = () =>
      Promise.resolve([
        { type: 'alert', why: 'the app has no Firebase Messaging' },
        { type: 'background', route: 'by hand', fields: ['data'], template: '{}' },
        { type: 'rich', why: 'the app has no Firebase Messaging' },
        { type: 'voip', route: 'by hand', fields: ['data'], template: '{}' },
      ]);
    // types refused for one reason say it once; each type that goes says its own way, as a person reads it by its type
    expect((await call('send_push')).text).toBe(
      'alert, rich: no: the app has no Firebase Messaging\nbackground: by hand\nvoip: by hand',
    );
    expect((await call('send_push', { body: 'Order 42 shipped' })).text).toBe(
      'UNSUPPORTED: a title or body with no type goes as alert, and alert cannot go here: the app has no Firebase Messaging\nhint: type background, voip still work here',
    );
    expect(settings.pushed).toHaveLength(1);
  });
});
