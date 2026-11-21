import { sleep } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';

type Shell = (command: string) => Promise<string>;

/** How long demo mode has to read off after its exit: under a second on an emulator. */
const LEAVES_MS = 5_000;
const READ_AGAIN_MS = 200;

/** What SystemUI's demo mode takes, each a broadcast of its own. */
const DEMO = 'am broadcast -a com.android.systemui.demo -e command';
const ALLOWED = 'sysui_demo_allowed';
/** Where demo mode reads as on: SystemUI's own dump, as the setting of the tuner's switch stays 0 when a broadcast enters it. */
const IN_DEMO = 'dumpsys activity service com.android.systemui | grep -m1 isInDemoMode=';

/** A full battery not charging, full Wi-Fi and mobile bars, no notification icons and no status icons beside them. */
const CLEAN = [
  'battery -e level 100 -e plugged false',
  'network -e wifi show -e level 4 -e fully true',
  'network -e mobile show -e datatype none -e level 4 -e fully true',
  'notifications -e visible false',
  'status -e volume hide -e bluetooth hide -e location hide -e alarm hide -e zen hide -e mute hide -e speakerphone hide',
];

export const DRAWN_ONLY =
  'only the status bar is drawn so: the app still reads the real battery, network and time';

/**
 * A status bar that holds still for a screenshot, by SystemUI's demo mode: a clock fixed at 9:41 or the time given, a
 * full battery, full bars and nothing else. `off` leaves demo mode; the setting that allows it goes back as it was with
 * the rest, at restore.
 */
export class AndroidStatusBar {
  constructor(private readonly sh: Shell) {}

  /** `on`, or `off` with the setting that allows demo mode beside it, `off (allowed 0)`, `unset` where it has none. */
  async get() {
    const demo = /isInDemoMode=(\w+)/.exec(await this.sh(IN_DEMO))?.[1];
    if (!demo) throw new DeviceError('UNSUPPORTED', "this device's SystemUI has no demo mode");
    if (demo === 'true') return 'on';
    const allowed = (await this.sh(`settings get global ${ALLOWED}`)).trim();
    return `off (allowed ${allowed === 'null' ? 'unset' : allowed})`;
  }

  /**
   * Out of demo mode, and the setting that allows it as `allowed` says, else as it was. SystemUI takes an exit only while
   * demo mode is allowed, and a moment after the broadcast: one sent with the setting turned off right after stayed in
   * demo mode on an emulator, so the setting goes back once demo mode reads off.
   */
  private async leave(allowed: string | undefined) {
    const was = (await this.sh(`settings get global ${ALLOWED}`)).trim();
    const back = allowed ?? (was === 'null' ? 'unset' : was);
    await this.sh(`settings put global ${ALLOWED} 1; ${DEMO} exit`);
    const end = Date.now() + LEAVES_MS;
    while ((await this.get()) === 'on' && Date.now() < end) await sleep(READ_AGAIN_MS);
    await this.sh(
      back === 'unset'
        ? `settings delete global ${ALLOWED}`
        : `settings put global ${ALLOWED} ${back}`,
    );
  }

  async set(value: string) {
    const off = /^off(?: \(allowed (\w+)\))?$/.exec(value);
    if (off) {
      // a plain off leaves the setting as it is, for its put back, which knows what it was before
      await this.leave(off[1]);
      return undefined;
    }
    const time = value === 'on' ? '09:41' : /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value)?.[0];
    if (!time)
      throw new DeviceError(
        'INVALID_ARGUMENT',
        `status_bar: on (9:41), a time as 12:00, or off, not ${value}`,
      );
    // the clock it shows is read nowhere, so a second time would read as no change
    if ((await this.get()) === 'on')
      throw new DeviceError(
        'INVALID_ARGUMENT',
        'status_bar is on already, at a time the device does not tell back: set it off first',
      );
    const hhmm = time.replace(':', '').padStart(4, '0');
    await this.sh(
      [
        `settings put global ${ALLOWED} 1`,
        `${DEMO} enter`,
        `${DEMO} clock -e hhmm ${hhmm}`,
        ...CLEAN.map((c) => `${DEMO} ${c}`),
      ].join('; '),
    );
    return DRAWN_ONLY;
  }
}
