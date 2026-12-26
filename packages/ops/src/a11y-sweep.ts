import {
  anchorsOf,
  beyondCancel,
  callSignal,
  decodePng,
  diffImages,
  pause,
  reportProgress,
  rotationOf,
  sameScreen,
  sizeUnitOf,
  sweepScan,
  type Image,
  type PixelRect,
  type Screen,
  type SettingName,
  type VariantSwept,
} from '@appdyno/core';
import type { A11yScan, AuditResult, SweepSetting } from '@appdyno/protocol';
import { auditOfScreen } from './audit-screens.js';
import { evaluatedOf, keepScan, lastScanOf, type ScanOptions } from './audit-scan.js';
import {
  alike,
  asSet,
  holdingCondition,
  restoreCondition,
  setCondition,
  turning,
  wordOf,
} from './conditions-change.js';
import { conditions } from './conditions-kept.js';
import type { Session } from './session.js';

/** How long a screen is let settle after a setting: an Android activity may be made again, and a turn takes its time. */
const SETTLE = { quietMs: 500, maxMs: 6_000 };
/**
 * How long a setting is given to go back and settle, past a stop: a turn back with its lock, or a text size an Android
 * activity is made again for. One that takes longer is said not put back, and the check answers.
 */
const BACK_MS = 30_000;
/** Two pictures under a setting this far apart, the lower change taken: a caret's blink or a clock is in one at most. */
const SECOND_PICTURE_MS = 300;
/** The settings whose effect is judged by the pixels it changed. */
const BY_PIXELS: readonly SweepSetting[] = ['contrast', 'bold', 'dark'];

type Ran = NonNullable<A11yScan['sweep']>['ran'][number];
type Back = { restored: string[]; notRestored: string[] };
/** What a variant sets: a condition, a turn of the screen, or why it is not set on this device. */
type Plan =
  | { value: string; name: SettingName }
  | { value: string; turn: true }
  | { value: string; skip: string };

/** A switch's reading that is on: iOS's dark, Android's yes, a device default that is now on. */
const isOn = (v: string) => /^(on|yes|dark)\b|\(now (on|yes|dark)\)/.test(v);

/** The text size a check sets: the step nearest 200 %, iOS's AX3, Android's largest in Settings, 2.0 from Android 14 and 1.3 before. */
const largest = (s: Session) =>
  s.device.platform === 'ios'
    ? 'accessibility-extra-large'
    : (s.device.hello?.sdk ?? 0) >= 34
      ? '2.0'
      : '1.3';

/** What a setting is set to, as the answer names it before the device is read. */
const valueOf = (s: Session, setting: SweepSetting) =>
  setting === 'text' ? largest(s) : setting === 'landscape' ? 'landscape_left' : 'on';

/** What a setting is set to for its check, from what the device reads now: never past what a person can choose. */
async function planOf(s: Session, setting: SweepSetting): Promise<Plan> {
  const get = (name: SettingName) => s.device.settings.get(name);
  const on = async (name: SettingName): Promise<Plan> =>
    isOn(await get(name)) ? { value: 'on', skip: `${name} is on already` } : { value: 'on', name };
  switch (setting) {
    case 'text': {
      const ios = s.device.platform === 'ios';
      const value = largest(s);
      const now = asSet(await get('text_size'));
      const over = ios
        ? now.startsWith('accessibility-extra-')
        : Number(now === 'default' ? 1 : now) >= Number(value);
      return over ? { value, skip: `text is at ${now} already` } : { value, name: 'text_size' };
    }
    case 'dark':
      return { value: isOn(await get('dark_mode')) ? 'off' : 'on', name: 'dark_mode' };
    case 'contrast':
      return on('increase_contrast');
    case 'bold':
      return on('bold_text');
    case 'landscape': {
      const now = await s.standing();
      return now.w > now.h
        ? { value: 'landscape_left', skip: 'the screen is landscape already' }
        : { value: 'landscape_left', turn: true };
    }
  }
}

/**
 * Puts back what one variant changed and reads it: each name the device read before the variant, newest first. One the
 * variant wrote down first goes back by its record; one an earlier set_device holds goes back to what the sweep found,
 * that call's record kept. What reads as before and was never written down is left alone.
 */
async function putBack(
  s: Session,
  names: readonly SettingName[],
  before: ReadonlyMap<SettingName, string>,
  heldBefore: ReadonlySet<string>,
  app?: string,
): Promise<Back> {
  const back: Back = { restored: [], notRestored: [] };
  for (const name of names) {
    const was = before.get(name);
    if (was === undefined) continue;
    try {
      const wrote = !heldBefore.has(name) && !!conditions.read(s.device.serial)?.[name];
      if (!wrote && alike(await s.device.settings.get(name, app), was)) continue;
      if (wrote) await restoreCondition(s, name);
      else await s.conditions.run(() => s.device.settings.set(name, was, app));
      const reads = await s.device.settings.get(name, app);
      if (alike(reads, was)) back.restored.push(`${name}: ${wordOf(name, was)}`);
      else back.notRestored.push(`${name} (was ${was}): it reads ${reads}`);
    } catch (e) {
      back.notRestored.push(`${name} (was ${was}): ${(e as Error).message}`);
    }
  }
  return back;
}

/**
 * What the device reads of some conditions now, to be put back to after whatever changes them: what `back` returns
 * says what it put back and what it could not. A flow run again in another language puts the app's own back so.
 */
export async function keptAsIs(s: Session, names: readonly SettingName[], app?: string) {
  const heldBefore = new Set(Object.keys(conditions.read(s.device.serial) ?? {}));
  const before = new Map<SettingName, string>();
  for (const n of names) {
    const v = await s.device.settings.get(n, app).catch(() => undefined);
    if (v !== undefined) before.set(n, v);
  }
  return () => putBack(s, names, before, heldBefore, app);
}

/** A condition held for one check: set, and put back whatever happened, by what was read before it was set. */
async function holdCondition(s: Session, name: SettingName, value: string) {
  // iOS turns Larger Accessibility Sizes on with an accessibility size: put back after the size
  const names: SettingName[] =
    name === 'text_size' && value.startsWith('accessibility-') ? [name, 'larger_sizes'] : [name];
  const back = await keptAsIs(s, names);
  return { set: async () => (await setCondition(s, name, value)).moved, back };
}

/** The screen turned for one check, and turned back after it, the rotation lock put back as `turning` wrote it down. */
async function holdTurn(s: Session) {
  const { platform, hello } = s.device;
  const now = await s.standing();
  const rotation = (now.rotation ?? rotationOf('portrait', platform, hello?.screen)) as
    0 | 1 | 2 | 3;
  const heldBefore = new Set(Object.keys(conditions.read(s.device.serial) ?? {}));
  const lock = await s.device.settings.get('orientation').catch(() => undefined);
  const before = new Map<SettingName, string>(lock === undefined ? [] : [['orientation', lock]]);
  return {
    set: async () => {
      const wide = rotationOf('landscape_left', platform, hello?.screen);
      await turning(s, (kept) => s.device.setOrientation(wide, kept));
      return true;
    },
    back: async (): Promise<Back> => {
      try {
        // turned back first: a device that writes nothing down (an iPhone) is put back so alone
        await turning(s, (kept) => s.device.setOrientation(rotation, kept));
      } catch (e) {
        return {
          restored: [],
          notRestored: [`orientation (was portrait): ${(e as Error).message}`],
        };
      }
      const back = await putBack(s, ['orientation'], before, heldBefore);
      const stands = await s.standing();
      const tall =
        stands.rotation === undefined ? stands.w < stands.h : stands.rotation === rotation;
      if (!tall) back.notRestored.push(`orientation (was portrait): the screen is still wide`);
      else if (!back.restored.length && !back.notRestored.length)
        back.restored.push('orientation: portrait');
      return back;
    },
  };
}

/** A picture of the screen to compare, or none where the device gives no PNG: the pixel rules then do not run. */
async function pictureOf(s: Session): Promise<Image | undefined> {
  const shot = await s.device.screenshot({ format: 'png', quality: 100 }).catch(() => undefined);
  return shot?.meta.format === 'png' ? (decodePng(shot.data) ?? undefined) : undefined;
}

/** What is not the app's to draw, in the picture's pixels: the system's bars and windows, a status bar. */
function systemParts(screen: Screen, img: Image, tapWidth: number): PixelRect[] {
  const k = img.width / tapWidth;
  const windows = screen.tree.windows
    .filter((w) => w.type !== 1)
    .map(({ b: [l, t, r, b] }) => ({ l, t, r, b }));
  // shortcut: an iOS status bar is masked where the tree names one; a read without it compares the bar, and its clock
  const bars = screen.elements
    .filter((e) => e.type === 'StatusBar' && e.rect)
    .map((e) => e.rect ?? { x: 0, y: 0, width: 0, height: 0 })
    .map((r) => ({ l: r.x, t: r.y, r: r.x + r.width, b: r.y + r.height }));
  return [...windows, ...bars].map((r) => ({
    x: r.l * k,
    y: r.t * k,
    w: (r.r - r.l) * k,
    h: (r.b - r.t) * k,
  }));
}

/** The share of the app's pixels two pictures do not share, 0 to 1; none where they cannot be compared. */
function changedBetween(a: Image, b: Image, masks: PixelRect[]) {
  if (a.width !== b.width || a.height !== b.height) return undefined;
  return diffImages(a, b, masks).percent / 100;
}

/**
 * One setting put back, and the screen settled after it, past a stop but within its own time: the next setting, and the
 * call after the sweep, start from the screen as it was. One that will not go back in that time is said not put back.
 */
async function backOf(
  s: Session,
  setting: SweepSetting,
  hold: { back: () => Promise<Back> },
  set: boolean,
): Promise<Back> {
  return beyondCancel(BACK_MS, async () => {
    const done = await hold.back();
    if (set) {
      s.acted();
      await s.settle(SETTLE.quietMs, SETTLE.maxMs).catch(() => undefined);
    }
    return done;
  }).catch((e: unknown) => ({
    restored: [],
    notRestored: [`${setting}: ${(e as Error).message}`],
  }));
}

export type SweepOptions = ScanOptions & {
  settings: readonly SweepSetting[];
  audit: () => Promise<AuditResult>;
};

/**
 * The screen as it is, then once under each setting, one at a time, each set, settled, checked to be the same screen,
 * audited and put back whatever happens; a setting not put back ends the sweep there, so that the next is still one
 * setting at a time. A stop, the client's cancel, ends it as well: the setting under way is put back all the same, in
 * its own time, and what was checked before it stands, the rest said not tried. One scan of all, compared with the app's
 * last and kept as it. Each setting says its steps as progress: `<setting> <value>: setting`, `checking`, `put back` or
 * `could not put back …`.
 */
export async function sweptScan(s: Session, o: SweepOptions) {
  const t0 = Date.now();
  // Apple's audit may step the text size through others while it runs (forum 758261): read before, set back after each
  const size =
    s.device.platform === 'ios'
      ? await s.device.settings.get('text_size').catch(() => undefined)
      : undefined;
  const sizeBack = async (should: string | undefined) => {
    if (should === undefined) return undefined;
    const reads = await s.device.settings.get('text_size');
    if (alike(reads, should)) return undefined;
    await s.conditions.run(() => s.device.settings.set('text_size', should));
    return `Apple's audit left text_size at ${reads}: set back to ${should}`;
  };
  // written down for each audit's time, so that a process that dies in one leaves what the size was
  const audited = (should = size) => {
    const audit = async () => {
      const done = await auditOfScreen(s, o.audit);
      return { ...done, why: await sizeBack(should) };
    };
    return size === undefined ? audit() : holdingCondition(s, 'text_size', audit);
  };
  const first = await audited();
  const base = await evaluatedOf(s, first.r, first.screen, { ...o, sweep: true });
  const pixels = o.settings.some((x) => BY_PIXELS.includes(x));
  const was = pixels ? await pictureOf(s) : undefined;
  const anchors = anchorsOf(first.screen.elements);
  const ran: Ran[] = [];
  const back: Back = { restored: [], notRestored: [] };
  const variants: VariantSwept[] = [];
  let stopped = false;
  for (const setting of [...new Set(o.settings)]) {
    const plan = stopped
      ? { value: valueOf(s, setting), skip: '' }
      : await planOf(s, setting).catch((e: unknown): Plan => ({
          value: valueOf(s, setting),
          skip: (e as Error).message,
        }));
    const { value } = plan;
    const say = (what: string) => reportProgress(`${setting} ${value}: ${what}`);
    // stopped between settings: what was checked stands, and the rest is said not tried
    if ((stopped ||= !!callSignal()?.aborted)) {
      ran.push({ setting, value, outcome: 'failed', why: 'not tried: stopped' });
      continue;
    }
    if (back.notRestored.length) {
      ran.push({
        setting,
        value,
        outcome: 'failed',
        why: 'not tried: a setting before it was not put back',
      });
      continue;
    }
    if ('skip' in plan) {
      say(`not set, ${plan.skip}`);
      ran.push({ setting, value, outcome: 'not-set', why: plan.skip });
      continue;
    }
    say('setting');
    let hold: Awaited<ReturnType<typeof holdCondition>> | undefined;
    let set = false;
    try {
      hold = 'turn' in plan ? await holdTurn(s) : await holdCondition(s, plan.name, value);
      if (!(await hold.set())) {
        ran.push({ setting, value, outcome: 'not-set', why: 'the device reads it as before' });
        continue;
      }
      set = true;
      // what was read before the setting is no longer the screen
      s.acted();
      await s.settle(SETTLE.quietMs, SETTLE.maxMs);
      const now = await s.read();
      if (
        now.foreground !== first.screen.foreground ||
        !sameScreen(anchors, anchorsOf(now.elements))
      ) {
        say('screen changed');
        ran.push({
          setting,
          value,
          outcome: 'screen-changed',
          why: 'another screen came up under it',
        });
        continue;
      }
      say('checking');
      const { r, screen, why } = await audited(setting === 'text' ? value : size);
      let changed: number | undefined;
      if (was && BY_PIXELS.includes(setting)) {
        const masks = systemParts(screen, was, (await s.standing()).w);
        const one = await pictureOf(s);
        await pause(SECOND_PICTURE_MS);
        const two = await pictureOf(s);
        const seen = [one, two].flatMap((p) => (p ? [changedBetween(was, p, masks)] : []));
        const measured = seen.filter((c) => c !== undefined);
        changed = measured.length ? Math.min(...measured) : undefined;
      }
      const variant = { setting, value };
      variants.push({
        ...(await evaluatedOf(s, r, screen, { ...o, variant, sweep: true })),
        variant,
        ...(changed !== undefined && { changed }),
      });
      ran.push({ setting, value, outcome: 'checked', ...(why && { why }) });
    } catch (e) {
      // stopped under it: said so, and the setting put back all the same
      stopped ||= !!callSignal()?.aborted;
      const why = stopped ? 'stopped' : (e as Error).message;
      ran.push({ setting, value, outcome: set ? 'failed' : 'not-set', why });
    } finally {
      const done = hold ? await backOf(s, setting, hold, set) : { restored: [], notRestored: [] };
      back.restored.push(...done.restored);
      back.notRestored.push(...done.notRestored);
      if (done.notRestored.length) say(`could not put back ${done.notRestored.join('; ')}`);
      else if (set) say('put back');
    }
  }
  const whole = !first.r.truncated && variants.every((v) => !v.scan.truncated);
  const { words } = sizeUnitOf(s.device);
  const { scan, record } = sweepScan(base, variants, {
    platform: s.device.platform,
    app: base.app,
    words,
    types: o.types,
    clean: o.clean,
    last: lastScanOf(s, base.app, whole),
  });
  keepScan(s, base.app, whole, record);
  scan.sweep = { ran, ...back, ...(stopped && { stopped }) };
  scan.elapsedMs = Date.now() - t0;
  return {
    scan,
    record,
    engine: first.r.engine,
    note: first.note,
    swept: base,
    screen: first.screen.hash,
  };
}
