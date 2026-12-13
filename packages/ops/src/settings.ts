import {
  CERTIFICATE,
  heldElsewhere,
  ON_BATTERY,
  type Owner,
  reportProgress,
  SETTINGS,
  type DeviceSettings,
  type SettingName,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';
import type { Answers } from './answers.js';
import { certificateOp } from './certificate.js';
import { conditions, keep } from './conditions-kept.js';
import type { ServerContext } from './context.js';
import { getting, pastLock } from './past-lock.js';
import { conditionApp, preset } from './presets.js';
import { restoreAll } from './restore-all.js';
import { SettingOut } from './schemas.js';
import { passcodeOp } from './passcode.js';
import { routeNow, stopRoute } from './route.js';
import { isOneShot, oneShot, ONE_SHOT } from './setting-events.js';
import type { Session } from './session.js';
import { definePart, DESTRUCTIVE, reply, ToolError } from './tool.js';

export { conditions } from './conditions-kept.js';

/** A switch reads as it is set, on or off: iOS says light and dark, Android yes and no. */
const SWITCH_WORDS: Partial<Record<string, string>> = {
  dark: 'on',
  yes: 'on',
  light: 'off',
  no: 'off',
};
export const wordOf = (name: string, value: string) =>
  name === 'dark_mode' ? (SWITCH_WORDS[value] ?? value) : value;

/** What a device reads of a condition, as an answer says it: what refuses it says why, as a refusal. */
export const readCondition = async (s: Session, name: SettingName, app?: string) =>
  wordOf(name, await getting(s, name, app));

/** Whose entries a restore takes, by their owner. */
export type Whose = (owner: Owner | undefined) => boolean;

/**
 * Writes a condition's old value down, once: `first` when this call did, and what it reads now. One held for another app
 * is refused, as its own could not be put back.
 */
async function writeDown(s: Session, settings: DeviceSettings, name: SettingName, app?: string) {
  const serial = s.device.serial;
  const held = conditions.read(serial)?.[name];
  if (held && (held.app ?? '') !== (app ?? ''))
    throw new ToolError(
      `${name} is held for ${held.app || 'the whole device'} until it is put back`,
      'INVALID_ARGUMENT',
      'set_device restore first',
    );
  if (held) return { first: false, now: await getting(s, name, app) };
  await settings.willChange?.(name);
  const was = await getting(s, name, app);
  let first = false;
  // another process may have written it down during the read
  await keep(s, (now = {}) => {
    if (now[name]) return now;
    first = true;
    // `app ""` kept as given: an iPhone's whole locale is its own, apart from no app at all
    return { ...now, [name]: { was, ...(app !== undefined && { app }), owner: s.owner } };
  });
  return { first, now: was };
}

const forget = (s: Session, name: string) =>
  keep(s, (now = {}) => {
    const { [name]: _, ...rest } = now;
    return Object.keys(rest).length > 0 ? rest : undefined;
  });

/** Said once, as the screen reader comes on, beside what the device says a touch now means: a flow's taps would too. */
const READER_ON = 'run_flow refuses a flow that does not set voiceover itself';

/** When a change goes back: a command line's stays for the next command, as each command is a process. */
export const whenBack = (s: Session) =>
  s.owner
    ? 'put back when this session ends, or by restore; it cannot be kept past the session'
    : 'it stays until restore';

/** What a device reads of a condition, as `set` takes it: what follows "(now" is its state of the moment (a battery's level). */
export const asSet = (value: string) => value.replace(/ \(now [^)]*\)$/, '');
const same = (a: string, b: string | undefined) => b !== undefined && asSet(a) === asSet(b);

/**
 * A speed the whole device cannot make that its driver says an app's own throttle does: the tool that sets that, named,
 * as a driver names none.
 */
const appThrottle = (name: string, value: string, e: unknown) =>
  name === 'network' &&
  e instanceof DeviceError &&
  e.code === 'UNSUPPORTED' &&
  e.hint?.startsWith("an app's own throttle")
    ? Object.assign(
        new DeviceError(e.code, e.message, `capture_network throttle ${value.trim()}: ${e.hint}`, {
          cause: e,
        }),
        { sent: e.sent, unsent: e.unsent },
      )
    : e;

/**
 * Sets a condition, the old value written down first so a crash cannot lose it, and reads it back: `moved` only when it
 * reads otherwise than before, and one that did not move is not left written down. `also`: what the answer should add.
 */
export async function setCondition(s: Session, name: SettingName, value: string, app?: string) {
  // iOS turns Larger Accessibility Sizes on with an accessibility size and leaves it on after: written down first
  if (name === 'text_size' && value.startsWith('accessibility-'))
    await setCondition(s, 'larger_sizes', 'on').catch((e: unknown) => {
      if (!(e instanceof DeviceError && e.code === 'UNSUPPORTED')) throw e;
    });
  const settings = s.device.settings;
  return s.conditions.run(async () => {
    // the charger's record before the state's own, so that it goes back after it, and once for all that share it; a
    // device without the state says so first, in its own words
    // turning one off needs no battery
    const onBattery = ON_BATTERY.includes(name) && !/^(off|default)\b/.test(value);
    if (onBattery) await settings.get(name, app);
    const plug = onBattery ? await writeDown(s, settings, 'battery') : undefined;
    // the charger back where this call took it off and the state is as it was, so that nothing is left to go back
    const replug = async () => {
      if (!plug?.first) return;
      await settings.set('battery', plug.now);
      if (await readsAsItWas(s, 'battery')) await forget(s, 'battery');
    };
    const { first, now: before } = await writeDown(s, settings, name, app);
    // a language added brings its keyboard, which its removal leaves: those the device has are written down with it
    const typed =
      name === 'locale' && !app
        ? await writeDown(s, settings, 'keyboards').catch(async (e: unknown) => {
            if (e instanceof DeviceError && e.code === 'UNSUPPORTED') return undefined;
            if (first) await forget(s, name);
            throw e;
          })
        : undefined;
    let said: string | undefined;
    try {
      // told once, here, and never by a put back, which leaves the charger to its own record
      if (onBattery) await settings.set('battery', 'unplugged');
      said = await pastLock(s, () => settings.set(name, value, app));
    } catch (e) {
      // what went out stays written down until the device reads as it was: a refusal may come after the change
      if (first && (await readsAsItWas(s, name, app))) {
        await forget(s, name);
        await replug();
        if (typed?.first && (await readsAsItWas(s, 'keyboards'))) await forget(s, 'keyboards');
      }
      throw e;
    }
    // a device's command may take what it cannot do and exit 0, saying "Invalid argument" and changing nothing
    const now = await getting(s, name, app);
    const moved = !same(now, before);
    if (first && !moved) await forget(s, name);
    if (typed?.first && !moved) await forget(s, 'keyboards');
    if (!moved) await replug();
    // what it reads now, which a later session finds it still reads unless another hand changed it since
    else
      await keep(s, (all) => {
        const held = all?.[name];
        return held ? { ...all, [name]: { ...held, set: now } } : all;
      });
    // what did not move is not written down, so nothing goes back
    const also = [said, ...(moved ? [whenBack(s)] : [])].filter(Boolean).join('; ');
    return { also, moved, now };
  });
}

/** Whether the device reads `value` for `name`: `unread` where it cannot be read. */
const readsAs = (s: Session, name: SettingName, value?: string, app?: string, unread = false) =>
  getting(s, name, app).then(
    (now) => same(now, value),
    () => unread,
  );

/** Whether the device reads what was written down for `name`; not when it cannot be read. */
const readsAsItWas = (s: Session, name: SettingName, app?: string) =>
  readsAs(s, name, conditions.read(s.device.serial)?.[name]?.was, app);

/** `during` changes a condition for its time and puts it back itself: only a process dying meanwhile leaves it. */
export async function holdingCondition<T>(s: Session, name: SettingName, during: () => Promise<T>) {
  const settings = s.device.settings;
  const { first } = await s.conditions.run(() => writeDown(s, settings, name));
  try {
    return await during();
  } finally {
    if (first) await forget(s, name);
  }
}

/**
 * `turn` turns the screen, which sets the rotation lock: what it found is written down first and put back as any
 * condition, at restore and the session's end. A device that has none to read (iOS) turns all the same.
 */
export async function turning(s: Session, turn: (kept: boolean) => Promise<void>) {
  await s.conditions.run(async () => {
    const held = await writeDown(s, s.device.settings, 'orientation').catch((e: unknown) => {
      if (e instanceof DeviceError && e.code === 'UNSUPPORTED') return undefined;
      throw e;
    });
    try {
      await turn(held !== undefined);
    } catch (e) {
      if (held?.first && (await readsAsItWas(s, 'orientation'))) await forget(s, 'orientation');
      throw e;
    }
  });
}

/** The sessions whose typing went with the keyboard's corrections off, or on a device that has none to set. */
const typesAsIs = new WeakSet<Session>();

/**
 * A simulator's keyboard rewrites text after it is typed, once its field loses the focus: its corrections go off before a
 * session first types, written down first and put back as any condition. What the answer says, the first time; a device
 * with none to set (an iPhone, Android) is left as it is.
 */
export async function typingAsIs(s: Session) {
  if (typesAsIs.has(s)) return undefined;
  const said = await s.conditions.run(async () => {
    const held = await writeDown(s, s.device.settings, 'autocorrect').catch((e: unknown) => {
      if (e instanceof DeviceError && e.code === 'UNSUPPORTED') return undefined;
      throw e;
    });
    if (!held || held.now === 'off') {
      if (held?.first) await forget(s, 'autocorrect');
      return undefined;
    }
    try {
      await s.device.settings.set('autocorrect', 'off');
    } catch (e) {
      if (held.first && (await readsAsItWas(s, 'autocorrect'))) await forget(s, 'autocorrect');
      throw e;
    }
    return `the keyboard's autocorrection and smart punctuation are off: ${whenBack(s)}`;
  });
  // what failed is tried again at the next typing
  typesAsIs.add(s);
  return said;
}

/** A fixed location is written down as a condition, so that it ends as one does: it has nothing to read, and was the real one. */
const LOCATION = 'location';
const REAL_PLACE = 'the real one';

/** A place as an answer says it. */
export const placeOf = (lat: number, lon: number) => `${lat.toFixed(6)}, ${lon.toFixed(6)}`;

/** A place fixed, as `here` says it: a route's first point, or the place itself. Any route that plays stops first. */
export function fixLocation(s: Session, lat: number, lon: number, here = placeOf(lat, lon)) {
  return s.conditions.run(async () => {
    stopRoute(s);
    await keep(s, (now = {}) =>
      now[LOCATION] ? now : { ...now, [LOCATION]: { was: REAL_PLACE, owner: s.owner } },
    );
    await s.device.setLocation(lat, lon);
    await keep(s, (now = {}) => {
      const held = now[LOCATION];
      return held ? { ...now, [LOCATION]: { ...held, now: here } } : now;
    });
  });
}

/** A read of the location: the place this tool fixed, as a device does not tell its location back, or that it fixed none. */
export function locationNow(s: Session) {
  const held = conditions.read(s.device.serial)?.[LOCATION];
  if (!held)
    return 'location: the real one: none is fixed here, and a device does not tell where it is';
  const route = routeNow(s);
  return `location: ${held.now ?? 'fixed, at a place not kept'}${route ? `, ${route}` : ''}; none puts back the real one`;
}

export function endLocation(s: Session) {
  return s.conditions.run(async () => {
    stopRoute(s);
    await s.device.clearLocation();
    await forget(s, LOCATION);
  });
}

/** What is written down beside the conditions a device reads: a fixed location, and the CA this tool put on it. */
type Kept = SettingName | typeof LOCATION | typeof CERTIFICATE;

/** Puts `was` back and reads it: what the device reads where that is not `was`, which then stays written down. */
async function putBack(
  s: Session,
  name: Kept,
  c: { was: string; app?: string | undefined; now?: string | undefined },
) {
  if (name === LOCATION) {
    stopRoute(s);
    await s.device.clearLocation();
    await forget(s, name);
    return undefined;
  }
  if (name === CERTIFICATE) {
    // by its SHA-256 alone: the file it came from may be gone, as a capture's CA is once it stops
    const sha256 = c.now?.split(' ')[0] ?? '';
    const certs = s.device.settings.certificates;
    if (certs && sha256) {
      await certs.remove(sha256);
      if (await certs.trusts(sha256)) return `trusted (SHA-256 ${sha256})`;
    }
    await forget(s, name);
    return undefined;
  }
  await pastLock(s, () => s.device.settings.set(name, c.was, c.app));
  const now = await getting(s, name, c.app);
  if (!same(now, c.was)) return now;
  await forget(s, name);
  return undefined;
}

/** Puts back one condition, if this tool changed it and no other live process did. */
export async function restoreCondition(s: Session, name: Exclude<Kept, typeof LOCATION>) {
  await s.conditions.run(async () => {
    const c = conditions.read(s.device.serial)?.[name];
    if (!c || heldElsewhere(c.owner)) return;
    await putBack(s, name, c);
  });
}

/**
 * Puts back the entries `whose` takes; the names it could not, with why, stay written down. `gone`: their process has
 * gone, and one that no longer reads what it was set to was changed since by another hand, whose value it keeps.
 */
export function restoreConditions(s: Session, whose: Whose, gone = false) {
  return s.conditions.run(async () => {
    const restored: string[] = [];
    const failed: string[] = [];
    const left: string[] = [];
    /** What each condition put back reads now, as its read-back found it. */
    const now: Record<string, string> = {};
    const changes = Object.entries(conditions.read(s.device.serial) ?? {}).reverse();
    // the newest first: two names can hold one thing (Android's animations and reduce_motion), and the older holds the
    // user's value. The keyboards last, as a language put back may bring its keyboard again
    const keyboardsLast = ([name]: [string, unknown]) => Number(name === 'keyboards');
    const ordered = changes.sort((a, b) => keyboardsLast(a) - keyboardsLast(b));
    for (const [at, [name, c]] of ordered.entries()) {
      if (!whose(c.owner)) {
        left.push(`${name} (pid ${String(c.owner?.pid)})`);
        continue;
      }
      if (
        gone &&
        c.set !== undefined &&
        !(await readsAs(s, name as SettingName, c.set, c.app, true))
      ) {
        await forget(s, name);
        continue;
      }
      // each a set and a read back, a second or two on a loaded Mac: a window says which it is on
      reportProgress(
        `putting back ${name}, ${String(at + 1)} of ${String(ordered.length)}`,
        at / ordered.length,
      );
      try {
        const reads = await putBack(s, name as Kept, c);
        // one that read empty, as a locale no app had set, is named alone
        if (reads === undefined) restored.push(c.was ? `${name}: ${wordOf(name, c.was)}` : name);
        else failed.push(`${name} (was ${c.was}): it reads ${reads}`);
        if (name !== LOCATION) now[name] = wordOf(name, reads ?? c.was);
      } catch (e) {
        // and what it reads now, where it still reads
        const reads =
          name === LOCATION || name === CERTIFICATE
            ? undefined
            : await getting(s, name as SettingName, c.app).catch(() => undefined);
        failed.push(
          `${name} (was ${c.was}): ${(e as Error).message}${reads === undefined ? '' : `; it reads ${reads}`}`,
        );
      }
    }
    return { restored, failed, left, reads: now };
  });
}

export function settingOps(ctx: ServerContext, { clean }: Answers) {
  const policy = ctx.policy;
  return [
    definePart({
      name: 'device_setting',
      input: z
        .object({
          name: z.enum([...SETTINGS, CERTIFICATE, 'restore', 'preset', 'passcode', ...ONE_SHOT]),
          value: z
            .string()
            .max(500)
            .describe(
              'Switch: on, off; status_bar: on (9:41), HH:MM, off; liquid_glass: 0-1; color_filter: grayscale, protanopia, deuteranopia, tritanopia, none; text_size: Android 1.3, iOS extra-large; locale: tr-TR (app "": the whole device; an iPhone restarts); network: slow, full; thermal: serious; proxy: host:port, none; certificate: a CA file, appdyno, none; battery: 0-100, unplugged, emulator also plugged, full, overheat, absent; sensor: light 250 (emulator); fold: closed, half, open; display: tablet; auto_lock (iPhone): never, 30s, 5m; preset: dark_mode=on locale=tr-TR or a saved name, title saves. One-shot: biometric (match, nomatch, enroll), call (number, accept number, end number), sms (value; title: number), keychain (reset), memory_warning (Android: trim level), shake, unlock. passcode: the device\'s own, saved and never read back; "" forgets it.',
            )
            .optional(),
          title: z.string().max(200).optional(),
          app: z.string().max(200).optional(),
        })
        .strict(),
      output: SettingOut,
      annotations: DESTRUCTIVE,
      run: async ({ name, value, title, app }) => {
        const s = await ctx.session();
        if (name === 'restore') return restoreAll(s);
        if (name === CERTIFICATE) return certificateOp(policy, s, value);
        if (name === 'passcode') return passcodeOp(policy, s.device, value);
        if (isOneShot(name))
          return oneShot(name, {
            policy,
            s,
            value,
            title,
            app,
            setUp: policy.allowHome
              ? async (n, v) => {
                  await setCondition(s, n, v);
                }
              : undefined,
          });
        if (name === 'preset') return preset(policy, s, value, title);
        const pkg = await conditionApp(policy, s, name, value, app);
        if (value === undefined) {
          const now = await readCondition(s, name, pkg);
          // an app's locale none holds it in reads as nothing
          const choices = await s.device.settings.choices?.(name);
          const t = `${name}: ${now || 'none set'}${choices ? `; of ${choices.join(', ')}` : ''}`;
          return reply(clean(t), { done: clean(t), value: now });
        }
        const { also, moved, now } = await setCondition(s, name, value, pkg).catch((e: unknown) => {
          throw appThrottle(name, value, e);
        });
        s.acted();
        // the read-back that tells whether it took, so that no one need read it again
        const reads = wordOf(name, now);
        if (!moved) {
          const t = clean(`${name} reads ${reads}, as before: nothing changed`);
          return reply(t, { done: t, value: reads, reads: { [name]: reads } });
        }
        const t = [`${name}: ${value}`, also, name === 'voiceover' && reads === 'on' && READER_ON]
          .filter(Boolean)
          .join('; ');
        return reply(t, { done: t, value, changed: { [name]: value }, reads: { [name]: reads } });
      },
    }),
  ];
}
