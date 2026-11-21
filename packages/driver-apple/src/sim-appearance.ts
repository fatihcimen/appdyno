import { pause } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { unreached, type SimCtl } from './sim-ctl.js';

/** What `devicectl device info appearance` reads of a simulator, as iOS 26.5 and 27.2 answer it. */
type Appearance = {
  liquidGlassOpacity?: number;
  showBorders?: { enabled?: boolean };
  largerAccessibilitySizesEnabled?: boolean;
};

/** The conditions a simulator's appearance holds that simctl has no word for. */
export type AppearanceName = 'liquid_glass' | 'show_borders' | 'larger_sizes';

/** Where iOS 27.2 shows StandBy: on its lock screen alone, which a simulator reads as `unavailable` otherwise. */
const STANDBY_LOCKED = 'StandBy shows on the lock screen alone';
/** The lock screen comes a moment after a lock's press: up to 2 s, by looks this far apart. */
const LOCK_LOOKS = 5;
const LOCK_LOOK_MS = 400;

/** Each by the flag `devicectl device settings appearance` sets it with. */
const FLAGS: Record<AppearanceName, string> = {
  liquid_glass: '--liquid-glass-opacity',
  show_borders: '--show-borders',
  larger_sizes: '--larger-accessibility-sizes',
};

/** Liquid Glass's opacity, as devicectl takes it: 0 is clear, 1 opaque, and iOS's own is 0.5. */
const OPACITY = /^(0(\.\d+)?|1(\.0+)?)$/;

/**
 * A simulator's Liquid Glass opacity, Show Borders and Larger Accessibility Sizes, by devicectl: a simulator's own
 * Settings has them, and simctl does not. Where devicectl cannot reach the simulator, each says so.
 */
export class SimulatorAppearance {
  constructor(private readonly ctl: SimCtl) {}

  private async read(name: AppearanceName) {
    const j = await this.ctl(['device', 'info', 'appearance']).catch(unreached(name));
    return (j.result ?? {}) as Appearance;
  }

  async get(name: AppearanceName): Promise<string> {
    const a = await this.read(name);
    const on =
      name === 'liquid_glass'
        ? a.liquidGlassOpacity
        : name === 'show_borders'
          ? a.showBorders?.enabled
          : a.largerAccessibilitySizesEnabled;
    if (on === undefined)
      throw new DeviceError('UNSUPPORTED', `this simulator's iOS has no ${name} to read`);
    return typeof on === 'number' ? String(on) : on ? 'on' : 'off';
  }

  /** StandBy, `on` while it shows and `off` while it is hidden or cannot show. */
  async standby() {
    const j = await this.ctl(['device', 'info', 'standby']).catch(unreached('standby'));
    return (j.result as { state?: string } | undefined)?.state === 'showing' ? 'on' : 'off';
  }

  async setStandby(value: string) {
    if (value !== 'on' && value !== 'off')
      throw new DeviceError('INVALID_ARGUMENT', `standby: on or off, not ${value}`);
    const state = async () =>
      ((await this.ctl(['device', 'info', 'standby'])).result as { state?: string } | undefined)
        ?.state;
    let now = await state();
    for (let i = 0; i < LOCK_LOOKS && value === 'on' && now === 'unavailable'; i++) {
      await pause(LOCK_LOOK_MS);
      now = await state();
    }
    if (value === 'on' && now === 'unavailable')
      throw new DeviceError('INVALID_ARGUMENT', STANDBY_LOCKED, 'lock its screen first');
    await this.ctl(['device', 'settings', 'standby', value === 'on' ? '--show' : '--hide']);
  }

  async set(name: AppearanceName, value: string) {
    const ok = name === 'liquid_glass' ? OPACITY.test(value) : value === 'on' || value === 'off';
    if (!ok)
      throw new DeviceError(
        'INVALID_ARGUMENT',
        `${name}: ${name === 'liquid_glass' ? 'an opacity from 0 (clear) to 1 (opaque)' : 'on or off'}, not ${value}`,
      );
    await this.ctl(['device', 'settings', 'appearance', FLAGS[name], value]);
  }
}
