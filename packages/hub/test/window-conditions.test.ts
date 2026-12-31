import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  hostCan,
  LANGUAGE_AT_START,
  must,
  reportProgress,
  startOf,
  type DeviceEvents,
  type SettingName,
  type WindowControl,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { conditions, DEFAULT_POLICY, ServerContext, writeMirrorFile } from '@appdyno/ops';
import { answerOf, followDevice } from '../src/follow.js';
import { windowSends } from '../src/window-sends.js';
import { Adb, AndroidDevice } from '@appdyno/driver-android';
import { IosPhoneDevice, IosSimulatorDevice } from '@appdyno/driver-apple';
import { CUTS_WHY, noneOfIt, personal, STARTS_AGAIN } from '../src/window-conditions.js';
import { switchOf } from '../src/window-changed.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';

/** A device that reads back what was set, and refuses what its platform has not got. */
function deviceWith(values: Record<string, string>, refused: Record<string, string> = {}) {
  const device = new FakeDevice();
  const sets: [string, string][] = [];
  device.settings = {
    get: (name) => {
      const why = refused[name];
      return why
        ? Promise.reject(new DeviceError('UNSUPPORTED', why))
        : Promise.resolve(values[name] ?? 'off');
    },
    set: (name, value) => {
      sets.push([name, value]);
      values[name] = value;
      return Promise.resolve(undefined);
    },
  };
  device.events = {
    cannot: (e: string) => (e === 'call' ? 'a simulator has no telephony' : undefined),
  } as unknown as DeviceEvents;
  return { device, sets };
}

describe("a window's Device pane", () => {
  let state: string;
  beforeEach(() => {
    state = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
    process.env.APPDYNO_STATE_DIR = state;
  });
  afterEach(() => rmSync(state, { recursive: true, force: true }));

  const paneOn = (device: FakeDevice, policy = DEFAULT_POLICY) => {
    const told: Record<string, unknown>[] = [];
    const sends = windowSends(new ServerContext(policy, []), device, () => ({
      tell: (m) => void told.push(m),
    }));
    /**
     * What the pane is told of what it asked: what the op answered, or the device read whole, its rows told as each was
     * read gathered in the order the read's end says them.
     */
    const said = async (name: string, m: Record<string, unknown> = {}) => {
      told.length = 0;
      expect(sends.onWindow({ op: 'control', name, ...m } as WindowControl)).toBe(true);
      const answer = () => told.find((t) => t.read === true || 'ok' in t);
      await expect.poll(answer).toBeDefined();
      const last = must(answer(), 'an answer');
      if (last.read !== true) return last;
      const rows = told.flatMap((t) => (t.conditions ?? []) as { name: string }[]);
      return { ...last, conditions: rows };
    };
    const rowOf = (m: Record<string, unknown>, name: string) =>
      (m.conditions as { name: string }[]).find((r) => r.name === name);
    return { sends, said, rowOf, told };
  };

  it('tells the platform first, then each row as it is read, which a slow read does not hold', async () => {
    const { device } = deviceWith({});
    let release: (() => void) | undefined;
    const get = device.settings.get.bind(device.settings);
    device.settings.get = (name, app) =>
      name === 'sensor'
        ? new Promise((resolve) => (release = () => resolve('light 0')))
        : get(name, app);
    const { sends, told } = paneOn(device);
    sends.onWindow({ op: 'control', name: 'deviceList' });
    const rows = () => told.flatMap((t) => (t.conditions ?? []) as { name: string }[]);
    // every other row read and told, the sensors still being read: Dark Mode can be changed already
    await expect.poll(() => rows().some((r) => r.name === 'doze')).toBe(true);
    expect(told[0]).toEqual({ op: 'answer', name: 'device', platform: 'android' });
    expect(rows().find((r) => r.name === 'dark_mode')).toEqual({
      name: 'dark_mode',
      value: 'off',
      on: false,
    });
    expect(rows().some((r) => r.name === 'sensor')).toBe(false);
    expect(told.some((t) => t.read)).toBe(false);
    must(release, 'the read')();
    await expect.poll(() => told.some((t) => t.read)).toBe(true);
    expect(rows().find((r) => r.name === 'sensor')).toEqual({ name: 'sensor', value: 'light 0' });
    // the rows read in one pass of the loop are told together: a few lines, not one a row
    expect(told.length).toBeLessThan(8);
  });

  it("reads a simulator's or an emulator's rows without its session, whose start may build the iOS runner", async () => {
    const { device } = deviceWith({ dark_mode: 'on' });
    // a device whose helper does not answer, so that its session's start waits on the runner's build
    device.open = () => new Promise(() => undefined);
    const { said, rowOf } = paneOn(device);
    expect(rowOf(await said('deviceList'), 'dark_mode')).toEqual({
      name: 'dark_mode',
      value: 'on',
      on: true,
    });
  });

  it('says to the pane what a change waits for as the session opens', async () => {
    const { device } = deviceWith({ dark_mode: 'off' });
    const open = device.open.bind(device);
    device.open = () => {
      reportProgress(
        'Building the iOS runner for the simulator once (a few minutes): compiling, 3 s',
      );
      return open();
    };
    const { said, told } = paneOn(device);
    expect(await said('deviceSet', { args: { name: 'dark_mode', value: 'on' } })).toMatchObject({
      ok: true,
    });
    expect(told.map((t) => t.line).filter(Boolean)).toContain(
      'Building the iOS runner for the simulator once (a few minutes): compiling, 3 s',
    );
  });

  it("reads Wi-Fi again with airplane mode, which takes it off and gives it back: the pane's row is not left as it was", async () => {
    const values: Record<string, string> = { airplane: 'off', wifi: 'on' };
    const { device } = deviceWith(values);
    const set = device.settings.set.bind(device.settings);
    device.settings.set = async (name, value, app) => {
      await set(name, value, app);
      if (name === 'airplane') values.wifi = value === 'on' ? 'off' : 'on';
    };
    const { said, rowOf } = paneOn(device);
    const answer = await said('deviceSet', { args: { name: 'airplane', value: 'on' } });
    expect([rowOf(answer, 'airplane'), rowOf(answer, 'wifi')]).toMatchObject([
      { value: 'on' },
      { value: 'off' },
    ]);
  });

  it('leaves out a row a change overtook while the device was read again, so that the pane keeps the change', async () => {
    const values: Record<string, string> = { dark_mode: 'off' };
    const { device } = deviceWith(values);
    const get = device.settings.get.bind(device.settings);
    let release: (() => void) | undefined;
    // the list's read of Dark Mode reads off, and ends after the change
    device.settings.get = (name, app) =>
      name === 'dark_mode' && !release
        ? new Promise((resolve) => (release = () => resolve('off')))
        : get(name, app);
    const { sends, said, told } = paneOn(device);
    sends.onWindow({ op: 'control', name: 'deviceList' });
    await expect.poll(() => release).toBeDefined();
    const listed = told;
    const set = await said('deviceSet', { args: { name: 'dark_mode', value: 'on' } });
    expect(set).toMatchObject({ ok: true, moved: true });
    const after = told.length;
    must(release, 'the read')();
    await expect.poll(() => told.some((t) => t.read)).toBe(true);
    const dark = listed
      .slice(after)
      .flatMap((t) => (t.conditions ?? []) as { name: string }[])
      .filter((r) => r.name === 'dark_mode');
    expect(dark).toEqual([]);
    expect(values.dark_mode).toBe('on');
  });

  it('reads the conditions a few at a time, each row where it stands', async () => {
    // a simulator's read is a process: all at once kept every core of the Mac busy
    const { device } = deviceWith({});
    let now = 0,
      most = 0;
    const order: string[] = [];
    device.settings.get = async (name) => {
      most = Math.max(most, ++now);
      order.push(name);
      await new Promise((r) => setTimeout(r, 2));
      now--;
      return name;
    };
    const { said } = paneOn(device);
    const rows = (await said('deviceList')).conditions as { name: string; value?: string }[];
    expect(most).toBe(4);
    const read = rows.filter((r) => r.value !== undefined);
    expect(read.map((r) => r.name)).toEqual(order);
    expect(read.every((r) => r.value === r.name)).toBe(true);
  });

  it('reads each condition as the device does, and says why where it cannot', async () => {
    const { device } = deviceWith(
      { dark_mode: 'default (now on)', animations: 'null,1,1', reduce_motion: '0,0,0' },
      { thermal: 'this tool sets no thermal state on Android' },
    );
    const { said, rowOf } = paneOn(device);
    const list = await said('deviceList');
    expect(list).toMatchObject({ op: 'answer', name: 'device', platform: 'android' });
    expect(rowOf(list, 'dark_mode')).toEqual({
      name: 'dark_mode',
      value: 'default (now on)',
      on: true,
    });
    expect(rowOf(list, 'animations')).toMatchObject({ on: true });
    expect(rowOf(list, 'reduce_motion')).toMatchObject({ on: true });
    // in a person's words, where the driver's are an agent's, and none of it on this device: no row for it is shown
    expect(rowOf(list, 'thermal')).toEqual({
      name: 'thermal',
      why: 'Android has no thermal state to set. Only an iPhone has one.',
      absent: true,
    });
    expect(rowOf(list, 'call')).toEqual({
      name: 'call',
      why: 'a simulator has no telephony',
      absent: true,
    });
    expect(rowOf(list, 'biometric')).toEqual({ name: 'biometric' });
    expect(rowOf(list, 'wifi')).not.toHaveProperty('why');
  });

  it('has Bold Text as a switch, which stands with why where the device has it and cannot set it', async () => {
    const refused: Record<string, string> = {};
    const { said, rowOf } = paneOn(deviceWith({ bold_text: 'on' }, refused).device);
    expect(rowOf(await said('deviceList'), 'bold_text')).toEqual({
      name: 'bold_text',
      value: 'on',
      on: true,
    });
    // as an iPhone refuses it, and an Android below API 31: a greyed row, not none
    for (const [why, words] of [
      [
        'no switch on this device: devicectl sets no Bold Text on an iPhone or iPad, and simctl reaches a simulator alone',
        "This can't be changed on an iPhone or iPad from here.",
      ],
      [
        "bold text is Android 12's and later (API 31): this device has API 30",
        'A device needs Android 12 or later for Bold Text.',
      ],
    ] as const) {
      refused.bold_text = why;
      expect(rowOf(await said('deviceList'), 'bold_text')).toEqual({
        name: 'bold_text',
        why: words,
      });
    }
  });

  it('changes a condition by the op, in the one record, and puts it back as the window closes', async () => {
    const { device, sets } = deviceWith({ dark_mode: 'off' });
    const { sends, said, rowOf } = paneOn(device);
    const done = await said('deviceSet', { args: { name: 'dark_mode', value: 'on' } });
    expect(done).toMatchObject({ ok: true, moved: true });
    expect(rowOf(done, 'dark_mode')).toEqual({
      name: 'dark_mode',
      value: 'on',
      on: true,
      changed: true,
      was: 'off',
    });
    expect(conditions.read(device.serial)?.dark_mode).toMatchObject({
      was: 'off',
      owner: { pid: process.pid },
    });
    // as it reads already: no change, and nothing more written down
    expect(await said('deviceSet', { args: { name: 'dark_mode', value: 'on' } })).toMatchObject({
      ok: true,
      moved: false,
    });
    expect(await sends.end()).toEqual([]);
    expect(sets.at(-1)).toEqual(['dark_mode', 'off']);
    expect(conditions.read(device.serial)).toBeUndefined();
  });

  it("says after a simulator's language changed that an app open shows it once it starts again", async () => {
    for (const atStart of [true, false]) {
      const { device } = deviceWith({ locale: 'en-US' });
      const set = device.settings.set.bind(device.settings);
      device.settings.set = async (name, value) =>
        (await set(name, value)) ??
        (atStart ? `the whole simulator, and ${LANGUAGE_AT_START}` : undefined);
      const done = await paneOn(device).said('deviceSet', {
        args: { name: 'locale', value: 'tr-TR' },
      });
      expect(done).toMatchObject({ ok: true, moved: true });
      expect(done.then).toBe(atStart ? STARTS_AGAIN : undefined);
    }
  });

  it('puts back all it changed, and leaves what another process holds', async () => {
    const { device, sets } = deviceWith({ text_size: '1.0', locale: 'en-US' });
    const { said, rowOf } = paneOn(device);
    await said('deviceSet', { args: { name: 'text_size', value: '1.3' } });
    // an agent's server, a process of its own that still runs, changed the language
    const agent = { pid: process.ppid, started: startOf(process.ppid), tool: 'appdyno', since: '' };
    conditions.update(device.serial, (now = {}) => ({
      ...now,
      locale: { was: 'tr-TR', owner: agent },
    }));
    const list = await said('deviceList');
    expect(rowOf(list, 'locale')).toEqual({ name: 'locale', value: 'en-US' });
    const back = await said('deviceRestore');
    expect(back).toMatchObject({
      ok: true,
      text: `Restored text_size: 1.0\nleft alone, as its process still runs: locale (pid ${process.ppid})`,
    });
    expect(rowOf(back, 'text_size')).toEqual({ name: 'text_size', value: '1.0' });
    expect(conditions.read(device.serial)).toEqual({ locale: { was: 'tr-TR', owner: agent } });
    expect(sets).toEqual([
      ['text_size', '1.3'],
      ['text_size', '1.0'],
    ]);
  });

  it("shows a change as the op's own read-back found it, and after Restore All only what went back, with no read of its own", async () => {
    const { device } = deviceWith({ dark_mode: 'off', text_size: '1.0' });
    const settings = device.settings;
    const reads: string[] = [];
    device.settings = {
      ...settings,
      get: (name, app) => (reads.push(name), settings.get(name, app)),
    };
    const { said, rowOf } = paneOn(device);
    const done = await said('deviceSet', { args: { name: 'dark_mode', value: 'on' } });
    expect(rowOf(done, 'dark_mode')).toMatchObject({ value: 'on', on: true, changed: true });
    // the one before it, to write down, and the one after it, which tells whether it took: on a loaded Mac each is a second
    expect(reads).toEqual(['dark_mode', 'dark_mode']);
    reads.length = 0;
    const back = await said('deviceRestore');
    expect(back.conditions).toEqual([
      { name: 'dark_mode', value: 'off', on: false },
      { name: 'location' },
    ]);
    expect(reads).toEqual(['dark_mode']);
  });

  it('marks a location fixed here, and puts it back with the rest and as the window closes', async () => {
    const { device } = deviceWith({});
    const { sends, said, rowOf } = paneOn(device);
    // the session opens first, as the pane reads the device as it shows
    expect(rowOf(await said('deviceList'), 'location')).toEqual({ name: 'location' });
    const set = await said('deviceLocation', { args: { lat: 41.0082, lon: 28.9784 } });
    expect(rowOf(set, 'location')).toEqual({ name: 'location', changed: true });
    const back = await said('deviceRestore');
    expect(back.text).toContain('location: the real one');
    expect(rowOf(back, 'location')).toEqual({ name: 'location' });
    await said('deviceLocation', { args: { lat: 41.0082, lon: 28.9784 } });
    expect(rowOf(await said('deviceList'), 'location')).toEqual({
      name: 'location',
      changed: true,
    });
    expect(await sends.end()).toEqual([]);
    expect(device.calls.filter((c) => c.name === 'clearLocation')).toHaveLength(2);
  });

  it('plays a route a person picked anywhere, from a copy kept only for the time of the op', async () => {
    const { device } = deviceWith({});
    const { sends, said, rowOf } = paneOn(device);
    const picked = join(state, 'walk.gpx');
    writeFileSync(
      picked,
      '<gpx><rte><rtept lat="41" lon="29"/><rtept lat="41.1" lon="29"/></rte></gpx>',
    );
    await said('deviceList');
    const set = await said('deviceLocation', { args: { route: picked } });
    expect(set.text).toMatch(/^Location: route walk\.gpx, 2 points over 1 s/);
    expect(rowOf(set, 'location')).toEqual({ name: 'location', changed: true });
    expect(device.calls.find((c) => c.name === 'setLocation')?.args).toEqual([41, 29]);
    expect(readdirSync(join(state, 'routes'))).toEqual([]);
    expect(await sends.end()).toEqual([]);
  });

  it('leaves out a row read while a change of it went on, which read what was before it', async () => {
    const values: Record<string, string> = { dark_mode: 'off' };
    const { device } = deviceWith(values);
    const get = device.settings.get.bind(device.settings);
    let releaseSet: (() => void) | undefined;
    let releaseGet: (() => void) | undefined;
    // the change is on its way, and the device still reads off
    device.settings.set = (name, value) =>
      new Promise((resolve) => {
        releaseSet = () => {
          values[name] = value;
          resolve(undefined);
        };
      });
    device.settings.get = (name, app) =>
      name === 'dark_mode' && releaseSet && !releaseGet
        ? new Promise((resolve) => (releaseGet = () => resolve('off')))
        : get(name, app);
    const { sends, told } = paneOn(device);
    sends.onWindow({
      op: 'control',
      name: 'deviceSet',
      args: { name: 'dark_mode', value: 'on' },
    });
    await expect.poll(() => releaseSet).toBeDefined();
    // the pane shows again and reads the device, as the change goes on
    sends.onWindow({ op: 'control', name: 'deviceList' });
    await expect.poll(() => releaseGet).toBeDefined();
    must(releaseSet, 'the set')();
    await expect.poll(() => told.some((t) => 'ok' in t)).toBe(true);
    const after = told.length;
    must(releaseGet, 'the read')();
    await expect.poll(() => told.some((t) => t.read)).toBe(true);
    const dark = told
      .slice(after)
      .flatMap((t) => (t.conditions ?? []) as { name: string }[])
      .filter((r) => r.name === 'dark_mode');
    expect(dark).toEqual([]);
    expect(told.find((t) => 'ok' in t)).toMatchObject({ ok: true, moved: true });
  });

  it("asks in the window's own question before the whole device takes a language, and sets it only on a yes", async () => {
    for (const allow of [true, false]) {
      const { device, sets } = deviceWith({ locale: 'en-US' });
      // a window stands on the device, which asks the person in its own question
      writeMirrorFile({
        pid: process.pid,
        started: startOf(process.pid),
        session: 's',
        serial: device.serial,
        status: { state: 'live', since: 1, inputDropped: 0, inputFailed: 0 },
      });
      const asked: string[] = [];
      const off = followDevice(device.serial, {
        tell: (m) => {
          if (m.op !== 'approval' || typeof m.id !== 'string') return;
          asked.push(String(m.doing));
          answerOf(device.serial)(m.id, allow);
        },
      });
      try {
        const done = await paneOn(device, { ...DEFAULT_POLICY, asks: 'person' }).said('deviceSet', {
          args: { name: 'locale', value: 'de-DE' },
        });
        expect(asked).toEqual(['Let appdyno put the whole device in de-DE']);
        expect(done.ok).toBe(allow);
        expect(sets).toEqual(allow ? [['locale', 'de-DE']] : []);
        // in a person's words, with no device's id
        if (!allow)
          expect(done.text).toBe(
            'Nothing was changed: the question was denied, or not answered within 2 minutes.',
          );
      } finally {
        off();
      }
    }
  });

  it("on a phone, keeps to itself what could cut the hub's link to it", async () => {
    const { device, sets } = deviceWith({ wifi: 'on' });
    device.virtual = false;
    const { said, rowOf, told } = paneOn(device);
    expect(rowOf(await said('deviceList'), 'wifi')).toEqual({
      name: 'wifi',
      value: 'on',
      on: true,
      why: CUTS_WHY,
    });
    // said first, as the platform is, for the word the pane folds what it has none of under
    expect(told[0]).toEqual({ op: 'answer', name: 'device', platform: 'android', phone: true });
    expect(await said('deviceSet', { args: { name: 'wifi', value: 'off' } })).toEqual({
      op: 'answer',
      name: 'device',
      ok: false,
      text: CUTS_WHY,
    });
    expect(sets).toEqual([]);
  });

  it('applies a preset and saves what is set as one, by the op, and refuses on a phone one that could cut it off', async () => {
    const { device } = deviceWith({ dark_mode: 'off', text_size: '1.0', wifi: 'on' });
    const { said, rowOf } = paneOn(device);
    expect(await said('deviceList')).toMatchObject({ presets: [] });
    const done = await said('deviceSet', {
      args: { name: 'preset', value: 'dark_mode=on text_size=1.3' },
    });
    expect(done).toMatchObject({ ok: true, presets: [] });
    // each row the preset set, as the op read it back, changed here and so put back with the rest
    expect(rowOf(done, 'dark_mode')).toEqual({
      name: 'dark_mode',
      value: 'on',
      on: true,
      changed: true,
      was: 'off',
    });
    expect(rowOf(done, 'text_size')).toEqual({
      name: 'text_size',
      value: '1.3',
      changed: true,
      was: '1.0',
    });
    const saved = await said('deviceSet', { args: { name: 'preset', title: 'night' } });
    expect(saved).toMatchObject({
      ok: true,
      text: 'Saved preset night: dark_mode=on text_size=1.3',
      presets: [{ name: 'night', line: 'dark_mode=on text_size=1.3' }],
    });
    await said('deviceSet', { args: { name: 'preset', value: 'wifi=on', title: 'cut' } });
    // on a phone, by its line or by its name
    const phone = deviceWith({ wifi: 'on' });
    phone.device.virtual = false;
    const onPhone = paneOn(phone.device);
    for (const value of ['wifi=off dark_mode=on', 'cut'])
      expect(await onPhone.said('deviceSet', { args: { name: 'preset', value } })).toMatchObject({
        ok: false,
        text: CUTS_WHY,
      });
    expect(phone.sets).toEqual([]);
  });

  it('reads a switch as it stands', () => {
    expect(switchOf('dark_mode', 'default (now off)')).toBe(false);
    expect(switchOf('animations', '0,0.0,0')).toBe(false);
    expect(switchOf('reduce_motion', '1,1,1')).toBe(false);
    expect(switchOf('dark_mode', 'auto')).toBeUndefined();
    // a state of the moment after the switch is no part of it
    expect(switchOf('doze', 'on (now IDLE)')).toBe(true);
    expect(switchOf('doze', 'off (now IDLE)')).toBe(false);
  });

  it("reads no app's own condition, as the pane sets the whole device's", async () => {
    const asked: string[] = [];
    const { device } = deviceWith({});
    const get = device.settings.get.bind(device.settings);
    device.settings.get = (name, app) => {
      asked.push(name);
      return get(name, app);
    };
    const list = await paneOn(device).said('deviceList');
    expect(asked).toContain('doze');
    expect(asked).not.toContain('standby_bucket');
    expect((list.conditions as { name: string }[]).map((r) => r.name)).not.toContain('background');
  });

  it("offers a foldable's own poses on its row, and none on a row that has no list", async () => {
    const { device } = deviceWith({ fold: 'default (now open)' });
    const poses = ['closed', 'half_opened', 'open', 'rear_display'];
    device.settings.choices = (name) => Promise.resolve(name === 'fold' ? poses : undefined);
    const { said, rowOf } = paneOn(device);
    const list = await said('deviceList');
    expect(rowOf(list, 'fold')).toEqual({
      name: 'fold',
      value: 'default (now open)',
      choices: poses,
    });
    expect(rowOf(list, 'thermal')).toEqual({ name: 'thermal', value: 'off' });
    // a pose a person picks goes by the op an agent calls, and the row comes back with the list
    const set = await said('deviceSet', { args: { name: 'fold', value: 'half_opened' } });
    expect(set).toMatchObject({ ok: true, moved: true });
    expect(rowOf(set, 'fold')).toMatchObject({
      value: 'half_opened',
      choices: poses,
      changed: true,
    });
  });

  // the Device pane is the Mac app's, and a simulator's proxy is the Mac's, which scutil reads
  it.runIf(hostCan('hub'))(
    "says each reason a driver gives for what the pane shows in a person's words, with no setting id",
    async () => {
      const refusal = (asked: Promise<unknown>) =>
        asked.then(
          () => '',
          (e: unknown) => (e instanceof Error ? e.message : String(e)),
        );
      const simulator = new IosSimulatorDevice('00000000-0000-4000-8000-000000000001');
      const iphone = new IosPhoneDevice('00008110-0011223344556677');
      const emulator = new AndroidDevice('emulator-5999', new Adb());
      const phone = new AndroidDevice('R5PHONE0SERIAL', new Adb());
      const said = [
        ...(await Promise.all(
          (
            [
              'animations',
              'network',
              'battery',
              'wifi',
              'fold',
              'thermal',
              'web_inspector',
              'auto_lock',
              'assistive_touch',
            ] as const
          ).map((name) => refusal(simulator.settings.get(name))),
        )),
        must(await simulator.settings.cannotSet('proxy'), 'the proxy'),
        ...(await Promise.all(
          (['reduce_transparency', 'thermal', 'web_inspector', 'auto_lock'] as const).map((name) =>
            refusal(emulator.settings.get(name)),
          ),
        )),
        ...(await Promise.all(
          (['animations', 'battery', 'fold', 'locale', 'bold_text'] as const).map((name) =>
            refusal(iphone.settings.get(name)),
          ),
        )),
        ...(['call', 'sms'] as const).map((e) => simulator.events.cannot(e)),
        ...(['biometric', 'call', 'sms'] as const).map((e) => phone.events.cannot(e)),
        ...(['biometric', 'call', 'sms'] as const).map((e) => iphone.events.cannot(e)),
        'this device does not fold: its states are default',
        CUTS_WHY,
      ].map((why) => must(why, 'a reason'));
      iphone.close();
      emulator.close();
      phone.close();
      simulator.close();
      expect(said.filter((why) => !why)).toEqual([]);
      // CUTS_WHY is the window's own, a person's already
      expect(said.filter((why) => why !== CUTS_WHY && personal(why) === why)).toEqual([]);
      expect(said.map(personal).filter((words) => /_|^(?!iOS)[a-z]/.test(words))).toEqual([]);
      expect(personal('the device did something else')).toBe('the device did something else');
      // a row a device has none of is not shown; one it cannot change from here stands with why
      expect(noneOfIt("Android has no liquid_glass switch: it is iOS's")).toBe(true);
      expect(personal("Android has no liquid_glass switch: it is iOS's")).toBe(
        'Only iOS has this.',
      );
      expect(noneOfIt("doze is Android's: iOS has none to set")).toBe(true);
      expect(noneOfIt('iOS has no animations setting: use reduce_motion')).toBe(true);
      expect(noneOfIt('a simulator has no telephony: it cannot take a call')).toBe(true);
      // an Xcode with no word of a simulator's displays says so of each of them, foldable or not
      expect(noneOfIt('devicectl listed no display of this simulator, so its fold')).toBe(true);
      expect(noneOfIt('a phone has no calls: only an emulator console has')).toBe(false);
      expect(noneOfIt('this device has no TalkBack installed')).toBe(false);
      // an iPhone's Settings app holds these: on the others they are no row
      expect(noneOfIt('a simulator has no Auto-Lock: its screen does not lock by itself')).toBe(
        true,
      );
      expect(noneOfIt("assistive_touch is an iPhone's: Android has no such menu")).toBe(true);
    },
  );

  // before the device is read, the Mac app's Device pane hides a row it names as one platform's
  it.runIf(hostCan('hub'))(
    "names as one platform's only a row each device of the other has none of",
    async () => {
      const source = readFileSync(
        join(import.meta.dirname, '../../../mac/Viewer/DeviceRow.m'),
        'utf8',
      );
      const only = [
        ...source.matchAll(
          /^\s*\{"(\w+)", "[^"]*", MVRow\w+, (?:NULL|"[^"]*"), "(ios|android)"\},$/gm,
        ),
      ].map((m) => ({ name: m[1] as SettingName, ios: m[2] === 'ios' }));
      const android = [
        new AndroidDevice('emulator-5999', new Adb()),
        new AndroidDevice('R5PHONE0SERIAL', new Adb()),
      ];
      const ios = [
        new IosSimulatorDevice('00000000-0000-4000-8000-000000000001'),
        new IosPhoneDevice('00008110-0011223344556677'),
      ];
      const kept = await Promise.all(
        only.flatMap(({ name, ios: of }) =>
          (of ? android : ios).map(async (d) => {
            const why = await d.settings.get(name).then(
              () => 'read',
              (e: unknown) => (e instanceof Error ? e.message : String(e)),
            );
            return noneOfIt(why) ? [] : [`${name} on ${d.serial}: ${why}`];
          }),
        ),
      );
      for (const d of [...android, ...ios]) d.close();
      expect(only.length).toBeGreaterThan(10);
      expect(kept.flat()).toEqual([]);
    },
  );
});
