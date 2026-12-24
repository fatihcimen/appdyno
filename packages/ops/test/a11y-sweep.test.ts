import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodePng, must, stoppable, type SettingName } from '@appdyno/core';
import { DeviceError, type AuditIssue } from '@appdyno/protocol';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeTimed, onFakeTime } from '@appdyno/testing/fake-time.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { conditions, opsFor } from '../src/index.js';
import { argumentsFor } from '../src/tool.js';
import { connect } from './truth-client.js';

type Sweep = {
  ran: { setting: string; value: string; outcome: string; why?: string }[];
  restored: string[];
  notRestored: string[];
};

/**
 * A device whose settings read as they were set, Android's way. `refuse`: names it will not set; `stuck`: names that
 * take a value once and go back to none; `onSet`: what a set does to the screen besides.
 */
function settingsOf(
  device: FakeDevice,
  o: {
    refuse?: SettingName[];
    stuck?: SettingName[];
    onSet?: (name: SettingName, value: string) => void;
  } = {},
) {
  const now: Partial<Record<SettingName, string>> = {
    text_size: 'default',
    dark_mode: 'no',
    increase_contrast: 'off',
    bold_text: 'off',
    orientation: 'auto-rotate on, rotation 0',
  };
  const sets: string[] = [];
  const taken = new Set<SettingName>();
  device.settings = {
    get: (name) => Promise.resolve(now[name] ?? 'none'),
    set: (name, value) => {
      sets.push(`${name}=${value}`);
      if (o.refuse?.includes(name))
        return Promise.reject(new DeviceError('UNSUPPORTED', `${name} cannot be set here`));
      if (o.stuck?.includes(name) && taken.has(name)) return Promise.resolve(undefined);
      taken.add(name);
      now[name] = value;
      o.onSet?.(name, value);
      return Promise.resolve(undefined);
    },
  };
  return { now, sets };
}

const clip: AuditIssue = {
  type: 'textClipped',
  rule: 'text-clipped',
  message: '6 of 20 characters are not shown',
  b: [0, 100, 1080, 200],
  element: { c: 'android.widget.TextView', id: 'dev.app:id/title', t: 'Ana sayfa' },
  source: 'appdyno',
  measured: { kind: 'clip', chars: 20, hidden: 6 },
};

describe('a settings sweep', () => {
  // each test's own conditions and last scans
  beforeEach(() => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-sweep-')));
  });
  afterEach(() => vi.unstubAllEnvs());

  it('checks the screen under each setting, one at a time, and puts each back before the next', async () => {
    const asked: string[] = [];
    const device = Object.assign(new FakeDevice(), {
      appFramework: (app: string) => {
        asked.push(app);
        return Promise.resolve('React Native' as const);
      },
    });
    const { now, sets } = settingsOf(device);
    let audits = 0;
    device.audit = () => {
      audits++;
      // cut only at the larger text
      const issues = now.text_size === '2.0' ? [clip] : [];
      return Promise.resolve({ engine: 'rules', truncated: false, elapsedMs: 2, issues });
    };
    const { call } = await connect(device);
    const r = await call('check_screen', { check: 'accessibility', settings: ['text', 'dark'] });
    expect(audits).toBe(3);
    expect(sets).toEqual(['text_size=2.0', 'text_size=default', 'dark_mode=on', 'dark_mode=no']);
    expect(now).toMatchObject({ text_size: 'default', dark_mode: 'no' });
    const data = r.structuredContent as {
      sweep: Sweep;
      issues: { rule: string; variant?: object }[];
    };
    expect(data.sweep).toEqual({
      ran: [
        { setting: 'text', value: '2.0', outcome: 'checked' },
        { setting: 'dark', value: 'on', outcome: 'checked' },
      ],
      restored: ['text_size: default', 'dark_mode: off'],
      notRestored: [],
    });
    // whose API to change, read of every screen checked: the sweep's rules find more than the audit
    expect(data.issues.find((f) => f.rule === 'clipped-at-200')).toMatchObject({
      variant: { setting: 'text', value: '2.0' },
      origin: { framework: 'React Native', by: 'app' },
      fix: { framework: 'React Native', api: 'drop numberOfLines and a fixed height in its style' },
    });
    expect(asked).toEqual(['dev.app', 'dev.app', 'dev.app']);
    expect(r.text).toContain('settings: text 2.0 checked; dark on checked; all put back');
    expect(r.text.split('\n')[0]).toMatch(/1 failed/);
  });

  it('puts a setting an earlier set_device holds back to what it held, still held', async () => {
    const device = new FakeDevice();
    const { now, sets } = settingsOf(device);
    const { call } = await connect(device);
    await call('set_device', { name: 'dark_mode', value: 'on' });
    sets.length = 0;
    const r = await call('check_screen', { check: 'accessibility', settings: ['dark'] });
    // dark on already: the sweep checks it off
    expect(sets).toEqual(['dark_mode=off', 'dark_mode=on']);
    expect(now.dark_mode).toBe('on');
    expect((r.structuredContent as { sweep: Sweep }).sweep.ran[0]).toMatchObject({
      value: 'off',
      outcome: 'checked',
    });
    // the record set_device wrote is still there: a restore puts back the user's own
    expect((await call('set_device', { name: 'restore' })).text).toContain('dark_mode');
    expect(now.dark_mode).toBe('no');
  });

  it('puts the setting back when the audit under it throws, and goes on to the next', async () => {
    const device = new FakeDevice();
    const { now } = settingsOf(device);
    let n = 0;
    device.audit = () =>
      ++n === 2
        ? Promise.reject(new DeviceError('INTERNAL', 'the audit broke'))
        : Promise.resolve({ engine: 'rules', truncated: false, elapsedMs: 1, issues: [] });
    const { call } = await connect(device);
    const r = await call('check_screen', { check: 'accessibility', settings: ['text', 'bold'] });
    const { sweep } = r.structuredContent as { sweep: Sweep };
    expect(sweep.ran).toEqual([
      { setting: 'text', value: '2.0', outcome: 'failed', why: 'the audit broke' },
      { setting: 'bold', value: 'on', outcome: 'checked' },
    ]);
    expect(now).toMatchObject({ text_size: 'default', bold_text: 'off' });
    expect(sweep.notRestored).toEqual([]);
  });

  it('checks nothing on another screen a setting brought up, and still puts it back', async () => {
    const device = new FakeDevice();
    device.screen = 'login';
    const { now } = settingsOf(device, {
      onSet: (name, value) => {
        if (name === 'dark_mode') device.screen = value === 'on' ? 'home' : 'login';
      },
    });
    const { call } = await connect(device);
    const r = await call('check_screen', { check: 'accessibility', settings: ['dark'] });
    const { sweep } = r.structuredContent as { sweep: Sweep };
    expect(sweep.ran[0]).toMatchObject({ setting: 'dark', outcome: 'screen-changed' });
    expect(now.dark_mode).toBe('no');
    expect(r.text).toContain('dark on not checked, the screen changed');
    // what is read next is the screen put back, not the one the setting brought up
    expect((await call('read_screen', {})).text).toContain('"OK"');
    expect((await call('tap_screen', { selector: { text: 'OK' } })).text).not.toMatch(/^[A-Z_]+:/);
  });

  it('says a setting the device refuses was not set, and one it reads as on already, and changes neither', async () => {
    const device = new FakeDevice();
    const { now, sets } = settingsOf(device, { refuse: ['bold_text'] });
    now.increase_contrast = 'on';
    const { call } = await connect(device);
    const r = await call('check_screen', {
      check: 'accessibility',
      settings: ['bold', 'contrast'],
    });
    const { sweep } = r.structuredContent as { sweep: Sweep };
    expect(sweep.ran).toEqual([
      { setting: 'bold', value: 'on', outcome: 'not-set', why: 'bold_text cannot be set here' },
      {
        setting: 'contrast',
        value: 'on',
        outcome: 'not-set',
        why: 'increase_contrast is on already',
      },
    ]);
    expect(sets).toEqual(['bold_text=on']);
    expect(now.bold_text).toBe('off');
  });

  it('stops at a setting it could not put back, and says what to do', async () => {
    const device = new FakeDevice();
    const { now } = settingsOf(device, { stuck: ['text_size'] });
    const { call } = await connect(device);
    const r = await call('check_screen', { check: 'accessibility', settings: ['text', 'dark'] });
    const { sweep } = r.structuredContent as { sweep: Sweep };
    expect(sweep.notRestored).toEqual(['text_size (was default): it reads 2.0']);
    expect(sweep.ran[1]).toMatchObject({
      setting: 'dark',
      outcome: 'failed',
      why: 'not tried: a setting before it was not put back',
    });
    expect(now.dark_mode).toBe('no');
    expect(r.text).toContain(
      'could not put back text_size (was default): it reads 2.0: set_device restore',
    );
  });

  it('puts back the setting a stop came under, keeps what was checked before it, and says it stopped', async () => {
    const device = new FakeDevice();
    const stop = new AbortController();
    // the stop comes as the second setting is set, as the pane's Stop does
    const { now } = settingsOf(device, {
      onSet: (name, value) => {
        if (name === 'bold_text' && value === 'on') stop.abort();
      },
    });
    const { ctx } = await connect(device);
    const op = must(opsFor(ctx).check_screen, 'check_screen');
    const args = argumentsFor(op, {
      check: 'accessibility',
      settings: ['text', 'bold', 'dark'],
    });
    const { data, blocks } = await onFakeTime(stoppable(stop.signal, () => op.handler(args)));
    const { sweep } = data as { sweep: Sweep & { stopped?: boolean } };
    expect(sweep.ran).toMatchObject([
      { setting: 'text', value: '2.0', outcome: 'checked' },
      { setting: 'bold', value: 'on', why: 'stopped' },
      { setting: 'dark', value: 'on', outcome: 'failed', why: 'not tried: stopped' },
    ]);
    expect(sweep.stopped).toBe(true);
    expect(sweep.notRestored).toEqual([]);
    expect(now).toMatchObject({ text_size: 'default', bold_text: 'off', dark_mode: 'no' });
    const text = blocks.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n');
    expect(text).toContain('dark on not checked (not tried: stopped); stopped; all put back');
  });

  it("writes the text size down while Apple's audit runs, which may step through others", async () => {
    const device = new FakeDevice();
    Object.assign(device, { platform: 'ios' });
    const { now, sets } = settingsOf(device);
    const during: (string | undefined)[] = [];
    device.audit = () => {
      during.push(conditions.read(device.serial)?.text_size?.was);
      now.text_size = 'extra-large';
      return Promise.resolve({ engine: 'platform', truncated: false, elapsedMs: 2, issues: [] });
    };
    const { call } = await connect(device);
    await call('check_screen', { check: 'accessibility', settings: ['dark'] });
    // a process that dies in either audit leaves what the size was, for the next session to put back
    expect(during).toEqual(['default', 'default']);
    expect(sets.filter((x) => x.startsWith('text_size'))).toEqual([
      'text_size=default',
      'text_size=default',
    ]);
    expect(conditions.read(device.serial)).toBeUndefined();
  });

  // on fake time: the setting's half minute to go back takes none
  it(
    'says a setting that will not go back in its own time was not put back, and answers',
    fakeTimed(async () => {
      const device = new FakeDevice();
      const stop = new AbortController();
      const { now } = settingsOf(device, {
        onSet: (name, value) => {
          if (name === 'bold_text' && value === 'on') stop.abort();
        },
      });
      const kept = device.settings;
      // bold text set back never answers, as a device that hangs
      device.settings = {
        get: (name, app) => kept.get(name, app),
        set: (name, value, app) =>
          name === 'bold_text' && value === 'off'
            ? new Promise(() => undefined)
            : kept.set(name, value, app),
      };
      const { ctx } = await connect(device);
      const op = must(opsFor(ctx).check_screen, 'check_screen');
      const args = argumentsFor(op, { check: 'accessibility', settings: ['bold', 'dark'] });
      const { data } = await onFakeTime(stoppable(stop.signal, () => op.handler(args)));
      const { sweep } = data as { sweep: Sweep & { stopped?: boolean } };
      expect(sweep.notRestored).toEqual(['bold: not done within 30 s']);
      expect(sweep.stopped).toBe(true);
      expect(now).toMatchObject({ bold_text: 'on', dark_mode: 'no' });
    }),
  );

  it("asks a person where a setting changed none of the app's pixels, by two pictures under it", async () => {
    const device = new FakeDevice();
    const { now } = settingsOf(device);
    const png = (v: number) =>
      encodePng({
        width: 108,
        height: 240,
        channels: 3,
        data: new Uint8Array(108 * 240 * 3).fill(v),
      });
    // dark draws the app dark; bold changes nothing this app draws
    device.screenshot = () => {
      const data = png(now.dark_mode === 'on' ? 20 : 240);
      return Promise.resolve({ meta: { w: 108, h: 240, format: 'png', bytes: data.length }, data });
    };
    const { call } = await connect(device);
    const r = await call('check_screen', { check: 'accessibility', settings: ['bold', 'dark'] });
    const data = r.structuredContent as { issues: { rule: string; outcome: string }[] };
    expect(data.issues.find((f) => f.rule === 'bold-pref-ignored')).toMatchObject({
      outcome: 'cantTell',
    });
    expect(data.issues.map((f) => f.rule)).not.toContain('dark-unchanged');
  });

  it('turns the screen for landscape and back, the rotation lock put back as it was', async () => {
    const device = new FakeDevice();
    const { now } = settingsOf(device);
    const { call } = await connect(device);
    const r = await call('check_screen', { check: 'accessibility', settings: ['landscape'] });
    const turns = device.calls.filter((c) => c.name === 'setOrientation').map((c) => c.args[0]);
    expect(turns).toEqual([1, 0]);
    expect(now.orientation).toBe('auto-rotate on, rotation 0');
    const data = r.structuredContent as { sweep: Sweep; issues: { rule: string }[] };
    expect(data.sweep.ran[0]).toMatchObject({ setting: 'landscape', outcome: 'checked' });
    // the fake's window stays tall: laid out for portrait
    expect(data.issues.map((f) => f.rule)).toContain('orientation-locked');
  });
});
