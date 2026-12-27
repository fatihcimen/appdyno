import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

type State = Record<string, string>;
type Command = [file: string, args: string[]];

/** A device suite's own, reached by its path as a script is: it is no part of any package. */
const FOUND = new URL('../../../device-tests/found-state.ts', import.meta.url).href;
const { ANDROID_KEYS, androidState, changed, putBack, putItBack, readState } = (await import(
  FOUND
)) as {
  ANDROID_KEYS: Record<'system' | 'secure' | 'global', string[]>;
  androidState: (said: string) => State | undefined;
  changed: (was: State, now: State) => string[];
  putBack: (id: string, was: State, now: State) => Command[];
  putItBack: (
    id: string,
    was: State,
    now: State,
    run: (file: string, args: string[]) => Promise<string>,
  ) => Promise<string[]>;
  readState: (
    id: string,
    run: (file: string, args: string[]) => Promise<string>,
    records?: (udid: string) => Promise<State>,
  ) => Promise<State | undefined>;
};

const SERIAL = 'emulator-5612';
const UDID = '11111111-2222-3333-4444-555555555555';
const root = join(import.meta.dirname, '../../..');
const all = Object.values(ANDROID_KEYS).flat();

/** What the device says, with what a test changes of it. */
const said = (lines: State = {}) =>
  Object.entries({
    accelerometer_rotation: '0',
    user_rotation: '0',
    size: 'Physical size: 1080x2400',
    density: 'Physical density: 420',
    'battery held': '0',
    'Settings pages': '0',
    'permission.CAMERA': 'false',
    ...lines,
    read: 'whole',
  })
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
const state = (lines?: State) => androidState(said(lines)) ?? {};
const shells = (commands: Command[]) => commands.map(([, args]) => args.at(-1));

describe('what a device suite left of its device', () => {
  it('is looked for in every setting the driver writes', () => {
    const src = join(root, 'packages/driver-android/src');
    const written = new Set<string>();
    for (const file of readdirSync(src).filter((f) => f.endsWith('.ts'))) {
      const text = readFileSync(join(src, file), 'utf8');
      if (!/settings (put|delete) /.test(text)) continue;
      for (const [, key] of text.matchAll(/settings (?:put|delete) \w+ ([a-z]+(?:_[a-z]+)+)/g))
        if (key) written.add(key);
      // a key by its name, or by a list of them: `const BOLD = '…'`, `const ROTATION_KEYS = […]`
      for (const [, value = ''] of text.matchAll(/^const [A-Z_]+ = (\[[^\]]*\]|'[^']*');$/gm))
        for (const [, key] of value.matchAll(/'([a-z]+(?:_[a-z]+)+)'/g)) if (key) written.add(key);
    }
    // read by `wm size` and `wm density`, which say what the panel has too
    for (const byWm of ['display_size_forced', 'display_density_forced'])
      expect(written.delete(byWm)).toBe(true);
    expect([...written].filter((key) => !all.includes(key))).toEqual([]);
    expect([...written]).toEqual(
      expect.arrayContaining(['user_rotation', 'http_proxy', 'font_weight_adjustment']),
    );
  });

  it('is each value that stands otherwise, and a record not taken off', () => {
    expect(changed(state(), state())).toEqual([]);
    expect(changed(state(), state({ user_rotation: '1' }))).toEqual(['user_rotation: 0, now 1']);
    expect(changed(state(), state({ 'record orientation': '{"was":"x"}' }))).toEqual([
      'record orientation: none, now {"was":"x"}',
    ]);
    // an earlier file's, which this one's session took over and put back
    expect(changed(state({ 'record orientation': '{"was":"x"}' }), state())).toEqual([]);
  });

  it('is nothing where the device stands the same in other words', () => {
    expect(changed(state(), state({ http_proxy: ':0' }))).toEqual([]);
    expect(changed(state(), state({ accessibility_enabled: '0' }))).toEqual([]);
    // with no service on, the system says 1 for as long as an agent's own reading is connected
    expect(changed(state(), state({ accessibility_enabled: '1' }))).toEqual([]);
    // a phone whose list of services was once written has it empty, which is none on as well
    const none = { enabled_accessibility_services: '' };
    expect(changed(state(none), state({ ...none, accessibility_enabled: '1' }))).toEqual([]);
    expect(changed(state(), state(none))).toEqual([]);
    const service = { enabled_accessibility_services: 'a.reader/.Service' };
    expect(changed(state(service), state({ ...service, accessibility_enabled: '1' }))).toHaveLength(
      1,
    );
    // by the sensor the system writes the rotation the screen shows: only a locked one is anyone's
    const turns = { accelerometer_rotation: '1' };
    expect(changed(state(turns), state({ ...turns, user_rotation: '1' }))).toEqual([]);
    // a Xiaomi keeps the two once more, which a turn put back left locked
    const inner = { accelerometer_rotation_inner: '1', user_rotation_inner: '0' };
    const locked = { accelerometer_rotation_inner: '0', user_rotation_inner: '1' };
    expect(changed(state(inner), state({ ...inner, user_rotation_inner: '1' }))).toEqual([]);
    expect(changed(state(inner), state(locked))).not.toEqual([]);
    // a new emulator has 1.0 where a person's or the driver's own 1 is the same speed
    const scales = { window_animation_scale: '1.0', font_scale: '1.0' };
    const plain = { window_animation_scale: '1', font_scale: '1' };
    expect(changed(state(scales), state(plain))).toEqual([]);
    expect(changed(state(scales), state({ ...plain, font_scale: '1.15' }))).toHaveLength(1);
    // a colour filter's kind, with none on
    expect(changed(state(), state({ accessibility_display_daltonizer: '11' }))).toEqual([]);
    const on = { accessibility_display_daltonizer_enabled: '1' };
    expect(
      changed(state(on), state({ ...on, accessibility_display_daltonizer: '11' })),
    ).toHaveLength(1);
  });

  it('is put back, so that the next file does not find it', () => {
    const now = state({
      http_proxy: '127.0.0.1:8080',
      font_scale: '1.3',
      airplane_mode_on: '1',
      size: 'Physical size: 1080x2400 Override size: 720x1600',
      'battery held': '1',
      'Settings pages': '2',
      'permission.CAMERA': 'true',
      ui_night_mode: '2',
    });
    const back = putBack(SERIAL, state(), now);
    expect(back.every(([, args]) => args.join(' ').startsWith(`-s ${SERIAL} shell `))).toBe(true);
    expect(shells(back).sort()).toEqual(
      [
        // `:0` takes effect at once, where deleting the setting alone would not
        'settings put global http_proxy :0',
        'settings delete system font_scale',
        'cmd connectivity airplane-mode disable',
        'cmd uimode night no; settings delete secure ui_night_mode',
        'wm size reset',
        'dumpsys battery reset',
        'am force-stop com.android.settings',
        'pm revoke dev.appdyno.fixture android.permission.CAMERA',
      ].sort(),
    );
    expect(putBack(SERIAL, state(), state())).toEqual([]);
  });

  /** An emulator with the home screen in front, or an app, of an Android's release: what it was told, in order. */
  const device = (sdk: string, front = 'com.launcher/.Home', fails?: string) => {
    const told: string[] = [];
    const run = (file: string, args: string[]) => {
      expect([file, ...args.slice(0, 3)]).toEqual(['adb', '-s', SERIAL, 'shell']);
      const words = args.at(-1) ?? '';
      if (words.startsWith('getprop'))
        return Promise.resolve(
          `${sdk}\n  mFocusedApp=Record{1 u0 ${front} t1}\ncom.launcher/.Home\n`,
        );
      told.push(words);
      return fails && words.includes(fails)
        ? Promise.reject(new Error('device offline'))
        : Promise.resolve('');
    };
    return { told, run };
  };
  const PUTS = 'settings put system user_rotation 0; settings put system accelerometer_rotation 0';

  it('has a locked rotation put back as the driver does, away from a home screen that writes it over', async () => {
    const turned = state({ user_rotation: '1', font_scale: '1.3' });
    const { told, run } = device('36');
    expect(await putItBack(SERIAL, state(), turned, run)).toEqual([]);
    expect(told).toHaveLength(2);
    // Android 14 and later keep the lock's rotation while the home screen is in front, and write it over a plain put
    expect(told[0]).toMatch(/^settings put system accelerometer_rotation 1; .*am start -W /);
    expect(told[0]).toContain(`; ${PUTS}; case `);
    expect(told[0]).toMatch(/input keyevent HOME;; esac$/);
    expect(told[1]).toBe('settings delete system font_scale');
    // an earlier Android, and one with an app in front, take the put as it is
    for (const at of [device('33'), device('36', 'dev.app/.Main')]) {
      await putItBack(SERIAL, state(), turned, at.run);
      expect(at.told[0]).toBe(PUTS);
    }
  });

  it('has the lock itself put back with its rotation, and auto-rotate with none', async () => {
    const auto = state({ accelerometer_rotation: '1', user_rotation: '1' });
    const locked = device('33');
    await putItBack(SERIAL, state(), auto, locked.run);
    expect(locked.told).toEqual([PUTS]);
    const free = device('36');
    await putItBack(SERIAL, auto, state({ user_rotation: '1' }), free.run);
    expect(free.told).toContain("settings put system accelerometer_rotation '1'");
    expect(free.told.join()).not.toContain('am start');
  });

  it('says what it could not put back, and puts the rest back all the same', async () => {
    const { told, run } = device('33', undefined, 'user_rotation');
    const now = state({ user_rotation: '1', font_scale: '1.3' });
    expect(await putItBack(SERIAL, state(), now, run)).toEqual(['device offline']);
    expect(told.at(-1)).toBe('settings delete system font_scale');
  });

  it('is put back as an override the device had', () => {
    const was = state({ size: 'Physical size: 1080x2400 Override size: 720x1600' });
    expect(shells(putBack(SERIAL, was, state()))).toEqual(['wm size 720x1600']);
  });

  it('of a simulator is read one value at a time: one that cannot be read is no change', async () => {
    const run = (contrast: () => string) => (_file: string, args: string[]) => {
      if (args.includes('increase_contrast')) return Promise.resolve(contrast());
      return Promise.resolve(args.includes('appearance') ? 'light\n' : 'large\n');
    };
    const none = () => Promise.resolve({});
    const was =
      (await readState(
        UDID,
        run(() => 'disabled\n'),
        none,
      )) ?? {};
    expect(was).toMatchObject({ appearance: 'light', increase_contrast: 'disabled' });
    const failing = run(() => {
      throw new Error('Unable to lookup in current state: Shutdown');
    });
    const now = (await readState(UDID, failing, none)) ?? {};
    expect(now.appearance).toBe('light');
    expect(changed(was, now)).toEqual([]);
    const left =
      (await readState(
        UDID,
        run(() => 'enabled\n'),
        none,
      )) ?? {};
    expect(putBack(UDID, was, left)).toEqual([
      ['xcrun', ['simctl', 'ui', UDID, 'increase_contrast', 'disabled']],
    ]);
  });

  it('of a simulator that still boots is not read, as it says `unknown` of each', async () => {
    const none = () => Promise.resolve({});
    const booting = (_: string, args: string[]) =>
      Promise.resolve(args.includes('ui') ? 'unknown\n' : 'en_US\n');
    const was = (await readState(UDID, booting, none)) ?? {};
    const now = (await readState(UDID, () => Promise.resolve('light\n'), none)) ?? {};
    expect(
      changed(
        { ...was, AppleLocale: 'x', AppleLanguages: 'x' },
        { ...now, AppleLocale: 'x', AppleLanguages: 'x' },
      ),
    ).toEqual([]);
    expect(await readState(UDID, () => Promise.resolve('unknown\n'), none)).toBeUndefined();
  });

  it('of a simulator holds its record of an orientation, which no command reads', async () => {
    const run = () => Promise.resolve('x');
    const was = (await readState(UDID, run, () => Promise.resolve({}))) ?? {};
    const now =
      (await readState(UDID, run, () => Promise.resolve({ 'record orientation': '{}' }))) ?? {};
    expect(changed(was, now)).toEqual(['record orientation: none, now {}']);
  });

  it('is none that can be told where the device does not answer, or breaks off', async () => {
    const gone = () => Promise.reject(new Error('device offline'));
    expect(await readState(SERIAL, gone)).toBeUndefined();
    expect(await readState(UDID, gone, () => Promise.resolve({}))).toBeUndefined();
    expect(androidState(said().replace('read=whole', ''))).toBeUndefined();
  });

  it('is not looked for on an iPhone, which has no command for it', async () => {
    const asked: string[] = [];
    const run = (file: string) => {
      asked.push(file);
      return Promise.resolve('');
    };
    expect(await readState('00008150-0011223344556677', run)).toBeUndefined();
    expect(asked).toEqual([]);
  });
});
