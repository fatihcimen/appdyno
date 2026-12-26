import { DeviceError, type Key, type Modifier } from '@appdyno/protocol';

/** https://developer.android.com/reference/android/view/KeyEvent */
const ANDROID_KEYS: Record<Key, number> = {
  back: 4,
  home: 3,
  enter: 66,
  delete: 67,
  tab: 61,
  appSwitch: 187,
  volumeUp: 24,
  volumeDown: 25,
  power: 26,
  lock: 223,
  escape: 111,
  space: 62,
  arrowUp: 19,
  arrowDown: 20,
  arrowLeft: 21,
  arrowRight: 22,
  mute: 164,
  siri: 219,
};
const LETTER_A = 29;
const DIGIT_0 = 7;
/** `META_*_ON`: Android has no command key, so it is Ctrl there, as this tool's own agent has it. */
const META: Record<Modifier, number> = {
  command: 0x1000,
  control: 0x1000,
  option: 0x02,
  shift: 0x01,
};

/** `mobile: pressKey`'s arguments for a key by its name, a letter or a digit. */
export function androidKey(key: string, modifiers: Modifier[] = []) {
  const named = (ANDROID_KEYS as Record<string, number | undefined>)[key];
  const typed = /[0-9]/.test(key)
    ? DIGIT_0 + Number(key)
    : LETTER_A + key.charCodeAt(0) - 'a'.charCodeAt(0);
  const metastate = modifiers.reduce((all, m) => all | META[m], 0);
  return { keycode: named ?? typed, ...(metastate > 0 && { metastate }) };
}

/** The buttons `mobile: pressButton` presses on an iPhone. */
const IOS_BUTTONS: Record<string, string | undefined> = {
  home: 'home',
  volumeUp: 'volumeup',
  volumeDown: 'volumedown',
};
/** What a key types into the field with the focus. */
const IOS_TYPES: Record<string, string | undefined> = {
  enter: '\n',
  space: ' ',
  tab: '\t',
  delete: '\b',
};

/** How an iPhone in the cloud takes a key: a button of the phone, or text for the field with the focus. */
export function iosKey(key: string, modifiers: Modifier[] = []) {
  const button = IOS_BUTTONS[key];
  if (button) return { button };
  const text = IOS_TYPES[key] ?? (/^[a-z0-9]$/.test(key) ? key : undefined);
  if (text === undefined || modifiers.some((m) => m !== 'shift'))
    throw new DeviceError(
      'UNSUPPORTED',
      `an iPhone in the cloud has no way to press ${[...modifiers, key].join('+')}`,
      'tap the button the app draws for it',
    );
  return { text: modifiers.length > 0 ? text.toUpperCase() : text };
}
