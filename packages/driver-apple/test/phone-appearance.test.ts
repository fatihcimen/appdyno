import type { SettingName } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import type { Devicectl } from '../src/devicectl.js';
import { PhoneSettings } from '../src/phone-manage.js';

/** `devicectl device info appearance` as a phone answers it: increaseContrast is a bare boolean, the others objects. */
const phone = (on: boolean) =>
  new PhoneSettings({
    udid: '00008110-000000000000001E',
    json: () =>
      Promise.resolve({
        result: {
          increaseContrast: on,
          reduceMotion: { enabled: on },
          reduceTransparency: { enabled: on },
          colorFilter: { enabled: false },
        },
      }),
  } as unknown as Devicectl);

describe("an iPhone's appearance switches", () => {
  it('read as the phone has them, increase_contrast too', async () => {
    for (const on of [true, false]) {
      const settings = phone(on);
      for (const name of ['increase_contrast', 'reduce_motion', 'reduce_transparency'] as const)
        expect([name, await settings.get(name)]).toEqual([name, on ? 'on' : 'off']);
    }
  });
});

describe("an iPhone's status bar", () => {
  // devicectl on iOS 27.2: "The capability “Simulate Status Bar” is not supported by this device"
  it('is refused in plain words, as the phone lists no capability to draw one', async () => {
    const settings = phone(false);
    // the name set_device takes where a device draws one: a simulator, an Android phone
    const name = 'status_bar' as SettingName;
    for (const work of [settings.get(name), settings.set(name, 'on')])
      await expect(work).rejects.toThrow(
        "an iPhone draws its own status bar: devicectl draws a clean one over a simulator's alone",
      );
  });
});

describe('a switch no real iOS device has here', () => {
  it('is refused in words true of an iPad as of an iPhone', async () => {
    const settings = phone(false);
    for (const work of [settings.get('proxy'), settings.set('proxy', '192.0.2.1:8080')])
      await expect(work).rejects.toThrow(
        'an iPhone or iPad has no proxy switch this tool can reach',
      );
  });
});

describe("an iPhone's Bold Text", () => {
  // Xcode 27.2: `devicectl device settings appearance --help` lists no bold
  it('is refused, read or set, in words that begin as the settings sweep says it', async () => {
    const settings = phone(false);
    for (const work of [settings.get('bold_text'), settings.set('bold_text', 'on')])
      await expect(work).rejects.toMatchObject({
        code: 'UNSUPPORTED',
        message:
          'no switch on this device: devicectl sets no Bold Text on an iPhone or iPad, and simctl reaches a simulator alone',
      });
  });
});

describe("an iPhone's Larger Accessibility Sizes", () => {
  // what an accessibility text size turns on, which set_device writes down before the size, as on a simulator
  it('is read and set by devicectl, and refused where the phone reads none, so a size is set without it', async () => {
    const udid = '00008110-000000000000001E';
    let larger: boolean | undefined = false;
    const asked: string[][] = [];
    const settings = new PhoneSettings({
      udid,
      json: (args: string[]) => {
        asked.push(args);
        if (args[1] === 'settings') larger = args.at(-1) === 'on';
        return Promise.resolve({ result: { largerAccessibilitySizesEnabled: larger } });
      },
    } as unknown as Devicectl);
    expect(await settings.get('larger_sizes')).toBe('off');
    await settings.set('larger_sizes', 'on');
    expect(await settings.get('larger_sizes')).toBe('on');
    expect(asked.filter((a) => a[1] === 'settings')).toEqual([
      ['device', 'settings', 'appearance', '--device', udid, '--larger-accessibility-sizes', 'on'],
    ]);
    larger = undefined;
    await expect(settings.get('larger_sizes')).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: "this iPhone's iOS has no larger_sizes to read",
    });
  });
});
