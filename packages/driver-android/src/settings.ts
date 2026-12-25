import { LYING, must, type DeviceSettings, sleep, TIMEOUTS, type SettingName } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { type Adb, shq } from './adb.js';
import { AndroidCertificates } from './certificate.js';
import { AndroidBattery } from './battery.js';
import { EmulatorSensors } from './console-conditions.js';
import { AndroidFold } from './fold.js';
import { putUnderHome } from './home-turn.js';
import { AndroidLocale } from './locale.js';
import { isOwn, ownParts } from './own-settings.js';
import { AndroidPower } from './power.js';
import { AndroidRadios, OVER_ITS_NETWORK } from './radios.js';
import { AndroidRecord } from './record-kept.js';
import { leadAgain, leadPort, loopbackPort, unleadPort } from './reverse.js';
import { AndroidScale } from './scale.js';
import { AndroidShaping } from './shaping.js';
import { AndroidSight } from './sight.js';

const ANIMATION_SCALES = [
  'window_animation_scale',
  'transition_animation_scale',
  'animator_duration_scale',
];

/** What `cmd uimode night` writes, of `secure`: a device that never set dark mode has none of them. */
const NIGHT_KEYS = [
  'ui_night_mode',
  'ui_night_mode_custom_type',
  'dark_theme_custom_start_time',
  'dark_theme_custom_end_time',
];
const NIGHT_WORDS: Partial<Record<string, string>> = { yes: 'on', no: 'off' };

/** What a turn of the screen sets, the rotation lock (`1` turns by the sensor) and the user rotation. */
const ROTATION_KEYS = ['accelerometer_rotation', 'user_rotation'];
/** How long the system may take to write a lock of its own after a user rotation, and how often the lock is asked again. */
const ROTATION_HOLDS_MS = 300;
const ROTATION_ASKS = 3;

/** Android's own: high contrast text, the nearest it has to increasing contrast. */
const HIGH_CONTRAST = 'high_text_contrast_enabled';
const NO_THERMAL =
  "this tool sets no thermal state on Android: only an iPhone's, through Xcode's conditions";
/** iOS 26's look, which Android has none of. */
const NO_GLASS = (name: string) => `Android has no ${name} switch: it is iOS's`;
const NO_TRANSPARENCY =
  'Android has no reduce_transparency switch: its blurs are a developer option';
/** What an iPhone's Settings app holds, which Android has in other forms that this tool does not set. */
const IPHONE_ONLY = {
  web_inspector:
    "web_inspector is an iPhone's Safari switch: an Android app's web views are inspected where the app makes them debuggable",
  auto_lock: "auto_lock is an iPhone's here: this tool does not set Android's screen timeout",
  assistive_touch: "assistive_touch is an iPhone's: Android has no such menu",
};

export { BATTERY_BACK, BATTERY_GUARD } from './power.js';

/** The PIN this tool gives an emulator for a fingerprint, and types where Settings asks for it. */
export const EMULATOR_PIN = '1234';
const NOT_A_PHONE_LOCK = "a screen lock is set only on an emulator: a phone's is its owner's";

/**
 * A kill loses what the system's settings took within the last 2 s, which it writes to disk only then: a setting put
 * back just before, an emulator booted again with it changed. Its writes are let through, and synced.
 */
export const ON_DISK = 'sleep 3; sync';

/** A shell command on the device, its errors in its answer. */
export const shellOf = (adb: Adb, serial: string) => (command: string) =>
  adb.exec(serial, `${command} 2>&1`, { timeoutMs: TIMEOUTS.app });

/** Why a phone takes nothing by the emulator's console, which `what` names. */
export const noConsole = (what: string) => `a phone has no ${what}: only an emulator console has`;

/** The emulator's console; `what` names it in a refusal. */
export async function emulatorConsole(adb: Adb, serial: string, what: string, words: string[]) {
  if (!serial.startsWith('emulator-')) throw new DeviceError('UNSUPPORTED', noConsole(what));
  const out = await adb.run(['-s', serial, 'emu', ...words], 30_000);
  // the console answers OK or KO; adb says nothing of it in its exit code
  const ko = /^KO:?\s*(.*)$/m.exec(out);
  if (ko)
    throw new DeviceError(
      'UNSUPPORTED',
      `this emulator refused ${what}: ${must(ko[1], 'a reason')}`,
    );
  return out;
}

export class AndroidSettings implements DeviceSettings {
  constructor(
    private readonly adb: Adb,
    private readonly serial: string,
    /** The session's animations-off option lets go: the agent puts the scales back and holds nothing. */
    private readonly releaseAnimations: () => Promise<void> = () => Promise.resolve(),
    /** The whole device's languages, by the agent, set first when given. */
    deviceLocales: (set?: string) => Promise<string> = () =>
      Promise.reject(new DeviceError('UNSUPPORTED', 'no agent to reach the device languages')),
  ) {
    this.locale = new AndroidLocale(this.sh, async (set) => {
      if (!set) return deviceLocales();
      // the system writes the text scale beside the languages: neither stays written where the device had it unset
      const back = await this.scale.keepingUnset(['font_scale', 'system_locales']);
      const was = await deviceLocales();
      const tags = await deviceLocales(set);
      await back(tags !== was);
      return tags;
    });
    this.fold = new AndroidFold(this.sh);
    this.shaping = new AndroidShaping(serial, this.sh, this.emu);
    this.sensors = new EmulatorSensors((what, ...w) => this.emu(what, ...w), serial);
    this.battery = new AndroidBattery(
      this.sh,
      serial,
      (what, ...w) => this.emu(what, ...w),
      this.power,
    );
    this.radios = new AndroidRadios(this.sh, serial);
    this.certificates = new AndroidCertificates(adb, serial);
    this.record = new AndroidRecord(adb, serial);
    this.own = ownParts(this.sh, this.power, OVER_ITS_NETWORK.test(serial));
  }

  private sh = (c: string) => shellOf(this.adb, this.serial)(c);
  readonly certificates: AndroidCertificates;
  readonly record: AndroidRecord;
  private readonly locale: AndroidLocale;
  private readonly scale = new AndroidScale(this.sh);
  private readonly fold: AndroidFold;
  private readonly shaping: AndroidShaping;
  private readonly sight = new AndroidSight(this.sh);
  private readonly power = new AndroidPower(this.sh);
  private readonly own: ReturnType<typeof ownParts>;
  private readonly battery: AndroidBattery;
  private readonly radios: AndroidRadios;
  private readonly sensors: EmulatorSensors;

  private emu = (what: string, ...words: string[]) =>
    emulatorConsole(this.adb, this.serial, what, words);

  persist() {
    return this.adb.exec(this.serial, ON_DISK).then(() => undefined);
  }

  async choices(name: SettingName) {
    if (name === 'sensor') return this.sensors.names();
    return name === 'fold' ? this.fold.poses() : undefined;
  }

  async willChange(name: SettingName) {
    if (name === 'animations' || name === 'reduce_motion') await this.releaseAnimations();
  }

  /**
   * All three scales, on (1), off (0) or as they were (three values, `null` for a scale never set). The agent's
   * animations-off option gives way first: only one holds the scales' old value at a time, or each would
   * restore over the other.
   */
  async setAnimations(value: string) {
    const v =
      value === 'on' ? ['1', '1', '1'] : value === 'off' ? ['0', '0', '0'] : value.split(',');
    if (v.length !== 3 || v.some((x) => x !== 'null' && !/^\d+(\.\d+)?$/.test(x)))
      throw new DeviceError('INVALID_ARGUMENT', `animations: on or off, not ${value}`);
    await this.releaseAnimations();
    for (const [i, key] of ANIMATION_SCALES.entries()) {
      const scale = must(v[i], 'a scale');
      await this.sh(
        scale === 'null' ? `settings delete global ${key}` : `settings put global ${key} ${scale}`,
      );
    }
  }

  private async getAnimations() {
    const values: string[] = [];
    for (const key of ANIMATION_SCALES)
      values.push((await this.sh(`settings get global ${key}`)).trim());
    return values.join(',');
  }

  async get(name: SettingName, app?: string): Promise<string> {
    if (isOwn(name)) return this.own[name].get(app);
    switch (name) {
      case 'dark_mode': {
        const mode = /Night mode: (\w+)/.exec(await this.sh('cmd uimode night'))?.[1] ?? 'no';
        const unset = (await this.sh('settings get secure ui_night_mode')).trim() === 'null';
        return unset ? `default (now ${NIGHT_WORDS[mode] ?? mode})` : mode;
      }
      case 'text_size':
        return this.scale.get();
      case 'reduce_motion':
      case 'animations':
        return this.getAnimations();
      case 'increase_contrast': {
        const v = (await this.sh(`settings get secure ${HIGH_CONTRAST}`)).trim();
        return v === '1' ? 'on' : v === 'null' ? 'default (now off)' : 'off';
      }
      case 'reduce_transparency':
        throw new DeviceError('UNSUPPORTED', NO_TRANSPARENCY);
      case 'voiceover':
        return this.sight.reader();
      case 'color_filter':
        return this.sight.filter();
      case 'bold_text':
        return this.sight.bold();
      case 'locale':
        return this.locale.get(app);
      case 'network':
        return this.shaping.get();
      case 'sensor':
        return this.sensors.get();
      case 'battery':
        return this.battery.get();
      case 'proxy': {
        const v = (await this.sh('settings get global http_proxy')).trim();
        // `:0` is a value a device may hold, as none, which goes back as it
        return v === 'null' || v === '' ? 'none' : v;
      }
      case 'airplane':
      case 'mobile_data':
      case 'wifi':
        return this.radios.get(name);
      case 'fold':
        return this.fold.get();
      case 'thermal':
        throw new DeviceError('UNSUPPORTED', NO_THERMAL);
      case 'liquid_glass':
      case 'show_borders':
      case 'larger_sizes':
      case 'standby':
      case 'enrolment':
      case 'suspended':
      case 'keyboards':
        throw new DeviceError('UNSUPPORTED', NO_GLASS(name));
      case 'web_inspector':
      case 'auto_lock':
      case 'assistive_touch':
        throw new DeviceError('UNSUPPORTED', IPHONE_ONLY[name]);
      case 'screen_lock':
        // which emulator had none: a serial is reused, and another's lock is not this tool's to clear
        return (await this.unlocked()) ? `none on ${await this.avd()}` : 'pin';
      case 'autocorrect':
        throw new DeviceError('UNSUPPORTED', "an Android keyboard's corrections are not set here");
      case 'orientation': {
        const out = await this.sh(ROTATION_KEYS.map((k) => `settings get system ${k}`).join('; '));
        const [lock = '', turn = ''] = out.split('\n').map((l) => l.trim());
        return `auto-rotate ${lock}, rotation ${turn}`;
      }
    }
  }

  /** With no credential to give, the check passes only where there is none. */
  private async unlocked() {
    return (await this.sh('cmd lock_settings verify')).includes('verified successfully');
  }

  private async avd() {
    return must((await this.emu('its name', 'avd', 'name')).split('\n')[0], 'a line').trim();
  }

  /**
   * On an emulator only, and only this tool's PIN on the emulator it set it on: clearing it deletes the fingerprints
   * with it. One already gone is done.
   */
  private async setScreenLock(value: string) {
    if (!this.serial.startsWith('emulator-'))
      throw new DeviceError('UNSUPPORTED', NOT_A_PHONE_LOCK);
    const on = /^none on (.+)$/.exec(value)?.[1];
    if (on) {
      const now = await this.avd();
      if (now !== on)
        throw new DeviceError(
          'UNSUPPORTED',
          `${this.serial} is ${now} now, not ${on}, whose PIN this tool set: it is put back when ${on} is here`,
        );
      value = 'none';
    }
    if (value === 'none' && (await this.unlocked())) return;
    const change =
      value === 'pin'
        ? { command: `set-pin ${EMULATOR_PIN}`, done: /Pin set/ }
        : value === 'none'
          ? { command: `clear --old ${EMULATOR_PIN}`, done: /cleared/ }
          : undefined;
    if (!change)
      throw new DeviceError('INVALID_ARGUMENT', `screen_lock: pin or none, not ${value}`);
    const out = await this.sh(`cmd lock_settings ${change.command}`);
    if (!change.done.test(out))
      throw new DeviceError(
        'UNSUPPORTED',
        `the screen lock did not change: ${must(out.trim().split('\n')[0], 'a line')}`,
      );
  }

  async set(name: SettingName, value: string, app?: string): Promise<string | undefined> {
    if (isOwn(name)) return this.own[name].set(value, app);
    switch (name) {
      case 'dark_mode': {
        // `default (now off)`: the device's own, put back by deleting what the command writes
        const unset = /^default \(now (\w+)\)$/.exec(value)?.[1];
        const word = unset ?? value;
        const mode =
          ({ on: 'yes', true: 'yes', off: 'no', false: 'no' } as Record<string, string>)[word] ??
          word;
        // a person sets on or off; a schedule of the device's own is read as its word, and goes back by it
        if (!['yes', 'no', 'auto', 'custom_schedule', 'custom_bedtime'].includes(mode))
          throw new DeviceError('INVALID_ARGUMENT', `dark_mode: on or off, not ${value}`);
        await this.sh(`cmd uimode night ${mode}`);
        if (unset) await this.sh(NIGHT_KEYS.map((k) => `settings delete secure ${k}`).join('; '));
        return;
      }
      case 'text_size':
        await this.scale.set(value);
        return;
      case 'reduce_motion':
        await this.setAnimations({ on: 'off', off: 'on' }[value] ?? value);
        return;
      case 'animations':
        await this.setAnimations(value);
        return;
      case 'increase_contrast':
        if (value !== 'on' && value !== 'off' && value !== 'default (now off)')
          throw new DeviceError('INVALID_ARGUMENT', `${name}: on or off, not ${value}`);
        // the device's own is the key gone, as a device that never had it left it
        await this.sh(
          value === 'on'
            ? `settings put secure ${HIGH_CONTRAST} 1`
            : value === 'off'
              ? `settings put secure ${HIGH_CONTRAST} 0`
              : `settings delete secure ${HIGH_CONTRAST}`,
        );
        return;
      case 'reduce_transparency':
        throw new DeviceError('UNSUPPORTED', NO_TRANSPARENCY);
      case 'voiceover':
        return this.sight.setReader(value);
      case 'color_filter':
        return this.sight.setFilter(value);
      case 'bold_text':
        return this.sight.setBold(value);
      case 'locale':
        return this.locale.set(value, app);
      case 'network':
        return this.shaping.set(value);
      case 'proxy':
        await this.setProxy(value);
        return;
      case 'sensor':
        return this.sensors.set(value);
      case 'battery':
        return this.battery.set(value);
      case 'airplane':
      case 'wifi':
      case 'mobile_data':
        await this.radios.set(name, value);
        return;
      case 'screen_lock':
        await this.setScreenLock(value);
        return;
      case 'orientation': {
        if ((LYING as readonly string[]).includes(value))
          throw new DeviceError(
            'UNSUPPORTED',
            `an Android device lies flat only in a person's hand: ${value} is a simulator's`,
          );
        const was = /^auto-rotate (\d+|null), rotation (\d+|null)$/.exec(value);
        if (!was)
          throw new DeviceError('INVALID_ARGUMENT', `orientation: as get reads it, not ${value}`);
        // the user rotation first: the lock's return turns the screen by the sensor, or to it
        const [, lock, turn] = was;
        const put = (k: string, v = '') =>
          v === 'null' ? `settings delete system ${k}` : `settings put system ${k} ${v}`;
        const puts = `${put('user_rotation', turn)}; ${put('accelerometer_rotation', lock)}`;
        await (lock === '0' ? putUnderHome(this.sh, puts) : this.sh(puts));
        // a Xiaomi answers a new user rotation with a lock of its own, a moment after ours: asked again until it holds
        for (let i = 0; i < ROTATION_ASKS; i++) {
          await sleep(ROTATION_HOLDS_MS);
          const now = await this.get('orientation');
          // a screen that turns by its sensor holds as asked whatever user rotation the system wrote beside it
          if (now === value || (lock === '1' && now.startsWith('auto-rotate 1,'))) return;
          await this.sh(put('accelerometer_rotation', lock));
        }
        return;
      }
      case 'fold':
        return this.fold.set(value);
      case 'thermal':
        throw new DeviceError('UNSUPPORTED', NO_THERMAL);
    }
  }

  /**
   * A proxy on this Mac by its loopback address, through `adb reverse`, so that an emulator and a phone
   * reach it the same way and it need not listen on the network. `:0` takes effect at once where deleting
   * the setting alone would not.
   */
  private async setProxy(value: string) {
    const was = await this.get('proxy');
    if (value !== 'none' && value !== ':0' && !/^[\w.-]+:\d+$/.test(value))
      throw new DeviceError('INVALID_ARGUMENT', `proxy: host:port or none, not ${value}`);
    const port = loopbackPort(value);
    if (port) await leadPort(this.adb, this.serial, port);
    await this.sh(`settings put global http_proxy ${value === 'none' ? ':0' : shq(value)}`);
    if (value === 'none') await this.sh('settings delete global http_proxy');
    const old = loopbackPort(was);
    if (old && old !== port) await unleadPort(this.adb, this.serial, old);
  }

  /** The way to a proxy on this Mac, made again where the connection that held it was lost. */
  async proxyAgain(proxy: string) {
    const port = loopbackPort(proxy);
    if (!port || (await this.get('proxy')) !== proxy) return undefined;
    return leadAgain(this.adb, this.serial, port);
  }
}
