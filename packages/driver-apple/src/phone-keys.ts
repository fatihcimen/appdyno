import { DeviceError } from '@appdyno/protocol';
import { usageOf } from './simtouch.js';

/**
 * What a key sends to a phone is its place on a US keyboard, and the phone reads that place by its own layout: on a
 * Turkish Q phone the `i` key types `ı`. Typing with nothing installed goes by a table measured on a phone for each
 * layout it knows, and refuses any other by name.
 */

export type Stroke = { usage: number; shift?: true; option?: true };

/** The keys a phone was measured on, in the order of the rows below. */
const KEYS = [
  ...Array.from({ length: 36 }, (_, i) => 0x04 + i),
  0x2d,
  0x2e,
  0x2f,
  0x30,
  0x31,
  0x33,
  0x34,
  0x35,
  0x36,
  0x37,
  0x38,
  0x64,
];

/** A dead key: it waits for the next and types nothing of its own. */
const DEAD = '·';

/**
 * Turkish Q as an iPhone 13 Pro Max on iOS 27.2 typed each key into a field, read back from it. Straight quotes stand
 * where the field's smart punctuation showed curly ones.
 */
const TURKISH_Q = {
  plain:
    'a b c d e f g h ı j k l m n o p q r s t u v w x y z 1 2 3 4 5 6 7 8 9 0 * - ğ ü , ş i < ö ç . "',
  shift:
    "A B C D E F G H I J K L M N O P Q R S T U V W X Y Z ! ' · + % & / ( ) = ? _ Ğ Ü ; Ş İ > Ö Ç : é",
  option:
    'æ ∫ ç ∂ € ƒ ğ ^ i ∆ ¨ ¬ µ ~ ö π @ ® ß ₺ ü √ ∑ ≈ ¥ Ω > £ # $ ½ § { [ ] } \\ | · · · · æ | ≤ ≥ ÷ <',
};

/** Space, Return and Tab are where every layout has them. */
const SAME_EVERYWHERE: [string, Stroke][] = [
  [' ', { usage: 0x2c }],
  ['\n', { usage: 0x28 }],
  ['\t', { usage: 0x2b }],
];

/** Each character a table types, by the first way in it: plain, then shifted, then with option. */
function measured(rows: typeof TURKISH_Q): Map<string, Stroke> {
  const out = new Map(SAME_EVERYWHERE);
  for (const [row, mod] of [
    [rows.plain, {}],
    [rows.shift, { shift: true }],
    [rows.option, { option: true }],
  ] as const) {
    row.split(' ').forEach((c, i) => {
      const usage = KEYS[i];
      if (c !== DEAD && usage !== undefined && !out.has(c)) out.set(c, { usage, ...mod });
    });
  }
  return out;
}

const turkishQ = measured(TURKISH_Q);

/**
 * By the keyboard lockdown names, whose layout the phone may not type by: an iPhone 13 Pro Max named US QWERTY and typed
 * by Turkish Q, so what a field holds after is read back.
 */
const TABLES: Partial<
  Record<string, { name: string; strokeOf: (c: string) => Stroke | undefined }>
> = {
  'tr_TR@sw=Turkish-Q;hw=Automatic': { name: 'Turkish Q', strokeOf: (c) => turkishQ.get(c) },
  // shortcut: the US table is a simulator's, not measured on a phone; measure it on one with a US keyboard
  'en_US@sw=QWERTY;hw=Automatic': {
    name: 'US QWERTY',
    strokeOf: (c) => {
      const u = usageOf(c);
      return u && { usage: u.usage, ...(u.shift && { shift: true as const }) };
    },
  },
};

/**
 * The table for a keyboard as lockdown names it, by its two layouts, on screen and of its keys: an iPhone Duo on iOS
 * 27.3 says more after them (`tr_TR@sw=Turkish-Q;hw=Automatic;ml=2`), which moves no letter.
 */
function tableOf(keyboard: string) {
  const [language = '', said = ''] = keyboard.split('@');
  const layouts = said.split(';').filter((part) => /^[sh]w=/.test(part));
  return TABLES[`${language}@${layouts.join(';')}`];
}

export const RUNNER_HINT = 'the signed runner does it: build it with `appdyno ios build`';

/** The layout keys go by for a phone whose lockdown names `keyboard`, where a table here has it. */
export const layoutOf = (keyboard: string | undefined) =>
  keyboard === undefined ? undefined : tableOf(keyboard)?.name;

/**
 * The strokes that type `text` on a phone whose keyboard lockdown names `keyboard`. Refused, with nothing sent, for a
 * layout no table here was measured on, or for the letters of `text` no key of its layout types.
 */
export function strokesFor(text: string, keyboard: string | undefined): Stroke[] {
  if (keyboard === undefined)
    throw new DeviceError(
      'UNSUPPORTED',
      "this phone's lockdown values name no keyboard, and with nothing installed nothing else tells its layout: no key is pressed, as the letters could come out of the wrong keys",
      RUNNER_HINT,
    );
  const table = tableOf(keyboard);
  if (!table)
    throw new DeviceError(
      'UNSUPPORTED',
      `this phone's keyboard (${keyboard}) is a layout typing with nothing installed has not been measured on`,
      RUNNER_HINT,
    );
  const strokes: Stroke[] = [];
  const missing = new Set<string>();
  for (const c of text) {
    const stroke = table.strokeOf(c);
    if (stroke) strokes.push(stroke);
    else missing.add(c);
  }
  if (missing.size)
    throw new DeviceError(
      'UNSUPPORTED',
      `no key of ${table.name}, the keyboard this phone's lockdown names, types ${[...missing].map((c) => JSON.stringify(c)).join(' ')}`,
      RUNNER_HINT,
    );
  return strokes;
}
