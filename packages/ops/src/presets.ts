import { join } from 'node:path';
import {
  APP_SETTINGS,
  readState,
  SETTINGS,
  stateDir,
  updateState,
  type SettingName,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';
import { noApp } from './app-meant.js';
import { checkApp, checkInSettings, type Policy } from './policy.js';
import { askLanguage } from './power.js';
import type { Session } from './session.js';
import { asSet, readCondition, setCondition, whenBack, wordOf } from './conditions-change.js';
import { conditions } from './conditions-kept.js';
import { reply, ToolError } from './tool.js';

/** A preset's name, as a person types it: a file's name, never a condition's line. */
const NAME = /^[\w.-]{1,40}$/;
const Presets = z.record(z.string().regex(NAME), z.string().max(2_000));

/** Where the presets are kept, one file for this Mac: a person's names for what they set, for any device. */
const file = () => join(stateDir(), 'presets.json');

/** The presets kept, by name, each as its line. */
export const savedPresets = () => readState(file(), Presets) ?? {};

/** A line's conditions, each `name=value`, apart by spaces or commas. */
export const presetPairs = (line: string) =>
  line
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((word) => {
      const at = word.indexOf('=');
      return at > 0 ? ([word.slice(0, at), word.slice(at + 1)] as const) : ([word, ''] as const);
    });

/**
 * A line of pairs that names a passcode, by the split a preset is read with, a comma as well as a space. Such a line is
 * refused whole and shown by nothing: it would be saved in a file and said back.
 */
export const holdsPasscode = (line: string) =>
  line.includes('=') && presetPairs(line).some(([name]) => name.toLowerCase() === 'passcode');

/**
 * The app a condition is read or set for, allowed: the one named, else the selected app for a locale or an app's own
 * condition. A locale the person may not read is asked for first.
 */
export async function conditionApp(
  policy: Policy,
  s: Session,
  name: SettingName,
  value: string | undefined,
  app: string | undefined,
) {
  const own = APP_SETTINGS.includes(name);
  // a language with no app selected is the whole device's, whichever app was launched
  const pkg = app ?? (own ? s.meantApp : name === 'locale' ? s.appId : undefined);
  if (pkg) checkApp(policy, pkg);
  else if (own) throw await noApp(policy, s);
  // read and set in the device's Settings app, which the app is left for
  if (s.device.settings.inSettingsApp?.(name, pkg)) checkInSettings(policy, s.device.platform);
  if (name === 'locale' && value) await askLanguage(policy, s, value, pkg);
  return pkg;
}

const isCondition = (name: string): name is (typeof SETTINGS)[number] =>
  (SETTINGS as readonly string[]).includes(name);

const save = (name: string, line: string) =>
  updateState(file(), Presets, (now = {}) => ({ ...now, [name]: line }));

/** The conditions now written down on this device, as their line: each as the device reads it. */
async function changedLine(s: Session) {
  const held = conditions.read(s.device.serial) ?? {};
  const names = Object.keys(held).filter(isCondition);
  const pairs = await Promise.all(
    names.map(async (name) => `${name}=${asSet(await readCondition(s, name, held[name]?.app))}`),
  );
  // a read of words apart, as a state of the moment, is no value a line can hold
  return pairs.filter((p) => !/\s/.test(p)).join(' ');
}

/**
 * `set_device preset`: several conditions at once, each set as `set_device` sets one, written down first, so that
 * `restore` and the session's end put back all of them. `value`: their line, or the name of one saved; none lists
 * those saved. `title`: the line given, else the conditions now written down, saved under that name. What is no
 * condition, and what the device cannot set, is named and skipped; what failed is named; what was set stays set.
 */
export async function preset(
  policy: Policy,
  s: Session,
  value: string | undefined,
  title: string | undefined,
) {
  // a name it cannot save under is refused before anything is set
  if (title !== undefined && !NAME.test(title))
    throw new ToolError(
      `a preset's name is letters, digits, . _ or -, not ${title}`,
      'INVALID_ARGUMENT',
    );
  // a preset's line is saved in a file and said back: a passcode is in neither, so the line is refused whole
  if (holdsPasscode(value ?? ''))
    throw new ToolError(
      'a preset holds no passcode',
      'INVALID_ARGUMENT',
      'set_device passcode saves one, by itself',
    );
  const saved = savedPresets();
  if (value === undefined && title === undefined) {
    const names = Object.entries(saved).map(([name, line]) => `${name}: ${line}`);
    const t = names.length > 0 ? `presets:\n${names.join('\n')}` : 'no preset is saved';
    return reply(t, { done: t });
  }
  if (value === undefined) {
    const name = title ?? '';
    const line = await changedLine(s);
    if (!line)
      throw new ToolError(
        'nothing is set to save as a preset',
        'INVALID_ARGUMENT',
        'set_device a condition first',
      );
    save(name, line);
    const t = `saved preset ${name}: ${line}`;
    return reply(t, { done: t, value: line });
  }
  const line = value.includes('=') ? value : saved[value];
  if (line === undefined)
    throw new ToolError(
      `no preset is saved as ${value}${Object.keys(saved).length > 0 ? `: ${Object.keys(saved).join(', ')} are` : ''}`,
      'INVALID_ARGUMENT',
      'value takes name=value pairs, as dark_mode=on locale=tr-TR, or the name of one saved',
    );
  const changed: Record<string, string> = {};
  const reads: Record<string, string> = {};
  const skipped: string[] = [];
  const failed: string[] = [];
  for (const [name, to] of presetPairs(line)) {
    if (!isCondition(name) || !to) {
      skipped.push(`${name} (${to ? 'no condition a preset sets' : 'not name=value'})`);
      continue;
    }
    try {
      const pkg = await conditionApp(policy, s, name, to, undefined);
      const { moved, now } = await setCondition(s, name, to, pkg);
      reads[name] = wordOf(name, now);
      if (moved) changed[name] = to;
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      (e instanceof DeviceError && e.code === 'UNSUPPORTED' ? skipped : failed).push(
        `${name} (${why})`,
      );
    }
  }
  s.acted();
  if (title !== undefined) save(title, line);
  const set = Object.entries(reads).map(([name, now]) => `${name}: ${now}`);
  const t = [
    `preset${value === line ? '' : ` ${value}`}: ${set.length > 0 ? set.join('; ') : 'nothing set'}`,
    ...(Object.keys(changed).length > 0 ? [whenBack(s)] : []),
    ...(skipped.length > 0 ? [`skipped: ${skipped.join('; ')}`] : []),
    ...(failed.length > 0 ? [`failed: ${failed.join('; ')}`] : []),
    ...(title !== undefined ? [`saved as ${title}`] : []),
  ].join('\n');
  return reply(t, {
    done: t,
    value: line,
    ...(Object.keys(changed).length > 0 && { changed }),
    reads,
    ...(skipped.length > 0 && { skipped }),
    ...(failed.length > 0 && { failed }),
  });
}
