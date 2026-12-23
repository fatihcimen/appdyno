import { DeviceError } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { AFTER_SCREENSHOTS, AndroidSight, NO_READER, noBold } from '../src/sight.js';

const TALKBACK =
  'com.google.android.marvin.talkback/com.google.android.marvin.talkback.TalkBackService';
const SWITCH = 'com.google.android.accessibility.switchaccess/.SwitchAccessService';

/** A device's secure settings, by the commands `settings` takes, the packages it has, and its API. */
function device(
  secure: Record<string, string>,
  packages = ['com.google.android.marvin.talkback'],
  sdk = 36,
) {
  const sh = (command: string) =>
    Promise.resolve(
      command
        .split('; ')
        .map((c) => {
          if (c === 'pm list packages') return packages.map((p) => `package:${p}\r\n`).join('');
          if (c === 'getprop ro.build.version.sdk') return `${sdk}\n`;
          const [, verb, key, value] =
            /^settings (get|put|delete) secure (\S+) ?(.*)$/.exec(c) ?? [];
          if (!key) throw new Error(`not a settings command: ${c}`);
          // a word in quotes is the word, as the device's shell reads it
          if (verb === 'put') secure[key] = (value ?? '').replace(/^'(.*)'$/, '$1');
          if (verb === 'delete') Reflect.deleteProperty(secure, key);
          return verb === 'get' ? `${secure[key] ?? 'null'}\n` : '';
        })
        .join(''),
    );
  return new AndroidSight(sh);
}

describe('the screen reader and the colour filter on Android', () => {
  it('turns TalkBack on beside the services a person runs, and off leaving them', async () => {
    const secure: Record<string, string> = { enabled_accessibility_services: SWITCH };
    const sight = device(secure);
    expect(await sight.reader()).toBe('off');
    await sight.setReader('on');
    expect(secure).toMatchObject({
      enabled_accessibility_services: `${SWITCH}:${TALKBACK}`,
      accessibility_enabled: '1',
    });
    expect(await sight.reader()).toBe('on');
    await sight.setReader('off');
    expect(secure.enabled_accessibility_services).toBe(SWITCH);
    expect(await sight.reader()).toBe('off');
  });

  it("keeps a service whose class holds what the device's shell would read as its own", async () => {
    const inner = 'com.example.reader/com.example.reader.Services$Reader';
    const said: string[] = [];
    const sight = new AndroidSight((command) => {
      said.push(command);
      return Promise.resolve(command.startsWith('settings get') ? `${inner}\n` : '');
    });
    await sight.setReader('off');
    expect(said.at(-1)).toBe(
      `settings put secure enabled_accessibility_services '${inner}'; settings put secure accessibility_enabled 1`,
    );
  });

  it('leaves no service list where TalkBack was the only one, and refuses where it is not installed', async () => {
    const secure: Record<string, string> = {};
    const sight = device(secure);
    await sight.setReader('on');
    await sight.setReader('off');
    expect(secure).toEqual({ accessibility_enabled: '0' });
    const none = device({}, ['com.android.settings']);
    await expect(none.setReader('on')).rejects.toThrow(NO_READER);
    await expect(none.setReader('loud')).rejects.toBeInstanceOf(DeviceError);
  });

  it('reads each colour correction by the sight it is for, and none while it is off', async () => {
    const secure: Record<string, string> = {};
    const sight = device(secure);
    expect(await sight.filter()).toBe('none');
    expect(await sight.setFilter('grayscale')).toBe(AFTER_SCREENSHOTS);
    for (const [filter, n] of [
      ['grayscale', '0'],
      ['protanopia', '11'],
      ['deuteranopia', '12'],
      ['tritanopia', '13'],
    ] as const) {
      await sight.setFilter(filter);
      expect(secure.accessibility_display_daltonizer).toBe(n);
      expect(await sight.filter()).toBe(filter);
    }
    await sight.setFilter('none');
    expect(secure.accessibility_display_daltonizer_enabled).toBe('0');
    expect(await sight.filter()).toBe('none');
    // turned on in Settings with no type chosen, Android corrects for deuteranomaly
    expect(await device({ accessibility_display_daltonizer_enabled: '1' }).filter()).toBe(
      'deuteranopia',
    );
    await expect(sight.setFilter('sepia')).rejects.toThrow(/grayscale, protanopia/);
    // a correction with no name here, as a colour space simulated from Developer options leaves, goes back as it read
    const other: Record<string, string> = {
      accessibility_display_daltonizer_enabled: '1',
      accessibility_display_daltonizer: '2',
    };
    const simulated = device(other);
    const was = await simulated.filter();
    await simulated.setFilter('grayscale');
    await simulated.setFilter(was);
    expect(other).toEqual({
      accessibility_display_daltonizer_enabled: '1',
      accessibility_display_daltonizer: '2',
    });
  });
});

describe('bold text on Android', () => {
  it("is Settings' own weight, and goes back as it was: unset, 0 or a weight of its own", async () => {
    for (const [start, reads] of [
      [undefined, 'off'],
      ['0', 'off'],
      ['150', '150'],
    ] as const) {
      const secure: Record<string, string> = start ? { font_weight_adjustment: start } : {};
      const sight = device(secure);
      const was = await sight.bold();
      expect(was).toBe(reads);
      await sight.setBold('on');
      expect([await sight.bold(), secure.font_weight_adjustment]).toEqual(['on', '300']);
      await sight.setBold(was);
      // off deletes the key: 0 and unset read alike
      expect([await sight.bold(), secure.font_weight_adjustment]).toEqual([
        reads,
        start === '150' ? '150' : undefined,
      ]);
    }
    await expect(device({}).setBold('loud')).rejects.toThrow('bold_text: on or off, not loud');
  });

  it('is refused below API 31, read or set, and nothing is written', async () => {
    const secure: Record<string, string> = {};
    const sight = device(secure, undefined, 30);
    const e = await sight.bold().catch((x: unknown) => x);
    expect(e).toBeInstanceOf(DeviceError);
    expect([(e as DeviceError).code, (e as DeviceError).message]).toEqual([
      'UNSUPPORTED',
      noBold(30),
    ]);
    await expect(sight.setBold('on')).rejects.toThrow(noBold(30));
    expect(secure).toEqual({});
    expect(noBold(30)).toBe("bold text is Android 12's and later (API 31): this device has API 30");
  });
});
