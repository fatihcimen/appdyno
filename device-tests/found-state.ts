import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { putUnderHome } from '../packages/driver-android/src/home-turn.js';
import { IPHONE, SIMULATOR } from './run-devices.js';

/**
 * How a device stands, in all this tool changes on one, and the commands that put it back: what `as-found.ts` compares
 * before and after each file. The settings themselves are read, not the screen: the home screen stands upright whatever
 * the rotation lock says.
 */
export type State = Record<string, string>;
export type Command = [file: string, args: string[]];
type Run = (file: string, args: string[]) => Promise<string>;

const APP = 'dev.appdyno.fixture';
const UNSET = 'null';
/** A value that could not be read: no change can be told of it. */
const UNREAD = '(not read)';
/** What the product wrote down as changed and has not taken off, an entry a condition. */
const RECORD = 'record ';
const ANDROID_RECORDS = '/data/local/tmp/appdyno.conditions';

/** Every setting the driver and its agent write. The display's size and density are read by `wm`, with the panel's own. */
export const ANDROID_KEYS = {
  system: [
    'accelerometer_rotation',
    'user_rotation',
    'accelerometer_rotation_inner',
    'user_rotation_inner',
    'font_scale',
    'system_locales',
  ],
  secure: [
    'ui_night_mode',
    'ui_night_mode_custom_type',
    'dark_theme_custom_start_time',
    'dark_theme_custom_end_time',
    'high_text_contrast_enabled',
    'font_weight_adjustment',
    'accessibility_enabled',
    'accessibility_display_daltonizer',
    'accessibility_display_daltonizer_enabled',
    'enabled_accessibility_services',
  ],
  global: [
    'window_animation_scale',
    'transition_animation_scale',
    'animator_duration_scale',
    'http_proxy',
    'airplane_mode_on',
    'low_power',
    'ingress_rate_limit_bytes_per_second',
    'sysui_demo_allowed',
  ],
};
const SPACES = Object.entries(ANDROID_KEYS);
/** A lock and the turn it holds, which are put back together (`turnBack`). */
const ROTATION = ['accelerometer_rotation', 'user_rotation'];

/**
 * Off in other words: a switch never set and one set to 0, a proxy never set and the `:0` that ends one at once, a list
 * of services never written and one written empty.
 */
const OFF: Record<string, string> = {
  http_proxy: ':0',
  accessibility_enabled: '0',
  accessibility_display_daltonizer_enabled: '0',
  high_text_contrast_enabled: '0',
  airplane_mode_on: '0',
  low_power: '0',
  enabled_accessibility_services: '',
};

const ASK_ANDROID = [
  ...SPACES.map(([space, names]) => `settings list ${space} | grep -E '^(${names.join('|')})='`),
  `echo "size=$(wm size | tr '\\n' ' ')"`,
  `echo "density=$(wm density | tr '\\n' ' ')"`,
  `echo "battery held=$(dumpsys battery | grep -c 'UPDATES STOPPED')"`,
  `echo "Settings pages=$(dumpsys activity activities | grep -c 'Hist .*com.android.settings/')"`,
  `dumpsys package ${APP} | grep -oE 'permission\\.[A-Z_]+: granted=(true|false)' | sort -u | sed 's/: granted=/=/'`,
  `for f in ${ANDROID_RECORDS}/*.json; do [ -f "$f" ] && echo "${RECORD}$(basename "$f" .json)=$(cat "$f")"; done`,
  // last: an answer that broke off is no state
  'echo read=whole',
].join('; ');

/** The device's own answer as a state; undefined where it broke off. */
export function androidState(said: string): State | undefined {
  const { read, ...told }: State = Object.fromEntries<string>(
    said.split('\n').flatMap((line) => {
      const m = /^([^=]+)=(.*)$/.exec(line.trim());
      return m?.[1] ? [[m[1], (m[2] ?? '').trim()]] : [];
    }),
  );
  if (read !== 'whole') return undefined;
  // a setting never set is not listed
  const state = {
    ...Object.fromEntries(SPACES.flatMap(([, n]) => n).map((k) => [k, UNSET])),
    ...told,
  };
  for (const [key, off] of Object.entries(OFF)) if (state[key] === off) state[key] = UNSET;
  // a new device's 1.0 is the 1 a test or a person writes
  for (const [key, value] of Object.entries(state))
    if (key.endsWith('_scale') && value !== UNSET) state[key] = String(Number(value));
  // by the sensor the system writes the rotation the screen shows: only a locked one is anyone's
  for (const inner of ['', '_inner'])
    if (state[`accelerometer_rotation${inner}`] === '1') delete state[`user_rotation${inner}`];
  // the system's own word for an agent's reading connected now, and gone with it, where no service is on
  if (state.enabled_accessibility_services === UNSET) delete state.accessibility_enabled;
  // which colours a filter that is off would change
  if (state.accessibility_display_daltonizer_enabled !== '1')
    delete state.accessibility_display_daltonizer;
  return state;
}

/** A simulator's records on this Mac, in its own data folder: an orientation stands in no command's answer. */
async function simulatorRecords(udid: string): Promise<State> {
  const dir = join(
    homedir(),
    'Library/Developer/CoreSimulator/Devices',
    udid,
    'data/Library/appdyno.conditions',
  );
  const files = (await readdir(dir).catch(() => [])).filter((f) => f.endsWith('.json'));
  return Object.fromEntries(
    await Promise.all(
      files.map(async (f) => {
        const entry = await readFile(join(dir, f), 'utf8').catch(() => UNREAD);
        return [`${RECORD}${f.slice(0, -'.json'.length)}`, entry.trim()] as const;
      }),
    ),
  );
}

const SIMULATOR_UI = ['appearance', 'content_size', 'increase_contrast'];
const SIMULATOR_DEFAULTS = ['AppleLanguages', 'AppleLocale'];

/** How the device stands; undefined where nothing of it could be read, and of an iPhone, which has no command for it. */
export async function readState(
  id: string,
  run: Run,
  records: (udid: string) => Promise<State> = simulatorRecords,
): Promise<State | undefined> {
  if (IPHONE.test(id)) return undefined;
  if (!SIMULATOR.test(id))
    return run('adb', ['-s', id, 'shell', ASK_ANDROID]).then(androidState, () => undefined);
  const one = async (name: string, ...words: string[]) => {
    try {
      const said = (await run('xcrun', ['simctl', ...words])).trim();
      // what a simulator says of its settings while it still boots
      return [name, said === 'unknown' ? UNREAD : said] as const;
    } catch {
      return [name, UNREAD] as const;
    }
  };
  const told = await Promise.all([
    ...SIMULATOR_UI.map((name) => one(name, 'ui', id, name)),
    ...SIMULATOR_DEFAULTS.map((name) => one(name, 'spawn', id, 'defaults', 'read', '-g', name)),
  ]);
  if (told.every(([, value]) => value === UNREAD)) return undefined;
  return { ...Object.fromEntries(told), ...(await records(id)) };
}

/** Whether `key` stands otherwise. A record that is gone was put back by a session that took it over. */
const differs = (key: string, was: State, now: State) =>
  was[key] !== now[key] &&
  was[key] !== UNREAD &&
  now[key] !== UNREAD &&
  !(key.startsWith(RECORD) && now[key] === undefined);

const keysOf = (was: State, now: State) =>
  Object.keys({ ...was, ...now }).filter((key) => differs(key, was, now));

/** What stands otherwise than it did, a line each. */
export const changed = (was: State, now: State) =>
  keysOf(was, now).map((key) => `${key}: ${was[key] ?? 'none'}, now ${now[key] ?? 'none'}`);

const NIGHT: Record<string, string> = { '0': 'auto', '1': 'no', '2': 'yes' };

/** The shell's words that put one of an Android's values back; undefined where there are none. */
function androidBack(key: string, was: string | undefined): string | undefined {
  const override = /Override \w+: (\S+)/.exec(was ?? '')?.[1];
  const on = was !== undefined && was !== UNSET;
  const space = SPACES.find(([, names]) => names.includes(key))?.[0];
  if (key === 'size' || key === 'density') return `wm ${key} ${override ?? 'reset'}`;
  if (key === 'battery held') return 'dumpsys battery reset';
  if (key === 'Settings pages') return 'am force-stop com.android.settings';
  if (key === 'airplane_mode_on')
    return `cmd connectivity airplane-mode ${on ? 'enable' : 'disable'}`;
  if (key === 'http_proxy') return `settings put global http_proxy ${on ? was : ':0'}`;
  if (key === 'ui_night_mode')
    return `cmd uimode night ${NIGHT[was ?? ''] ?? 'no'}${on ? '' : '; settings delete secure ui_night_mode'}`;
  if (key.startsWith('permission.') && was !== undefined)
    return `pm ${was === 'true' ? 'grant' : 'revoke'} ${APP} android.${key}`;
  if (!space) return undefined;
  return on ? `settings put ${space} ${key} '${was}'` : `settings delete ${space} ${key}`;
}

/** Whether a locked rotation is to be put back: by `turnBack`, as no one command does it. */
const lockLeft = (id: string, was: State, now: State) =>
  !SIMULATOR.test(id) &&
  was.accelerometer_rotation === '0' &&
  keysOf(was, now).some((key) => ROTATION.includes(key));

/**
 * The commands that put the device back, so that one file fails for what it left and not each after it. A record is left
 * to the product: the next session takes it over. A simulator's languages are too, which take its restart.
 */
export function putBack(id: string, was: State, now: State): Command[] {
  const locked = lockLeft(id, was, now);
  const keys = keysOf(was, now).filter((key) => !(locked && ROTATION.includes(key)));
  if (SIMULATOR.test(id))
    return keys
      .filter((key) => SIMULATOR_UI.includes(key))
      .map((key) => ['xcrun', ['simctl', 'ui', id, key, was[key] ?? '']]);
  return keys.flatMap((key) => {
    const words = androidBack(key, was[key]);
    return words === undefined ? [] : [['adb', ['-s', id, 'shell', words]] satisfies Command];
  });
}

/**
 * A lock put back with its rotation, as the driver puts one: a plain `settings put` under the home screen read as put
 * back, and Android 14 and later wrote the rotation the file left over it once the next file's app opened.
 */
const turnBack = (id: string, was: State, run: Run) =>
  putUnderHome(
    (words) => run('adb', ['-s', id, 'shell', words]),
    `settings put system user_rotation ${was.user_rotation ?? '0'}; settings put system accelerometer_rotation 0`,
  );

/** Puts the device back, each thing whatever became of the one before: why each that was not put back was not. */
export async function putItBack(id: string, was: State, now: State, run: Run): Promise<string[]> {
  const steps = putBack(id, was, now).map(
    ([file, args]) =>
      () =>
        run(file, args),
  );
  const failed: string[] = [];
  for (const step of [...(lockLeft(id, was, now) ? [() => turnBack(id, was, run)] : []), ...steps])
    await step().catch((e: unknown) => failed.push(e instanceof Error ? e.message : String(e)));
  return failed;
}
