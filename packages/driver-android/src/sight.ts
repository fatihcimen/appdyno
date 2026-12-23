import { colorFilterOf } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { shq } from './adb.js';

type Shell = (command: string) => Promise<string>;

/** The screen reader's service, where a device has one: Google's TalkBack, or Samsung's of the same name. */
const READERS = [
  'com.google.android.marvin.talkback/com.google.android.marvin.talkback.TalkBackService',
  'com.samsung.android.accessibility.talkback/com.samsung.android.marvin.talkback.TalkBackService',
];
const SERVICES = 'enabled_accessibility_services';
export const NO_READER = 'this device has no TalkBack installed: install it from Google Play';
export const READER_ON =
  "TalkBack takes a person's touches now: a tap selects, a double tap acts; appdyno's taps still act";
/** Seen on an emulator with API 36: the display's colour matrix was the filter's, and a screenshot's pixels were not. */
export const AFTER_SCREENSHOTS =
  'Android applies it as the screen is drawn, after a screenshot is taken: a screenshot keeps its colours';

/** Android's colour correction by its number, `accessibility_display_daltonizer`, as iOS names each filter. */
const DALTONIZER: Record<string, string> = {
  grayscale: '0',
  protanopia: '11',
  deuteranopia: '12',
  tritanopia: '13',
};

/** The accessibility services a person turned on, of which a screen reader is one: each other is left as it is. */
const servicesOf = (v: string) => (v === 'null' ? [] : v.split(':').filter(Boolean));

/** Bold text, read by apps from API 31 as `Configuration.fontWeightAdjustment`. */
const BOLD = 'font_weight_adjustment';
const BOLD_SDK = 31;
/** What Settings' Bold text writes: a bold weight less a regular one, 700 - 400. */
const BOLD_WEIGHT = '300';
export const noBold = (sdk: number) =>
  `bold text is Android 12's and later (API ${BOLD_SDK}): this device has API ${sdk}`;

/**
 * What a person who does not see the screen, or sees it poorly, turns on: the screen reader, TalkBack, by its service
 * beside any other service the device runs, the colour correction Android calls the daltonizer, and bold text.
 */
export class AndroidSight {
  constructor(private readonly sh: Shell) {}

  private sdk: number | undefined;

  private secure = async (key: string) => (await this.sh(`settings get secure ${key}`)).trim();

  /** Below API 31 nothing reads the weight: a put there would read back as set and change nothing. */
  private async boldReads() {
    this.sdk ??= Number((await this.sh('getprop ro.build.version.sdk')).trim());
    if (this.sdk < BOLD_SDK) throw new DeviceError('UNSUPPORTED', noBold(this.sdk));
  }

  /** `on` at Settings' weight, `off` unset or 0, else the weight itself, so that it goes back as it was. */
  async bold() {
    await this.boldReads();
    const v = await this.secure(BOLD);
    return v === BOLD_WEIGHT ? 'on' : v === 'null' || v === '0' ? 'off' : v;
  }

  /** `off` deletes the key, as a device that never had it left it. */
  async setBold(value: string) {
    await this.boldReads();
    if (value !== 'on' && value !== 'off' && !/^-?\d+$/.test(value))
      throw new DeviceError('INVALID_ARGUMENT', `bold_text: on or off, not ${value}`);
    await this.sh(
      value === 'off'
        ? `settings delete secure ${BOLD}`
        : `settings put secure ${BOLD} ${value === 'on' ? BOLD_WEIGHT : value}`,
    );
    return undefined;
  }

  /** On only while TalkBack's service is on and accessibility is too. */
  async reader() {
    const on = servicesOf(await this.secure(SERVICES)).some((s) => READERS.includes(s));
    return on && (await this.secure('accessibility_enabled')) === '1' ? 'on' : 'off';
  }

  /** What a touch means once TalkBack is on: seen on an emulator with API 36, appdyno's tap still acted. */
  async setReader(value: string) {
    if (value !== 'on' && value !== 'off')
      throw new DeviceError('INVALID_ARGUMENT', `voiceover: on or off, not ${value}`);
    const others = servicesOf(await this.secure(SERVICES)).filter((s) => !READERS.includes(s));
    let services = others;
    if (value === 'on') {
      const installed = (await this.sh('pm list packages')).split(/\r?\n/);
      const reader = READERS.find((r) => installed.includes(`package:${r.split('/')[0] ?? ''}`));
      if (!reader) throw new DeviceError('UNSUPPORTED', NO_READER);
      services = [...others, reader];
    }
    // one word to the device's shell: a service's class may hold a $, as an inner class does, which it would read as its own
    await this.sh(
      services.length > 0
        ? `settings put secure ${SERVICES} ${shq(services.join(':'))}; settings put secure accessibility_enabled 1`
        : `settings delete secure ${SERVICES}; settings put secure accessibility_enabled 0`,
    );
    return value === 'on' ? READER_ON : undefined;
  }

  /** `none` while correction is off, else the filter its number names, or the number itself where none does. */
  async filter() {
    if ((await this.secure('accessibility_display_daltonizer_enabled')) !== '1') return 'none';
    // unset, Android corrects for deuteranomaly
    const n = await this.secure('accessibility_display_daltonizer');
    const named = Object.entries(DALTONIZER).find(([, v]) => v === (n === 'null' ? '12' : n));
    return named?.[0] ?? `daltonizer ${n}`;
  }

  // shortcut: none turns correction off and leaves its number as the last filter set, not as a person had chosen it
  async setFilter(value: string) {
    // a number `filter` had no name for goes back as it was read
    const n = /^daltonizer (\d+)$/.exec(value)?.[1] ?? DALTONIZER[colorFilterOf(value)];
    await this.sh(
      n === undefined
        ? 'settings put secure accessibility_display_daltonizer_enabled 0'
        : `settings put secure accessibility_display_daltonizer ${n}; settings put secure accessibility_display_daltonizer_enabled 1`,
    );
    return n === undefined ? undefined : AFTER_SCREENSHOTS;
  }
}
