import { describe, expect, it } from 'vitest';
import type { Simctl } from '../src/simctl.js';
import { SimulatorSettings } from '../src/sim-settings.js';

const SIM = 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE';

/** `simctl status_bar list` on iOS 27.2 (Xcode 27.2), as nothing is drawn over and once the clean one is. */
const NONE = 'Current Status Bar Overrides:\n=============================\n';
const DRAWN = `${NONE}Time: 09:41
DataNetworkType: 11
WiFi Mode: 3, WiFi Bars: 3
Cell Mode: 3, Cell Bars: 4
Operator Name: Carrier
Battery State: 2, Battery Level: 100, Not Charging: 0
`;

/** A simulator whose status bar is drawn over by `override` and given back by `clear`, each call heard. */
const simulator = () => {
  const calls: string[][] = [];
  let listed = NONE;
  const simctl = {
    exec: (args: string[]) => {
      calls.push(args);
      const verb = args[2];
      // as iOS 27.2 lists a time given: two digits an hour
      if (verb === 'override')
        listed = DRAWN.replace('09:41', (args[args.indexOf('--time') + 1] ?? '').padStart(5, '0'));
      if (verb === 'clear') listed = NONE;
      return Promise.resolve(verb === 'list' ? listed : '');
    },
  } as unknown as Simctl;
  return { settings: new SimulatorSettings(simctl, SIM), calls };
};

describe("a simulator's clean status bar", () => {
  it('reads off, draws 9:41 with full bars and battery, reads on, and goes back with clear', async () => {
    const { settings, calls } = simulator();
    expect(await settings.get('status_bar')).toBe('off');
    expect(await settings.set('status_bar', 'on')).toMatch(/^drawn only/);
    expect(calls.at(-1)).toEqual([
      'status_bar',
      SIM,
      'override',
      '--time',
      '9:41',
      '--dataNetwork',
      'wifi',
      '--wifiMode',
      'active',
      '--wifiBars',
      '3',
      '--cellularMode',
      'active',
      '--cellularBars',
      '4',
      '--operatorName',
      'Carrier',
      '--batteryState',
      'charged',
      '--batteryLevel',
      '100',
    ]);
    expect(await settings.get('status_bar')).toBe('on');
    await settings.set('status_bar', 'off');
    expect(calls.at(-1)).toEqual(['status_bar', SIM, 'clear']);
    expect(await settings.get('status_bar')).toBe('off');
  });

  it('takes a time of its own and refuses what is neither on, off nor a time', async () => {
    const { settings, calls } = simulator();
    await settings.set('status_bar', '10:30');
    expect(calls.at(-1)?.slice(3, 5)).toEqual(['--time', '10:30']);
    for (const bad of ['25:00', '9.41', 'yes'])
      await expect(settings.set('status_bar', bad)).rejects.toThrow(
        `status_bar: on (9:41), a time as HH:MM, or off, not ${bad}`,
      );
  });
  it('reads a time of its own back, so that one set over the clean bar reads as changed', async () => {
    const { settings } = simulator();
    await settings.set('status_bar', 'on');
    expect(await settings.get('status_bar')).toBe('on');
    await settings.set('status_bar', '12:00');
    expect(await settings.get('status_bar')).toBe('12:00');
    // as it is given back to be put back
    await settings.set('status_bar', '7:05');
    expect(await settings.get('status_bar')).toBe('07:05');
    await settings.set('status_bar', '07:05');
    expect(await settings.get('status_bar')).toBe('07:05');
    await settings.set('status_bar', '9:41');
    expect(await settings.get('status_bar')).toBe('on');
  });
});
