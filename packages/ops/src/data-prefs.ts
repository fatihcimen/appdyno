import {
  deviceState,
  onLine,
  Owner,
  PREF_TYPES,
  type AppData,
  type Pref,
  type PrefsFile,
  type PrefType,
} from '@appdyno/core';
import { z } from 'zod';
import { keyed } from './network-has.js';
import { redactLog, type Policy } from './policy.js';
import type { Session } from './session.js';
import type { Whose } from './conditions-change.js';
import { ToolError } from './tool.js';

/** A value as a caller gives it, in JSON's own kinds. */
export type Given = string | number | boolean;

/** A value as a read gives it: past this it is cut. */
const VALUE_CHARS = 200;
const WHOLE = /^-?\d+$/;
const NUMBER = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
/** Android's `int` is 32 bits; iOS's integer is 64, as Android's `long` is. */
const INT_MOST = 2 ** 31 - 1;

/** What each type takes, as text. */
const FITS: Partial<Record<PrefType, (text: string, longs: boolean) => boolean>> = {
  string: () => true,
  int: (t, longs) => WHOLE.test(t) && (!longs || Math.abs(Number(t)) <= INT_MOST),
  long: (t) => WHOLE.test(t),
  float: (t) => NUMBER.test(t),
  bool: (t) => t === 'true' || t === 'false',
};

/** The type JSON's kind of a value gives a key that has none yet. */
function kindOf(given: Given, longs: boolean): PrefType {
  if (typeof given === 'boolean') return 'bool';
  if (typeof given === 'string') return 'string';
  if (!Number.isInteger(given)) return 'float';
  return longs && Math.abs(given) > INT_MOST ? 'long' : 'int';
}

/**
 * A value as it is written: in the key's own type where it has one, as the app reads it by that type and another
 * would fail its read, else by JSON's kind of it. One that does not fit that type is refused, as is a type set by the
 * app alone.
 */
export function typedValue(key: string, given: Given, was: PrefType | undefined, longs: boolean) {
  const type = was ?? kindOf(given, longs);
  const value = String(given);
  const fits = FITS[type];
  if (!fits)
    throw new ToolError(
      `${key} is a ${type}, which the app sets itself: value null removes it`,
      'INVALID_ARGUMENT',
    );
  if (!fits(value, longs))
    throw new ToolError(`${key} is a ${type}, and ${value} is none`, 'INVALID_ARGUMENT');
  return { type, value };
}

/** Whether a write can set a value of this type, and so put one back. */
export const settable = (type: PrefType) => FITS[type] !== undefined;

/**
 * What a write of one key would be, an agent's or a person's: the file it goes to, the key as that file has it, and the
 * value typed for it, none for a removal.
 */
export async function prefWrite(
  data: AppData,
  a: { app: string; path: string; key: string; value: Given | null },
) {
  const { files } = await data.prefs(a.app);
  const name = prefsFileFor(files, a.key, a.path, data.ownPrefs?.(a.app));
  const had = files.find((f) => f.name === name)?.prefs.find((p) => p.key === a.key);
  const typed =
    a.value === null ? undefined : typedValue(a.key, a.value, had?.type, data.longs === true);
  return { name, had, typed };
}

/** What a write did, as the key reads back after it, hidden as a read hides it. */
export async function prefWritten(
  policy: Policy,
  data: AppData,
  app: string,
  name: string,
  key: string,
  typed: Omit<Pref, 'key'> | undefined,
) {
  const back = (await data.prefs(app, name)).files[0]?.prefs.find((p) => p.key === key);
  const reads = back
    ? `reads ${hiddenPref(policy, key, back.value) ? '•••' : onLine(back.value)}`
    : 'is gone';
  const done = typed
    ? `set ${onLine(key)} (${typed.type}) in ${onLine(name)}`
    : `removed ${onLine(key)} from ${onLine(name)}`;
  return `${done}: ${reads}, with ${app} stopped`;
}

/** Whether a value is a secret by its key or its shape, as a log's line is read: an agent sees `•••` for it. */
export const hiddenPref = (policy: Policy, key: string, value: string) => {
  const whole = keyed(key, value);
  return redactLog(policy, whole) !== whole;
};

/** A plist's key and the value after it, and an XML element's name and its value, as preferences files keep them. */
const KEYED_MARKUP: RegExp[] = [
  /(<key>([^<]*)<\/key>\s*<(\w+)>)([^<]*)(<\/\3>)/g,
  /(name="([^"]*)" value=")()([^"]*)(")/g,
  /(name="([^"]*)">)()([^<]*)(<)/g,
];

/**
 * A file's text as an agent may read it: a value its key names as a secret hidden, where the key stands apart from
 * it in a plist or an XML file, then what a log's line would hide.
 */
export function redactData(policy: Policy, text: string) {
  const keyed = KEYED_MARKUP.reduce(
    (t, re) =>
      t.replace(
        re,
        (whole, head: string, key: string, _tag: string, value: string, tail: string) =>
          value && hiddenPref(policy, key, value) ? `${head}•••${tail}` : whole,
      ),
    text,
  );
  return redactLog(policy, keyed);
}

/** A data value's bytes as text, where they are UTF-8 with no control character: none where they are not. */
function dataText(base64: string) {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(base64, 'base64'));
    // oxlint-disable-next-line no-control-regex -- what a person cannot read is no text
    return text && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text) ? text : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The preferences as an agent reads them: a file's name, then each key, a data value that is text as that text; and
 * how many were hidden, judged by what is shown as well as by what is kept.
 */
export function prefsText(policy: Policy, files: PrefsFile[], unread: string[]) {
  let hidden = 0;
  const lines = files.flatMap((f) => [
    `${onLine(f.name)}:${f.prefs.length === 0 ? ' empty' : ''}`,
    ...f.prefs.map((p: Pref) => {
      const text = p.type === 'data' ? dataText(p.value) : undefined;
      const shown = text ?? p.value;
      const secret = hiddenPref(policy, p.key, p.value) || hiddenPref(policy, p.key, shown);
      if (secret) hidden++;
      const value = shown.length > VALUE_CHARS ? `${shown.slice(0, VALUE_CHARS)}…` : shown;
      return `  ${onLine(p.key)} (${p.type}${text === undefined ? '' : ', as text'}): ${secret ? '•••' : onLine(value)}`;
    }),
  ]);
  if (hidden > 0)
    lines.push(
      `${String(hidden)} hidden as secrets (•••): a person sees them in the Mac app's Data pane`,
    );
  return [...lines, ...unread.map((u) => `not read: ${onLine(u)}`)];
}

/**
 * The file a write goes to: the one named; else the one that holds the key; else, for a new key, the app's own domain
 * on iOS, or the only file. A key in more than one, or a new one among several files, is refused with their names.
 */
export function prefsFileFor(files: PrefsFile[], key: string, named: string, own?: string) {
  if (named) return named;
  const holding = files.filter((f) => f.prefs.some((p) => p.key === key));
  const only = files.length === 1 ? files[0]?.name : undefined;
  const name =
    holding.length === 0 ? (own ?? only) : holding.length === 1 ? holding[0]?.name : undefined;
  if (name !== undefined) return name;
  throw new ToolError(
    `${key} is in ${holding.length > 1 ? 'more than one file' : 'no file'}: path names one of ${files.map((f) => onLine(f.name)).join(', ') || 'none'}`,
    'INVALID_ARGUMENT',
  );
}

/** What an agent's write found, so that the session's end or `restore` puts it back. Survives its process. */
const Kept = z.object({
  writes: z.array(
    z.object({
      app: z.string(),
      name: z.string(),
      key: z.string(),
      was: z.object({ type: z.enum(PREF_TYPES), value: z.string() }).optional(),
      owner: Owner.optional(),
    }),
  ),
});
export const keptPrefs = deviceState('prefs', Kept);
type Write = z.infer<typeof Kept>['writes'][number];

const same = (a: Write, b: Omit<Write, 'was' | 'owner'>) =>
  a.app === b.app && a.name === b.name && a.key === b.key;

/**
 * A key's value before an agent's first write of it, written down before that write; and what forgets it again, where
 * this call wrote it, for a write the device then refused.
 */
export function writeDownPref(s: Session, at: Omit<Write, 'owner'>) {
  let first = false;
  keptPrefs.update(s.device.serial, (now) => {
    const writes = now?.writes ?? [];
    if (writes.some((w) => same(w, at))) return { writes };
    first = true;
    return { writes: [...writes, { ...at, ...(s.owner && { owner: s.owner }) }] };
  });
  return () => {
    if (!first) return;
    keptPrefs.update(s.device.serial, (now) => {
      const left = (now?.writes ?? []).filter((w) => !same(w, at));
      return left.length > 0 ? { writes: left } : undefined;
    });
  };
}

/** Whether anything `whose` takes is written down. */
export const prefsHeld = (serial: string, whose: Whose) =>
  (keptPrefs.read(serial)?.writes ?? []).some((w) => whose(w.owner));

/** Forgets what `whose` takes, put back or not. */
export function forgetPrefs(serial: string, whose: Whose) {
  keptPrefs.update(serial, (now) => {
    const left = (now?.writes ?? []).filter((w) => !whose(w.owner));
    return left.length > 0 ? { writes: left } : undefined;
  });
}

/**
 * The keys an agent wrote that `whose` takes, each put back as it was, the newest first: what could not be, as an app
 * removed since, is said and forgotten, as nothing is left to put it into.
 */
export async function prefsBack(s: Session, whose: Whose) {
  const serial = s.device.serial;
  const mine = (keptPrefs.read(serial)?.writes ?? []).filter((w) => whose(w.owner));
  const restored: string[] = [];
  const failed: string[] = [];
  // a session that wrote none asks nothing of its device
  if (mine.length === 0) return { restored, failed };
  const data: AppData | undefined = s.device.apps.data;
  for (const w of mine.reverse()) {
    try {
      if (!data) throw new Error("this device no longer opens the app's data");
      await data.setPref(w.app, w.name, w.key, w.was);
      restored.push(`${w.key} of ${w.app}${w.was ? '' : ' removed'}`);
    } catch (e) {
      failed.push(`preference ${w.key} of ${w.app}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  forgetPrefs(serial, whose);
  return { restored: restored.length > 0 ? [`put back ${restored.join(', ')}`] : [], failed };
}
