import { execFileSync } from 'node:child_process';
import { beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { Adb, androidProvider, LANGUAGE_AT_START, simulatorProvider } from './workspace.js';
import { opsOn, type Call } from './helpers.js';
import { untilWithin } from './until.js';

/**
 * Conditions against what they cost, on the fixture. Airplane mode and mobile data are read back and proven
 * by the host being out of reach from the device and in reach again after `restore`; a fingerprint by the
 * fixture's own prompt; a keychain by an item the fixture saved and can no longer read. On the emulator
 * APPDYNO_ANDROID_SERIAL names and the simulator APPDYNO_IOS_UDID names. The emulator must have no fingerprint and
 * no screen lock: the tool gives it both, and takes both away at restore.
 */
const APP = 'dev.appdyno.fixture';
const ANDROID = process.env.APPDYNO_ANDROID_SERIAL ?? '';
/** A phone's radios, lock and fingerprint are a person's: never a suite's to change. */
const EMULATOR = ANDROID.startsWith('emulator-');
const SIMULATOR = process.env.APPDYNO_IOS_UDID ?? '';

/** Ended after a minute: a start waited for has no end of its own, and holds this process with the test's own limit. */
const adb = (...words: string[]) =>
  execFileSync('adb', ['-s', ANDROID, 'shell', ...words], {
    encoding: 'utf8',
    timeout: 60_000,
  }).trim();
/** The emulator's way to this Mac, as a device reaches it: no route, no answer. */
const reaches = () => {
  try {
    adb('ping', '-c', '1', '-W', '2', '10.0.2.2');
    return true;
  } catch {
    return false;
  }
};
const until = untilWithin(15_000);
/** Whether what is in front goes by `name`. */
const front = (name: string) =>
  new RegExp(`mFocusedApp=.*${name}`).test(adb('dumpsys', 'window', 'displays'));

const value = async (call: Call, name: string) => (await call('set_device', { name })).data.value;
const set = async (call: Call, name: string, to: string) => {
  const r = await call('set_device', { name, value: to });
  expect(r.error ? r.text : '').toBe('');
  return r;
};
const result = async (call: Call, text: string) =>
  (await call('check_element', { selector: { id: 'result', text }, timeoutMs: 8_000 })).data.met;

describe.skipIf(!EMULATOR)('conditions on an emulator', () => {
  let call: Call;
  let ctx: ReturnType<typeof opsOn>['ctx'];
  beforeAll(() => {
    const o = opsOn(androidProvider(new Adb()), ANDROID, APP);
    call = o.call;
    ctx = o.ctx;
    return async () => {
      await call('set_device', { name: 'restore' });
      await ctx.end();
      ctx.close();
    };
  });

  it('writes the rotation lock a turn sets down, keeps it past its connection, and puts it back at restore and the session end', async () => {
    const lock = () =>
      ['accelerometer_rotation', 'user_rotation'].map((k) => adb('settings', 'get', 'system', k));
    // from auto-rotate on, as a person's phone often is: a lock put back where the lock was proves nothing
    // the session's agent up first: one it starts in place of an earlier suite's, kept in another state folder, has the
    // system put back the rotation that agent found, over a lock set after it
    await call('read_screen');
    const [found = 'null'] = lock();
    onTestFinished(() => {
      if (found === 'null') adb('settings', 'delete', 'system', 'accelerometer_rotation');
      else adb('settings', 'put', 'system', 'accelerometer_rotation', found);
    });
    adb('settings', 'put', 'system', 'accelerometer_rotation', '1');
    const was = lock();
    await call('set_device', { name: 'orientation', value: 'landscape_left', read: 'none' });
    await call('set_device', { name: 'orientation', value: 'portrait', read: 'none' });
    expect(lock()).toEqual(['0', '0']);
    // a command line's next command finds it as this one left it
    (await ctx.session()).device.close();
    await new Promise((r) => setTimeout(r, 3_000));
    expect(lock()).toEqual(['0', '0']);
    const back = await call('set_device', { name: 'restore' });
    expect(back.text).toContain(
      `orientation: auto-rotate ${String(was[0])}, rotation ${String(was[1])}`,
    );
    expect(lock()).toEqual(was);
    await call('set_device', { name: 'orientation', value: 'landscape_left', read: 'none' });
    expect(await ctx.end()).toEqual([]);
    expect(lock()).toEqual(was);
  });

  it('puts a turn back so that it holds once an app opens, where the person locks the screen and the home screen is in front', async () => {
    const lock = () =>
      ['accelerometer_rotation', 'user_rotation'].map((k) => adb('settings', 'get', 'system', k));
    await call('read_screen');
    const [found = 'null'] = lock();
    onTestFinished(() => {
      if (found === 'null') adb('settings', 'delete', 'system', 'accelerometer_rotation');
      else adb('settings', 'put', 'system', 'accelerometer_rotation', found);
    });
    const VIEW = 'android.intent.action.VIEW';
    const opened = () =>
      adb('am', 'start', '-W', '-a', VIEW, '-d', 'appdyno-fixture://open/list', APP);
    // once the app is in front: what an earlier turn left with the home screen is written as it opens
    opened();
    adb('settings', 'put', 'system', 'accelerometer_rotation', '0');
    adb('settings', 'put', 'system', 'user_rotation', '0');
    expect(lock()).toEqual(['0', '0']);
    // by a condition written down, then as the hub's Rotate turns it, which the agent puts back itself
    await call('set_device', { name: 'orientation', value: 'landscape_left', read: 'none' });
    expect(lock()).toEqual(['0', '1']);
    adb('input', 'keyevent', 'HOME');
    await new Promise((r) => setTimeout(r, 1_500));
    const back = await call('set_device', { name: 'restore' });
    expect(back.data.notRestored).toBeUndefined();
    opened();
    expect(lock()).toEqual(['0', '0']);
    const { device } = await ctx.session();
    await device.setOrientation(1);
    expect(lock()).toEqual(['0', '1']);
    adb('input', 'keyevent', 'HOME');
    await new Promise((r) => setTimeout(r, 1_500));
    device.close();
    // the agent lets go 2 s after its last host, and puts the turn back from a page of Settings, home again after it: the
    // rotation tells nothing before that, as it reads 0 over the home screen, whatever the system kept to write later
    await until('the page the turn goes back from', () => front('com.android.settings/'));
    await until('the home screen', () => front('[Ll]auncher'));
    opened();
    expect(lock()).toEqual(['0', '0']);
  });

  it('puts a turn back so that it holds where the app was stopped just before, as a flow whose teardown stops it does', async () => {
    const lock = () =>
      ['accelerometer_rotation', 'user_rotation'].map((k) => adb('settings', 'get', 'system', k));
    await call('read_screen');
    const [found = 'null'] = lock();
    onTestFinished(() => {
      if (found === 'null') adb('settings', 'delete', 'system', 'accelerometer_rotation');
      else adb('settings', 'put', 'system', 'accelerometer_rotation', found);
    });
    const list = ['-a', 'android.intent.action.VIEW', '-d', 'appdyno-fixture://open/list', APP];
    const opened = () => adb('am', 'start', '-W', ...list);
    opened();
    adb('settings', 'put', 'system', 'accelerometer_rotation', '0');
    adb('settings', 'put', 'system', 'user_rotation', '0');
    // the home screen is still coming in front as the turn goes back: about one in ten came back with the next app
    const held: string[] = [];
    for (let i = 0; i < 12; i++) {
      await call('set_device', { name: 'orientation', value: 'landscape_left', read: 'none' });
      expect(lock()).toEqual(['0', '1']);
      adb('am', 'force-stop', APP);
      const back = await call('set_device', { name: 'restore' });
      expect(back.data.notRestored).toBeUndefined();
      opened();
      held.push(lock().join());
    }
    expect(held).toEqual(held.map(() => '0,0'));
  });

  it('leaves a turn no condition wrote down to UI automation, which puts the rotation back when it is let go', async () => {
    const lock = () =>
      ['accelerometer_rotation', 'user_rotation'].map((k) => adb('settings', 'get', 'system', k));
    const was = lock();
    // as the hub's Rotate turns it: straight to the device, nothing written down
    const { device } = await ctx.session();
    await device.setOrientation(1);
    expect(lock()).toEqual(['0', '1']);
    device.close();
    await until('the rotation back', () => lock().join() === was.join());
  });

  it('puts a turn no condition wrote down back where its agent is ended before it lets go, as a phone session ends', async () => {
    const lock = () =>
      ['accelerometer_rotation', 'user_rotation'].map((k) => adb('settings', 'get', 'system', k));
    const was = lock();
    const { device } = await ctx.session();
    await device.setOrientation(1);
    expect(lock()).toEqual(['0', '1']);
    // at once, as a phone's session end takes the agent off: no release, which waits 2 s for a host to come back. A
    // stop of this process's own is no loss, and is heard as none
    await device.stopAgent();
    await until('the rotation back', () => lock().join() === was.join());
  });

  it('puts text_size back as the device had it, unset or 1.0, and the languages the system writes beside it', async () => {
    const read = () =>
      ['font_scale', 'system_locales'].map((k) => adb('settings', 'get', 'system', k));
    // a suite before this one may have left the scale at 1.0: it starts unset, and goes back as it was at the end
    const before = read();
    adb('settings', 'delete', 'system', 'font_scale');
    const unset = read();
    for (const start of ['unset', '1.0']) {
      if (start === '1.0') adb('settings', 'put', 'system', 'font_scale', '1.0');
      const was = read();
      await set(call, 'text_size', '1.3');
      expect(read()[0]).toBe('1.3');
      await call('set_device', { name: 'restore' });
      expect(read(), start).toEqual(was);
    }
    adb('settings', 'delete', 'system', 'font_scale');
    expect(read()).toEqual(unset);
    if (before[0] !== 'null') adb('settings', 'put', 'system', 'font_scale', before[0] ?? '1.0');
  });

  it('sets the whole device in Turkish and puts it back, with the scale and the languages it had unset still unset', async () => {
    const read = () =>
      ['font_scale', 'system_locales'].map((k) => adb('settings', 'get', 'system', k));
    const was = read();
    const tr = await call('set_device', { name: 'locale', value: 'tr-TR', app: '' });
    expect(tr.error ? tr.text : '').toBe('');
    expect(adb('getprop', 'persist.sys.locale')).toBe('tr-TR');
    expect(read()).toEqual(was);
    expect((await call('set_device', { name: 'restore' })).text).toMatch(/locale: en/);
    expect(read()).toEqual(was);
  });

  it('turns dark mode on and puts back what the device had, unset too', async () => {
    const keys = [
      'ui_night_mode',
      'ui_night_mode_custom_type',
      'dark_theme_custom_start_time',
      'dark_theme_custom_end_time',
    ];
    const read = () => [
      adb('cmd', 'uimode', 'night'),
      ...keys.map((k) => adb('settings', 'get', 'secure', k)),
    ];
    const was = read();
    await set(call, 'dark_mode', 'on');
    expect(read()[0]).toBe('Night mode: yes');
    await call('set_device', { name: 'restore' });
    expect(read()).toEqual(was);
  });

  it('turns high contrast text on and puts back the 0 or the nothing the device had', async () => {
    const contrast = () => adb('settings', 'get', 'secure', 'high_text_contrast_enabled');
    const unset = contrast();
    for (const start of ['0', unset]) {
      if (start === '0') adb('settings', 'put', 'secure', 'high_text_contrast_enabled', '0');
      else adb('settings', 'delete', 'secure', 'high_text_contrast_enabled');
      await set(call, 'increase_contrast', 'on');
      expect(contrast()).toBe('1');
      await call('set_device', { name: 'restore' });
      expect(contrast()).toBe(start);
    }
  });

  it('puts back the :0 proxy and the -1 download cap a device held for none', async () => {
    const read = () =>
      ['http_proxy', 'ingress_rate_limit_bytes_per_second'].map((k) =>
        adb('settings', 'get', 'global', k),
      );
    adb('settings', 'put', 'global', 'http_proxy', ':0');
    adb('settings', 'put', 'global', 'ingress_rate_limit_bytes_per_second', '-1');
    try {
      await set(call, 'proxy', '127.0.0.1:18089');
      await set(call, 'network', '100000');
      await call('set_device', { name: 'restore' });
      expect(read()).toEqual([':0', '-1']);
    } finally {
      adb('settings', 'delete', 'global', 'http_proxy');
      adb('settings', 'delete', 'global', 'ingress_rate_limit_bytes_per_second');
    }
  });

  it('turns mobile data off and on, read back, and the device loses this Mac', async () => {
    // with Wi-Fi off: an emulator's Wi-Fi reaches this Mac by itself, with mobile data off or on
    await set(call, 'wifi', 'off');
    expect(await value(call, 'mobile_data')).toBe('on');
    await until('this Mac by mobile data', reaches);
    await set(call, 'mobile_data', 'off');
    expect(await value(call, 'mobile_data')).toBe('off');
    await until('the network gone', () => !reaches());
    const r = await call('set_device', { name: 'restore' });
    expect(r.text).toContain('mobile_data: on');
    expect(await value(call, 'mobile_data')).toBe('on');
    expect(await value(call, 'wifi')).toBe('on');
    await until('the network back', reaches);
  });

  it('turns airplane mode on, read back, cuts everything, and restore brings it all back', async () => {
    expect(await value(call, 'airplane')).toBe('off');
    await set(call, 'airplane', 'on');
    expect(await value(call, 'airplane')).toBe('on');
    expect(await value(call, 'wifi')).toBe('off');
    await until('the network gone', () => !reaches());
    await call('set_device', { name: 'restore' });
    expect(await value(call, 'airplane')).toBe('off');
    await until('the network back', reaches);
    await until('Wi-Fi on', () => adb('settings', 'get', 'global', 'wifi_on') === '1');
  });

  it('asks nothing of Wi-Fi turned off while airplane mode holds it off, so it comes back as that ends', async () => {
    await until('Wi-Fi on', () => adb('settings', 'get', 'global', 'wifi_on') === '1');
    await set(call, 'airplane', 'on');
    // 3: off until airplane mode ends; `svc wifi disable` would have made it 0, off for good
    expect(adb('settings', 'get', 'global', 'wifi_on')).toBe('3');
    expect((await set(call, 'wifi', 'off')).text).toContain('nothing changed');
    expect(adb('settings', 'get', 'global', 'wifi_on')).toBe('3');
    await call('set_device', { name: 'restore' });
    expect(await value(call, 'airplane')).toBe('off');
    await until('Wi-Fi on', () => adb('settings', 'get', 'global', 'wifi_on') === '1');
    await until('the network back', reaches);
  });

  it('turns Wi-Fi off and on, by the state of the radio', async () => {
    await set(call, 'wifi', 'off');
    expect(await value(call, 'wifi')).toBe('off');
    expect(adb('cmd', 'wifi', 'status')).toContain('Wifi is disabled');
    await set(call, 'wifi', 'on');
    expect(await value(call, 'wifi')).toBe('on');
    expect(adb('cmd', 'wifi', 'status')).toContain('Wifi is enabled');
    await call('set_device', { name: 'restore' });
  });

  it('refuses what is not on or off, and changes nothing', async () => {
    const r = await call('set_device', { name: 'wifi', value: 'half' });
    expect(r.data.code).toBe('INVALID_ARGUMENT');
    expect(r.text).toContain('wifi: on or off, not half');
  });

  it('enrols a fingerprint through Settings, answers the fixture, and takes its PIN back off', async () => {
    const counts = () => /"count":(\d+)/.exec(adb('dumpsys', 'fingerprint'))?.[1];
    // with a lock, a check without its credential fails the command
    const unlocked = () =>
      adb('cmd lock_settings verify 2>&1 || true').includes('verified successfully');
    expect([counts(), unlocked()]).toEqual(['0', true]);
    const none = await call('set_device', { name: 'biometric', value: 'match' });
    expect(none.data.code).toBe('NOT_FOUND');
    expect(none.text).toContain('no fingerprint is enrolled');
    const enrolled = await set(call, 'biometric', 'enroll');
    expect(enrolled.text).toContain(
      'the screen lock is PIN 1234 for it: restore takes the PIN off, and the fingerprints with it',
    );
    expect([counts(), unlocked()]).toEqual(['1', false]);
    expect((await set(call, 'biometric', 'enroll')).text).toBe('biometric: enroll');
    await call('manage_app', { action: 'stop' });
    const nobody = await call('set_device', { name: 'biometric', value: 'match' });
    expect(nobody.data.code).toBe('NOT_FOUND');
    expect(nobody.text).toContain('an app must be asking');

    await call('open_link', { url: 'appdyno-fixture://open/biometric' });
    await call('tap_screen', { selector: { id: 'authenticate' } });
    await call('check_element', { selector: { text: 'Fixture sign-in' }, timeoutMs: 5_000 });
    await set(call, 'biometric', 'nomatch');
    // the system's prompt stays up over the fixture, and says it itself
    expect(
      (await call('check_element', { selector: { text: 'Not recognized' }, timeoutMs: 8_000 })).data
        .met,
    ).toBe(true);
    await set(call, 'biometric', 'match');
    expect(await result(call, 'Authenticated')).toBe(true);

    const back = await call('set_device', { name: 'restore' });
    expect(back.text).toContain('screen_lock: none');
    expect([counts(), unlocked()]).toEqual(['0', true]);
  });

  it('sets the whole device in Turkish below API 33, which Settings reads, and puts it back', async (t) => {
    if (Number(adb('getprop', 'ro.build.version.sdk')) >= 33) t.skip();
    const was = await value(call, 'locale');
    expect(was).toMatch(/^en/);
    await set(call, 'locale', 'tr-TR');
    expect([await value(call, 'locale'), adb('getprop', 'persist.sys.locale')]).toEqual([
      'tr-TR',
      'tr-TR',
    ]);
    await call('open_link', { settings: 'general' });
    expect(
      (await call('check_element', { selector: { text: 'Ayarlar' }, timeoutMs: 8_000 })).data.met,
    ).toBe(true);
    const back = await call('set_device', { name: 'restore' });
    expect(back.text).toContain(`locale: ${String(was)}`);
    expect(adb('getprop', 'persist.sys.locale')).toBe(was);
    await call('press_key', { key: 'home' });
  });

  it('folds a foldable by its device state, read back, and restore ends the request', async (t) => {
    const override = () => /mOverrideState=(.*)/.exec(adb('dumpsys device_state'))?.[1];
    if (!adb('cmd device_state print-states 2>&1 || true').includes("name='CLOSED'")) t.skip();
    expect([await value(call, 'fold'), override()]).toEqual([
      'default (now open)',
      'Optional.empty',
    ]);
    await set(call, 'fold', 'closed');
    expect(await value(call, 'fold')).toBe('closed');
    expect(override()).toContain("name='CLOSED'");
    const back = await call('set_device', { name: 'restore' });
    expect(back.text).toContain('fold: default (now open)');
    expect([await value(call, 'fold'), override()]).toEqual([
      'default (now open)',
      'Optional.empty',
    ]);
  });

  it('says Android has no keychain', async () => {
    const r = await call('set_device', { name: 'keychain', value: 'reset' });
    expect(r.data.code).toBe('UNSUPPORTED');
    expect(r.text).toContain('Android has no keychain');
  });
});

describe.skipIf(!SIMULATOR)('conditions on a simulator', () => {
  let call: Call;
  let ctx: ReturnType<typeof opsOn>['ctx'];
  beforeAll(() => {
    const o = opsOn(simulatorProvider(), SIMULATOR, APP);
    call = o.call;
    ctx = o.ctx;
    return async () => {
      await o.ctx.end();
      o.ctx.close();
    };
  });

  it('empties the keychain of what an app saved, and counts it', async () => {
    // a simulator other suites ran on holds items of its own: the count is of the one saved here
    await set(call, 'keychain', 'reset');
    await call('open_link', { url: 'appdyno-fixture://open/keychain' });
    await call('tap_screen', { selector: { id: 'save' } });
    expect(await result(call, 'Saved')).toBe(true);
    await call('tap_screen', { selector: { id: 'read' } });
    expect(await result(call, 'Found')).toBe(true);
    const r = await set(call, 'keychain', 'reset');
    expect(r.text).toBe('the keychain is empty: it held 1 items');
    await call('tap_screen', { selector: { id: 'read' } });
    expect(await result(call, 'Not found')).toBe(true);
    expect((await set(call, 'keychain', 'reset')).text).toContain('it held 0 items');
  });

  it('answers a prompt for a face', async () => {
    // from none enrolled, where devicectl reads it (Xcode 27): a face found enrolled is kept as found, and its restore
    // would prove nothing. One taken off here goes back on after; an Xcode before it enrols by what nothing reads back
    const { settings } = (await ctx.session()).device;
    const had = await settings.get('enrolment').catch(() => undefined);
    if (had === 'on') {
      await settings.set('enrolment', 'off');
      onTestFinished(async () => {
        await settings.set('enrolment', 'on');
      });
    }
    await set(call, 'biometric', 'enroll');
    await call('open_link', { url: 'appdyno-fixture://open/biometric' });
    await call('tap_screen', { selector: { id: 'authenticate' } });
    // the scan begins a moment after the request, and takes no answer before it
    await new Promise((r) => setTimeout(r, 2_000));
    await set(call, 'biometric', 'nomatch');
    const miss = await call('check_element', {
      selector: { text: 'Face Not Recognized' },
      timeoutMs: 8_000,
    });
    expect(miss.data.met).toBe(true);
    await call('answer_alert', { answer: 'Try Face ID Again' });
    await new Promise((r) => setTimeout(r, 2_000));
    await set(call, 'biometric', 'match');
    expect(await result(call, 'Authenticated')).toBe(true);
    // Xcode 27 enrols by devicectl, written down: restore takes off what was enrolled here, and nothing else
    const back = await call('set_device', { name: 'restore' });
    expect(back.text).toBe(had === undefined ? 'nothing was changed' : 'restored enrolment: off');
    if (had !== undefined) expect(await settings.get('enrolment')).toBe('off');
  });

  it('holds one app in a language for its launches, or with app "" the whole simulator', async () => {
    const PREFS = 'com.apple.Preferences';
    const global = () =>
      execFileSync(
        'xcrun',
        ['simctl', 'spawn', SIMULATOR, 'defaults', 'read', '-g', 'AppleLocale'],
        {
          encoding: 'utf8',
        },
      ).trim();
    const before = global();
    // a check that fails with the simulator in Turkish leaves it so for the next suite, whose launches then read Turkish
    onTestFinished(async () => {
      if (global() !== before) await call('set_device', { name: 'restore' });
    });
    // what a session changes goes back when it ends, and the answer says so
    const back =
      'put back when this session ends, or by restore; it cannot be kept past the session';
    const one = await call('set_device', { name: 'locale', value: 'tr-TR', app: PREFS });
    expect(one.text).toBe(
      `locale: tr-TR; ${PREFS}'s launches by this tool, not the system's own text: app "" for the whole simulator; ${back}`,
    );
    expect(global()).toBe(before);
    await call('launch_app', { app: PREFS });
    expect(
      (await call('check_element', { selector: { text: 'Ayarlar' }, timeoutMs: 10_000 })).data.met,
    ).toBe(true);
    // the app had no language of its own to go back to
    expect((await call('set_device', { name: 'restore' })).text).toBe('restored locale');
    // it ran, so it started again in the simulator's own
    expect(
      (await call('check_element', { selector: { text: 'Settings' }, timeoutMs: 10_000 })).data.met,
    ).toBe(true);

    const whole = await call('set_device', { name: 'locale', value: 'tr-TR', app: '' });
    expect(whole.text).toBe(
      `locale: tr-TR; the whole simulator, and ${LANGUAGE_AT_START}: app for one app's launches; ${back}`,
    );
    expect(global()).toBe('tr_TR');
    await call('set_device', { name: 'restore' });
    expect(global()).toBe(before);
    await call('manage_app', { action: 'stop', app: PREFS });
  });

  it('says a simulator has no radios', async () => {
    const r = await call('set_device', { name: 'airplane', value: 'on' });
    expect(r.data.code).toBe('UNSUPPORTED');
    expect(r.text).toContain("it uses the Mac's network");
  });
});
