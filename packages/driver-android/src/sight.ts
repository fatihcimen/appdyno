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

/**
 * What a person who does not see the screen turns on: the screen reader, TalkBack, by its service beside any other
 * service the device runs, and the colour correction Android calls the daltonizer.
 */
export class AndroidSight {
  constructor(private readonly sh: Shell) {}

  private secure = async (key: string) => (await this.sh(`settings get secure ${key}`)).trim();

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
    const n = DALTONIZER[colorFilterOf(value)];
    await this.sh(
      n === undefined
        ? 'settings put secure accessibility_display_daltonizer_enabled 0'
        : `settings put secure accessibility_display_daltonizer ${n}; settings put secure accessibility_display_daltonizer_enabled 1`,
    );
    return n === undefined ? undefined : AFTER_SCREENSHOTS;
  }
}
