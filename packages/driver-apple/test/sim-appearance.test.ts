import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Simctl } from '../src/simctl.js';
import { SimulatorSettings } from '../src/sim-settings.js';

const SIM = 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE';

/** `devicectl device info appearance` of an iOS 27.2 simulator as it boots (Xcode 27.2, devicectl 651.32). */
const BOOTED = {
  colorFilter: { enabled: false },
  deviceIdentifier: SIM,
  increaseContrast: false,
  largerAccessibilitySizesEnabled: false,
  liquidGlassOpacity: 0.5,
  lookAndFeel: 'Liquid Glass',
  reduceMotion: { enabled: false },
  reduceTransparency: { enabled: false },
  showBorders: { enabled: false },
  supportedLooksAndFeels: ['Liquid Glass'],
  textSize: 'Large',
  userInterfaceStyle: 'light',
};

/** A simulator's devicectl, which reads as `settings appearance` last set it; every call heard. */
const simulator = () => {
  const calls: string[][] = [];
  const now = structuredClone(BOOTED);
  const ctl = (args: string[]) => {
    calls.push(args);
    const [flag, value] = args.slice(3);
    if (flag === '--liquid-glass-opacity') now.liquidGlassOpacity = Number(value);
    if (flag === '--show-borders') now.showBorders.enabled = value === 'on';
    if (flag === '--larger-accessibility-sizes')
      now.largerAccessibilitySizesEnabled = value === 'on';
    return Promise.resolve({ result: now });
  };
  const settings = new SimulatorSettings({} as Simctl, SIM, undefined, undefined, ctl);
  return { settings, calls };
};

describe("a simulator's Liquid Glass, Show Borders and Larger Accessibility Sizes", () => {
  it('read as devicectl reads them, are set by its flags, and read back as set', async () => {
    const { settings, calls } = simulator();
    expect(await settings.get('liquid_glass')).toBe('0.5');
    expect(await settings.get('show_borders')).toBe('off');
    expect(await settings.get('larger_sizes')).toBe('off');
    await settings.set('liquid_glass', '1');
    await settings.set('show_borders', 'on');
    await settings.set('larger_sizes', 'on');
    expect(calls.filter((c) => c[1] === 'settings')).toEqual([
      ['device', 'settings', 'appearance', '--liquid-glass-opacity', '1'],
      ['device', 'settings', 'appearance', '--show-borders', 'on'],
      ['device', 'settings', 'appearance', '--larger-accessibility-sizes', 'on'],
    ]);
    expect(await settings.get('liquid_glass')).toBe('1');
    expect(await settings.get('show_borders')).toBe('on');
    expect(await settings.get('larger_sizes')).toBe('on');
    await settings.set('liquid_glass', '0.5');
    expect(await settings.get('liquid_glass')).toBe('0.5');
  });

  it('refuses an opacity outside 0 to 1 and a switch that is neither on nor off, setting nothing', async () => {
    const { settings, calls } = simulator();
    for (const bad of ['1.5', '-0.1', 'half'])
      await expect(settings.set('liquid_glass', bad)).rejects.toThrow(
        `liquid_glass: an opacity from 0 (clear) to 1 (opaque), not ${bad}`,
      );
    await expect(settings.set('show_borders', 'yes')).rejects.toThrow(
      'show_borders: on or off, not yes',
    );
    expect(calls).toEqual([]);
  });

  it('shows StandBy on the lock screen, hides it, and refuses it where it cannot show', async () => {
    // `devicectl device info standby` on iOS 27.2: unavailable while unlocked, then hidden, showing, hidden once locked
    let state = 'unavailable';
    const calls: string[][] = [];
    const settings = new SimulatorSettings({} as Simctl, SIM, undefined, undefined, (args) => {
      calls.push(args);
      if (args[3] === '--show') state = 'showing';
      if (args[3] === '--hide') state = 'hidden';
      return Promise.resolve({ result: { deviceIdentifier: SIM, operation: 'query', state } });
    });
    expect(await settings.get('standby')).toBe('off');
    await expect(settings.set('standby', 'on')).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
      message: 'StandBy shows on the lock screen alone',
      hint: 'lock its screen first',
    });
    // the lock screen a moment after the lock's press: the third look finds it
    let looks = 0;
    const lockedLate = new SimulatorSettings({} as Simctl, SIM, undefined, undefined, (args) =>
      Promise.resolve({
        result: { state: args[1] === 'info' && ++looks < 3 ? 'unavailable' : 'hidden' },
      }),
    );
    await lockedLate.set('standby', 'on');
    expect(looks).toBe(3);
    state = 'hidden';
    await settings.set('standby', 'on');
    expect(await settings.get('standby')).toBe('on');
    await settings.set('standby', 'off');
    expect(await settings.get('standby')).toBe('off');
    expect(calls.filter((c) => c[1] === 'settings')).toEqual([
      ['device', 'settings', 'standby', '--show'],
      ['device', 'settings', 'standby', '--hide'],
    ]);
  });

  it('is unsupported where devicectl cannot reach the simulator, or its iOS has none', async () => {
    const away = new SimulatorSettings({} as Simctl, SIM, undefined, undefined, () =>
      Promise.reject(new DeviceError('INTERNAL', 'devicectl device info appearance: not found')),
    );
    await expect(away.get('liquid_glass')).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message:
        'liquid_glass is set by devicectl, which could not reach this simulator: devicectl device info appearance: not found',
    });
    const old = new SimulatorSettings({} as Simctl, SIM, undefined, undefined, () =>
      Promise.resolve({ result: { textSize: 'Large' } }),
    );
    await expect(old.get('show_borders')).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: "this simulator's iOS has no show_borders to read",
    });
  });
});

describe("a simulator's Bold Text", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('is set and read back by the helper inside the simulator, and refused where its iOS has no call', async () => {
    // the helper as found built, so that nothing is compiled
    const helpers = mkdtempSync(join(tmpdir(), 'appdyno-access-'));
    writeFileSync(join(helpers, 'SimAccess'), '');
    vi.stubEnv('APPDYNO_HELPERS', helpers);
    let bold = false;
    const asked: string[][] = [];
    const simctl = {
      exec: (args: string[]) => {
        asked.push(args);
        const value = args[4];
        if (value) bold = value === 'on';
        return Promise.resolve(`${bold ? 'on' : 'off'}\n`);
      },
    } as unknown as Simctl;
    const settings = new SimulatorSettings(simctl, SIM);
    expect(await settings.get('bold_text')).toBe('off');
    await settings.set('bold_text', 'on');
    expect(await settings.get('bold_text')).toBe('on');
    expect(asked.map((a) => a.join(' '))).toEqual(
      ['bold_text', 'bold_text on', 'bold_text'].map(
        (w) => `spawn ${SIM} ${join(helpers, 'SimAccess')} ${w}`,
      ),
    );
    await expect(settings.set('bold_text', 'loud')).rejects.toThrow('on or off, not loud');
    // what the helper says where libAccessibility has no such call
    const old = new SimulatorSettings(
      {
        exec: () =>
          Promise.reject(new Error('exit 3: this iOS has no _AXSEnhanceTextLegibilityEnabled')),
      } as unknown as Simctl,
      SIM,
    );
    await expect(old.get('bold_text')).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: 'this iOS has no _AXSEnhanceTextLegibilityEnabled: bold_text cannot be set on it',
    });
  });
});
