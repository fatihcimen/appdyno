import { describe, expect, it } from 'vitest';
import { AndroidBattery } from '../src/battery.js';
import { AndroidPower } from '../src/power.js';

/** A device's shell and console as they answer, each command written down in the order it was sent. */
function on(
  serial: string,
  battery = '  AC powered: true\n  level: 100',
  guard = 'Enabled: no-auto-reset',
) {
  const sent: string[] = [];
  const sh = (c: string) => {
    sent.push(c);
    if (c === 'dumpsys battery') return Promise.resolve(battery);
    if (c.includes('enable no-auto-reset')) return Promise.resolve(guard);
    return Promise.resolve('');
  };
  const emu = (_what: string, ...words: string[]) => {
    sent.push(`emu ${words.join(' ')}`);
    return Promise.resolve('OK');
  };
  return { battery: new AndroidBattery(sh, serial, emu, new AndroidPower(sh)), sent };
}

describe("a battery's one owner", () => {
  it("unplugs an emulator by its console, the count kept first, as Doze's record asks it", async () => {
    const { battery, sent } = on('emulator-5554');
    await battery.set('unplugged');
    expect(sent).toEqual([
      'dumpsys battery',
      'dumpsys batterystats enable no-auto-reset',
      'emu power ac off',
      'emu power status discharging',
      'dumpsys power | grep mIsPowered',
    ]);
    expect(sent).not.toContain('dumpsys battery unplug');
  });

  it("plugs an emulator back by the record's five words, and lets the count go", async () => {
    const { battery, sent } = on('emulator-5554');
    await battery.set('100, plugged, charging, good, present');
    expect(sent.slice(0, 2)).toEqual([
      'dumpsys battery',
      'dumpsys batterystats disable no-auto-reset',
    ]);
    expect(sent.slice(2)).toContain('emu power ac on');
  });

  it("refuses to unplug an emulator whose build cannot keep its count, as a phone's", async () => {
    const { battery, sent } = on('emulator-5554', undefined, 'Unknown option');
    await expect(battery.set('unplugged')).rejects.toThrow('never told it runs on battery');
    expect(sent.filter((c) => c.startsWith('emu'))).toEqual([]);
  });

  it("lets go of dumpsys's hold before the console writes, as a reading that died leaves it", async () => {
    const { battery, sent } = on('emulator-5554', '  (UPDATES STOPPED -- use reset)\n  level: 50');
    await battery.set('100, plugged, charging, good, present');
    expect(sent.slice(0, 3)).toEqual([
      'dumpsys battery',
      'dumpsys battery reset; dumpsys batterystats disable no-auto-reset',
      'dumpsys batterystats disable no-auto-reset',
    ]);
    expect(sent.slice(3)).toEqual([
      'emu power capacity 100',
      'emu power ac on',
      'emu power status charging',
      'emu power health good',
      'emu power present true',
    ]);
  });

  it("refuses a phone's charger state and health, which are its own, and takes its level", async () => {
    const { battery, sent } = on('R58M');
    await expect(battery.set('overheat')).rejects.toThrow(
      "a phone's charger, state and health are its own",
    );
    await battery.set('40');
    expect(sent).toContain('dumpsys battery set level 40');
  });

  it('unplugs a phone by dumpsys, where its console is none', async () => {
    const { battery, sent } = on('R58M');
    await battery.set('unplugged');
    expect(sent).toEqual([
      'dumpsys batterystats enable no-auto-reset',
      'dumpsys battery unplug',
      'dumpsys power | grep mIsPowered',
    ]);
  });
});
