import { DeviceError } from '@appdyno/protocol';
import { EmulatorBattery } from './console-conditions.js';
import { type AndroidPower, BATTERY_BACK, keepCount, untilOnBattery } from './power.js';

type Shell = (command: string) => Promise<string>;
type Console = (what: string, ...words: string[]) => Promise<string>;

const OWN_CHARGER =
  "a phone's charger, state and health are its own: only an emulator's console sets them, and a phone takes a level 0 to 100";

/**
 * A device's battery, one owner for each of its values. An emulator's goes by its console alone, which the system reads
 * as a phone's own; a phone's level by `dumpsys battery set`, which holds the system to it, and its charger unplugged by
 * `dumpsys battery unplug`, as what holds only on battery needs it.
 */
export class AndroidBattery {
  private readonly console: EmulatorBattery;

  constructor(
    private readonly sh: Shell,
    private readonly serial: string,
    emu: Console,
    private readonly power: AndroidPower,
  ) {
    this.console = new EmulatorBattery(emu);
  }

  private get emulated() {
    return this.serial.startsWith('emulator-');
  }

  async get() {
    if (this.emulated) return this.console.get();
    const out = await this.sh('dumpsys battery');
    const level = /^\s*level: (\d+)/m.exec(out)?.[1] ?? '?';
    return out.includes('UPDATES STOPPED') ? level : `default (now ${level})`;
  }

  async set(value: string): Promise<string | undefined> {
    // `default (now 85)`, as an earlier release wrote an emulator's down, takes its reset
    if (this.emulated && !value.startsWith('default')) {
      // dumpsys's hold, as an energy reading of a process that died leaves it, hides what the console sets
      if ((await this.sh('dumpsys battery')).includes('UPDATES STOPPED'))
        await this.sh(BATTERY_BACK);
      // unplugged, as Doze needs it, with its count kept; plugged in again by the record, which lets the count go
      if (value === 'unplugged') await keepCount(this.sh);
      else if (value.includes(', plugged,'))
        await this.sh('dumpsys batterystats disable no-auto-reset');
      await this.console.set(value);
      if (value === 'unplugged') await untilOnBattery(this.sh);
      return undefined;
    }
    if (value === 'unplugged') return this.power.unplug();
    if (value.startsWith('default')) await this.sh(BATTERY_BACK);
    else if (/^\d{1,3}$/.test(value) && Number(value) <= 100)
      await this.sh(`dumpsys battery set level ${value}`);
    else if (/^\d+$/.test(value))
      throw new DeviceError('INVALID_ARGUMENT', `battery: a level 0 to 100, not ${value}`);
    else throw new DeviceError('UNSUPPORTED', OWN_CHARGER);
    return undefined;
  }
}
