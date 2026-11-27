import { must, sleep } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { assertPkg } from './adb.js';

type Shell = (command: string) => Promise<string>;

/**
 * What an energy reading changes for its time: the count since the last charge kept from resetting, which an unplug at
 * a high level would do (seen on an emulator at level 100: 8 s back to 1 s), and only then told it runs on battery.
 */
export const BATTERY_GUARD = 'dumpsys batterystats enable no-auto-reset';
export const BATTERY_BACK = 'dumpsys battery reset; dumpsys batterystats disable no-auto-reset';
const NO_GUARD =
  'this build does not keep its battery count past an unplug, so it is never told it runs on battery';

/** The count since the last charge kept from resetting at an unplug, before one; refused where the build cannot keep it. */
export async function keepCount(sh: Shell) {
  if (!(await sh(BATTERY_GUARD)).includes('Enabled: no-auto-reset'))
    throw new DeviceError('UNSUPPORTED', NO_GUARD);
}

/** A standby bucket by the number `am get-standby-bucket` reads, as `set-standby-bucket` names the five it takes. */
const BUCKETS: Record<string, string> = {
  '5': 'exempted',
  '10': 'active',
  '20': 'working_set',
  '30': 'frequent',
  '40': 'rare',
  '45': 'restricted',
  '50': 'never',
};
/** Those `set-standby-bucket` takes: `never`, an app not yet opened, too, which a put back may need. */
const SETTABLE = ['active', 'working_set', 'frequent', 'rare', 'restricted', 'never'];

/** The app op a person's Restricted battery choice sets, and its modes as this tool names them. */
const RUN_ANY = 'RUN_ANY_IN_BACKGROUND';
const MODES: Record<string, string> = { ignore: 'restricted', allow: 'allowed', deny: 'denied' };

/** What holds only on battery says so, once: the charger goes back with the record `battery` keeps. */
export const ON_BATTERY_SAID = 'the device reads as on battery until its battery is put back';
const ON_BATTERY_MS = 5_000;

/**
 * Until the power service reads the device on battery: it takes an unplug a moment after, and on a busy device battery
 * saver set before it was refused as on a charger, in 8 of 15 tries, where none was once it read on battery.
 */
export async function untilOnBattery(sh: (command: string) => Promise<string>) {
  const end = Date.now() + ON_BATTERY_MS;
  // grep reads it all: one that stops at the first line breaks dumpsys's pipe
  while (
    (await sh('dumpsys power | grep mIsPowered')).includes('mIsPowered=true') &&
    Date.now() < end
  )
    await sleep(100);
}

export const DOZE_ON = `the device stays in deep Doze until doze off, the screen on or not: its network, alarms and jobs wait as they do overnight; ${ON_BATTERY_SAID}`;

/** A switch as `set` takes it: `on`, `off`, or as `get` read it, its state of the moment after. */
const switchOf = (name: string, value: string) => {
  const v = /^(on|off)( \(now [^)]*\))?$/.exec(value)?.[1];
  if (!v) throw new DeviceError('INVALID_ARGUMENT', `${name}: on or off, not ${value}`);
  return v;
};

/**
 * Android's power states as a phone's user meets them overnight: deep Doze forced, Battery Saver, and an app's standby
 * bucket and background restriction. Doze, Battery Saver and a bucket hold only on battery: the caller tells the system
 * it is unplugged first, as `battery` `unplugged`, once that record is written down to put the charger back.
 */
export class AndroidPower {
  constructor(private readonly sh: Shell) {}

  /** On battery, its count since the last charge kept; refused where the build would reset that count instead. */
  async unplug(): Promise<undefined> {
    await keepCount(this.sh);
    await this.sh('dumpsys battery unplug');
    await untilOnBattery(this.sh);
    return undefined;
  }

  /** `on` while this tool forced it, with the deep state of the moment: Doze the device came to itself is `off (now IDLE)`. */
  async doze() {
    const [deep = '', forced] = (
      await this.sh('dumpsys deviceidle get deep; dumpsys deviceidle get force')
    )
      .split('\n')
      .map((l) => l.trim());
    return `${forced === 'true' ? 'on' : 'off'} (now ${deep})`;
  }

  async setDoze(value: string) {
    if (switchOf('doze', value) === 'off') {
      await this.sh('dumpsys deviceidle unforce');
      return undefined;
    }
    const said = (await this.sh('dumpsys deviceidle force-idle deep')).trim();
    if (!/forced in to deep idle/i.test(said))
      throw new DeviceError('UNSUPPORTED', `the device did not go into deep Doze: ${said}`);
    return DOZE_ON;
  }

  /**
   * As the system keeps it: `default (now off)` where it was never turned on, which leaves no sticky value. A sticky one
   * turns it on again at the next unplug, so `off` writes it off too.
   */
  async saver() {
    const [now = '', sticky] = (
      await this.sh('settings get global low_power; settings get global low_power_sticky')
    )
      .split('\n')
      .map((l) => l.trim());
    return now === '1' ? 'on' : sticky === 'null' ? 'default (now off)' : 'off';
  }

  /** On only on battery: on a charger the system leaves it off, as seen on an emulator. */
  async setSaver(value: string): Promise<string | undefined> {
    const unset = value === 'default (now off)';
    if (!unset && switchOf('battery_saver', value) === 'on') {
      await this.sh('cmd power set-mode 1');
      return ON_BATTERY_SAID;
    }
    await this.sh(
      `cmd power set-mode 0; settings ${unset ? 'delete global low_power_sticky' : 'put global low_power_sticky 0'}`,
    );
    return undefined;
  }

  async bucket(app: string | undefined) {
    const n = (await this.sh(`am get-standby-bucket ${assertPkg(must(app, 'an app'))}`)).trim();
    return BUCKETS[n] ?? n;
  }

  async setBucket(value: string, app: string | undefined) {
    const pkg = assertPkg(must(app, 'an app'));
    if (!SETTABLE.includes(value))
      throw new DeviceError(
        'INVALID_ARGUMENT',
        `standby_bucket: ${SETTABLE.join(', ')}, not ${value}`,
      );
    const now = await this.bucket(pkg);
    if (!SETTABLE.includes(now))
      throw new DeviceError('UNSUPPORTED', `${pkg} is ${now}: the system keeps it out of buckets`);
    await this.sh(`am set-standby-bucket ${pkg} ${value}`);
    return ON_BATTERY_SAID;
  }

  /** `default (now allowed)` where neither a person nor this tool set it. */
  async background(app: string | undefined) {
    const pkg = assertPkg(must(app, 'an app'));
    const out = await this.sh(`cmd appops get ${pkg} ${RUN_ANY}`);
    // the op put back to its default reads `default`, where one never set reads no operations
    const mode = new RegExp(`^${RUN_ANY}: (\\w+)`, 'm').exec(out)?.[1];
    if (mode && mode !== 'default') return MODES[mode] ?? mode;
    const by = /^Default mode: (\w+)/m.exec(out)?.[1] ?? 'allow';
    return `default (now ${MODES[by] ?? by})`;
  }

  async setBackground(value: string, app: string | undefined) {
    const pkg = assertPkg(must(app, 'an app'));
    const mode = value.startsWith('default')
      ? 'default'
      : Object.entries(MODES).find(([, named]) => named === value)?.[0];
    if (!mode)
      throw new DeviceError(
        'INVALID_ARGUMENT',
        `background: restricted, allowed or default, not ${value}`,
      );
    await this.sh(`cmd appops set ${pkg} ${RUN_ANY} ${mode}`);
    return undefined;
  }
}
