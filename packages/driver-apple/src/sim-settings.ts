import {
  androidOnly,
  colorFilterOf,
  LANGUAGE_AT_START,
  NO_SUSPEND,
  ORIENTATIONS,
  type DeviceSettings,
  type SettingName,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import type { RunnerTurn } from './device-ops.js';
import { macProxy } from './network.js';
import { SimulatorAppearance } from './sim-appearance.js';
import { SimulatorCertificates } from './sim-certificate.js';
import {
  enrol,
  enrolled,
  FLAT,
  layFlat,
  lyingFlat,
  simCtl,
  type Flat,
  type SimCtl,
} from './sim-ctl.js';
import { SIM_CANNOT } from './sim-events.js';
import { SimulatorFold } from './sim-fold.js';
import { SimRecord } from './sim-record.js';
import { setStatusBar, statusBar } from './sim-status-bar.js';
import { helperBinary } from './simhelper.js';
import type { Simctl } from './simctl.js';
import {
  appLanguage,
  heldSize,
  holdAppLanguage,
  on,
  textSize,
  wholeLocaleParts,
} from './manage.js';

const TRANSPARENCY = ['com.apple.Accessibility', 'EnhancedBackgroundContrastEnabled'];
/** Seen on iOS 27.2: a tap of appdyno's on a button under VoiceOver only selected it. */
const SIM_READER =
  "VoiceOver takes every touch now, appdyno's too: a tap selects, a double tap acts";

/** How `defaults` says that a key is not set; the last is of a domain nothing wrote to yet, on iOS 27.2. */
const NOT_SET = /does not exist|Could not find key|Domain '[^']*' not found/;

const KEYBOARD = 'com.apple.keyboard.preferences';
const PREDICTIVE = 'com.apple.keyboard.predictive';
/**
 * What a simulator's keyboard does to text after it is typed, as iOS 26.5 and 27.2 name it, each seen doing it:
 * autocorrection replaces a phrase as its field loses the focus, from what prediction offers; two spaces make a period;
 * smart punctuation curls quotes and makes two hyphens a dash. Autocorrection and the period come twice, the second for a
 * hardware keyboard, which Simulator connects as a person chooses.
 */
const CORRECTIONS = [
  [KEYBOARD, 'KeyboardAutocorrection'],
  [KEYBOARD, 'HWKeyboardAutocorrection'],
  [PREDICTIVE, 'KeyboardPrediction'],
  [KEYBOARD, 'KeyboardPeriodShortcut'],
  [KEYBOARD, 'HWKeyboardPeriodShortcut'],
  [KEYBOARD, 'SmartTyping'],
] as const;
/** What an iPhone's Settings app has and an iOS 27.2 simulator's has not, each looked for there. */
const NOT_IN_ITS_SETTINGS = {
  web_inspector:
    "a simulator has no Web Inspector switch: Safari's Advanced page lists none, as Safari and an app's inspectable web views are open to Safari's Develop menu on this Mac",
  auto_lock: 'a simulator has no Auto-Lock: its screen does not lock by itself',
  assistive_touch:
    'a simulator has no AssistiveTouch: its Accessibility settings have no Touch page',
  wifi_proxy: "a simulator has no Wi-Fi of its own: its apps go by this Mac's proxy",
};
/** The one language a locale alone is set with; none for no locale. */
const languagesOf = (locale: string) => (locale ? [locale.replace('_', '-')] : undefined);

/** What tells the keyboard of a change, which then holds for the text it is typing: smart punctuation waits for its next field. */
const KEYBOARD_TOLD = [
  'AppleKeyboardsPreferencesChangedNotification',
  'AppleKeyboardsPredictiveChangedNotification',
];

export class SimulatorSettings implements DeviceSettings {
  constructor(
    private readonly simctl: Simctl,
    private readonly udid: string,
    private readonly fold = new SimulatorFold(udid),
    private readonly turn?: RunnerTurn,
    private readonly ctl: SimCtl = simCtl(udid),
  ) {
    this.certificates = new SimulatorCertificates(simctl, udid);
    this.appearance = new SimulatorAppearance(ctl);
    this.record = new SimRecord(udid);
  }

  private readonly appearance: SimulatorAppearance;

  readonly certificates: SimulatorCertificates;
  readonly record: SimRecord;

  /** The runner comes up before a turn is written down, where a read alone would not start it. */
  async willChange(name: SettingName) {
    if (name === 'orientation') await this.turn?.start();
  }

  async choices(name: SettingName) {
    return name === 'fold' ? this.fold.poses() : undefined;
  }

  /** An app that runs starts again, in what it is held in now. */
  private async restart(app: string) {
    if (!(await this.simctl.pid(this.udid, app).catch(() => 0))) return;
    await this.simctl.terminate(this.udid, app);
    await this.simctl.launch(this.udid, app);
  }

  private ui = async (...words: string[]) =>
    (await this.simctl.exec(['ui', this.udid, ...words])).trim();
  private spawn = (...words: string[]) => this.simctl.exec(['spawn', this.udid, ...words]);
  /**
   * What `defaults` holds for a key, undefined where it is not set, or where nothing wrote to its domain yet, as on a
   * new simulator. A read that failed otherwise, as on a busy Mac, is thrown: taken for not set, it was written down as
   * the state to put back, which deletes a person's own value.
   */
  private read = (...key: string[]) =>
    this.spawn('defaults', 'read', ...key).then(
      (v) => v.trim(),
      (e: unknown) => {
        if (e instanceof Error && NOT_SET.test(e.message)) return undefined;
        throw e;
      },
    );
  /**
   * VoiceOver, a colour filter or Bold Text, as a helper inside the simulator reads it after any change; an iOS without
   * its call refuses.
   */
  private sight = async (...words: string[]) => {
    const said = await this.spawn(await helperBinary('SimAccess'), ...words).catch((e: unknown) => {
      const lacks = e instanceof Error && /this iOS has no \w+/.exec(e.message)?.[0];
      throw lacks
        ? new DeviceError('UNSUPPORTED', `${lacks}: ${words[0] ?? ''} cannot be set on it`)
        : e;
    });
    return said.trim();
  };

  /**
   * The whole simulator's locale, with its languages where they are not the one list `set` makes of a locale, so that
   * what is written down holds both keys as they were: `en_US (languages en-US, tr-TR)`, `none` where it has no list,
   * and no locale before it where it has none.
   */
  private async wholeLocale() {
    const [locale, list] = await Promise.all([
      this.read('-g', 'AppleLocale').then((v) => v ?? ''),
      // an old-style plist: each language on its line, in quotes where it has a hyphen
      this.read('-g', 'AppleLanguages').then((v) =>
        v === undefined
          ? undefined
          : [...v.matchAll(/"([^"]*)"|([\w-]+)/g)].map((m) => m[1] ?? m[2] ?? ''),
      ),
    ]);
    const made = languagesOf(locale);
    return list?.join() === made?.join() && !list === !made
      ? locale
      : `${locale} (languages ${list?.join(', ') ?? 'none'})`.trim();
  }

  /**
   * The keyboards, by their identifiers as the simulator lists them, which a language added brings: `none` where it has
   * no list of its own.
   */
  private async keyboards() {
    const said = await this.read('-g', 'AppleKeyboards');
    if (said === undefined) return 'none';
    return [...said.matchAll(/"([^"]*)"|([^\s(),"]+)/g)].map((m) => m[1] ?? m[2]).join(', ');
  }

  /** Takes off each keyboard `value` does not list, and adds none: `none` takes the list away. */
  private async keepKeyboards(value: string) {
    const now = await this.keyboards();
    const kept = now.split(', ').filter((k) => value.split(', ').includes(k));
    // a list that would keep none is left as it is, which its read back says
    if (now === 'none' || (value !== 'none' && kept.length === 0)) return;
    if (value === 'none') await this.spawn('defaults', 'delete', '-g', 'AppleKeyboards');
    else await this.spawn('defaults', 'write', '-g', 'AppleKeyboards', '-array', ...kept);
    await Promise.all(KEYBOARD_TOLD.map((told) => this.spawn('notifyutil', '-p', told)));
  }

  /** Sets both keys as `wholeLocale` reads them: a locale alone makes its one language, and none removes both. */
  private async setWholeLocale(value: string) {
    const parts = wholeLocaleParts(value);
    const { locale } = parts;
    const languages =
      parts.languages === 'none' ? undefined : (parts.languages ?? languagesOf(locale));
    const wrong = languages?.find((l) => !/^[\w-]+$/.test(l));
    if (wrong !== undefined)
      throw new DeviceError('INVALID_ARGUMENT', `locale: a language is as tr-TR, not ${wrong}`);
    if (locale)
      await this.spawn('defaults', 'write', '-g', 'AppleLocale', locale.replace('-', '_'));
    else await this.spawn('defaults', 'delete', '-g', 'AppleLocale').catch(() => undefined);
    if (languages)
      await this.spawn('defaults', 'write', '-g', 'AppleLanguages', '-array', ...languages);
    else await this.spawn('defaults', 'delete', '-g', 'AppleLanguages').catch(() => undefined);
  }

  async get(name: SettingName, app?: string): Promise<string> {
    switch (name) {
      case 'dark_mode':
        return this.ui('appearance');
      case 'text_size':
        // simctl reads extra-small back as extra-Small
        return (await this.ui('content_size')).toLowerCase();
      case 'reduce_motion': {
        const v = await this.read('com.apple.Accessibility', 'ReduceMotionEnabled');
        return v === '1' ? 'on' : 'off';
      }
      case 'increase_contrast':
        return (await this.ui('increase_contrast')) === 'enabled' ? 'on' : 'off';
      case 'reduce_transparency': {
        const v = await this.read(...TRANSPARENCY);
        return v === '1' ? 'on' : 'off';
      }
      case 'voiceover':
      case 'color_filter':
      case 'bold_text':
        return this.sight(name);
      case 'locale':
        if (app) return appLanguage(this.udid, app);
        return this.wholeLocale();
      case 'animations':
        throw new DeviceError('UNSUPPORTED', 'iOS has no animations setting: use reduce_motion');
      case 'network':
        throw new DeviceError(
          'UNSUPPORTED',
          "a simulator uses the Mac's network: a throttle of the network probe slows one app's requests there, and the Network Link Conditioner all of the Mac's",
        );
      case 'proxy':
        return macProxy();
      case 'battery':
        throw new DeviceError(
          'UNSUPPORTED',
          'a simulator has no battery to set: status_bar on only draws a full one',
        );
      case 'sensor':
        throw new DeviceError(
          'UNSUPPORTED',
          "a simulator has no sensors to set: only an emulator's console sets them",
        );
      case 'airplane':
      case 'wifi':
      case 'mobile_data':
        throw new DeviceError('UNSUPPORTED', SIM_CANNOT.radio);
      case 'screen_lock':
        throw new DeviceError('UNSUPPORTED', 'a simulator has no screen lock to set');
      case 'web_inspector':
      case 'auto_lock':
      case 'assistive_touch':
      case 'wifi_proxy':
        throw new DeviceError('UNSUPPORTED', NOT_IN_ITS_SETTINGS[name]);
      case 'orientation': {
        // the device's turn, written down and put back as Android's rotation lock is; the runner reads one lying flat as
        // upright, and devicectl (Xcode 27) tells the two apart
        const flat = await lyingFlat(this.ctl);
        if (flat) return flat;
        const turns = await this.turn?.now();
        const name = turns === undefined ? undefined : ORIENTATIONS[turns];
        if (!name)
          throw new DeviceError(
            'UNSUPPORTED',
            "a simulator's turn is read by its runner, which is not up",
          );
        return name;
      }
      case 'fold':
        return this.fold.get();
      case 'status_bar':
        return statusBar(this.simctl, this.udid);
      case 'liquid_glass':
      case 'show_borders':
      case 'larger_sizes':
        return this.appearance.get(name);
      case 'standby':
        return this.appearance.standby();
      case 'enrolment':
        return enrolled(this.ctl);
      case 'suspended':
        throw new DeviceError('UNSUPPORTED', NO_SUSPEND);
      case 'autocorrect':
        return this.corrections();
      case 'keyboards':
        return this.keyboards();
      case 'thermal':
        throw new DeviceError(
          'UNSUPPORTED',
          "a simulator has no thermal state of its own: Xcode's conditions are a phone's",
        );
      case 'doze':
      case 'battery_saver':
      case 'standby_bucket':
      case 'background':
      case 'permissions':
      case 'app_links':
      case 'mock_location':
      case 'location_switch':
      case 'compat':
      case 'display':
        throw new DeviceError('UNSUPPORTED', androidOnly(name));
    }
  }

  async set(name: SettingName, value: string, app?: string): Promise<string | undefined> {
    switch (name) {
      case 'dark_mode':
        await this.ui('appearance', on(value, 'dark', 'light'));
        return;
      case 'text_size': {
        const said = await this.ui('content_size', textSize(value));
        heldSize(value, await this.get('text_size'), said);
        return;
      }
      case 'reduce_motion':
        await this.spawn(
          'defaults',
          'write',
          'com.apple.Accessibility',
          'ReduceMotionEnabled',
          '-bool',
          value === 'on' ? 'YES' : 'NO',
        );
        await this.spawn('notifyutil', '-p', 'com.apple.accessibility.reduce.motion.status');
        return;
      case 'increase_contrast':
        await this.ui('increase_contrast', on(value, 'enabled', 'disabled'));
        return;
      case 'reduce_transparency':
        await this.spawn(
          'defaults',
          'write',
          ...TRANSPARENCY,
          '-bool',
          value === 'on' ? 'YES' : 'NO',
        );
        await this.spawn('notifyutil', '-p', 'com.apple.accessibility.reduce.transparency.status');
        return;
      case 'locale':
        if (app) {
          const held = await holdAppLanguage(this.udid, app, value, () => this.restart(app));
          return `${held}: app "" for the whole simulator`;
        }
        await this.setWholeLocale(value);
        return `the whole simulator, and ${LANGUAGE_AT_START}: app for one app's launches`;
      case 'proxy':
        throw new DeviceError('UNSUPPORTED', await this.followsMac());
      case 'voiceover':
        return (await this.sight(name, on(value, 'on', 'off'))) === 'on' ? SIM_READER : undefined;
      case 'color_filter':
        await this.sight(name, colorFilterOf(value));
        return;
      case 'bold_text':
        await this.sight(name, on(value, 'on', 'off'));
        return;
      case 'fold':
        return this.fold.set(value);
      case 'status_bar':
        return setStatusBar(this.simctl, this.udid, value);
      case 'liquid_glass':
      case 'show_borders':
      case 'larger_sizes':
        await this.appearance.set(name, value);
        return;
      case 'standby':
        await this.appearance.setStandby(value);
        return;
      case 'enrolment':
        await enrol(this.ctl, value);
        return;
      case 'suspended':
        throw new DeviceError('UNSUPPORTED', NO_SUSPEND);
      case 'autocorrect':
        return this.correct(value);
      case 'keyboards':
        await this.keepKeyboards(value);
        return;
      case 'orientation': {
        if (Object.values(FLAT).includes(value as Flat)) {
          await layFlat(this.ctl, value as Flat);
          return;
        }
        const turns = ORIENTATIONS.indexOf(value as (typeof ORIENTATIONS)[number]);
        if (!this.turn || turns < 0)
          throw new DeviceError('INVALID_ARGUMENT', `orientation: as get reads it, not ${value}`);
        await this.turn.set(turns as 0 | 1 | 2 | 3);
        return;
      }
      default:
        await this.get(name);
    }
  }

  /** The corrections as they are set: `default` where none is, `off`, or each by its key, `-` for one not set. */
  private async corrections() {
    const read = await Promise.all(
      CORRECTIONS.map(async ([domain, key]) => (await this.read(domain, key)) ?? '-'),
    );
    if (read.every((v) => v === '-')) return 'default';
    if (read.every((v) => v === '0')) return 'off';
    return CORRECTIONS.map(([, key], i) => `${key}=${read[i] ?? '-'}`).join(' ');
  }

  /** `off`, `default`, or each as `corrections` reads it: one not set is deleted, so that it is the system's again. */
  private async correct(value: string) {
    const said = new Map(value.split(' ').map((w) => w.split('=') as [string, string]));
    const values = CORRECTIONS.map(([, key]) =>
      value === 'off' ? '0' : value === 'default' ? '-' : said.get(key),
    );
    if (values.some((v) => v !== '-' && v !== '0' && v !== '1'))
      throw new DeviceError(
        'INVALID_ARGUMENT',
        `autocorrect: off, default, or as get reads it, not ${value}`,
      );
    await Promise.all(
      CORRECTIONS.map(([domain, key], i) =>
        values[i] === '-'
          ? this.spawn('defaults', 'delete', domain, key).catch(() => undefined)
          : this.spawn('defaults', 'write', domain, key, '-bool', values[i] === '1' ? 'YES' : 'NO'),
      ),
    );
    await Promise.all(KEYBOARD_TOLD.map((told) => this.spawn('notifyutil', '-p', told)));
    return undefined;
  }

  async cannotSet(name: SettingName) {
    return name === 'proxy' ? this.followsMac() : undefined;
  }

  private followsMac = async () =>
    `a simulator follows the Mac's proxy, now ${await macProxy()}: set it on the Mac (in the proxy's own settings)`;
}
