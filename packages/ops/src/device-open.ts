import { reportProgress, type Device } from '@appdyno/core';
import type { Session } from './session.js';

/**
 * Whether a launch of `app` finds it running with a screen to come back to; unknown: undefined. Where the device tells
 * no screens, or fails to, the running app is taken for one with a screen.
 */
async function comesBack(device: Device, app: string): Promise<boolean | undefined> {
  const ran = await device.appRunning(app).catch(() => undefined);
  if (!ran) return ran;
  return (await device.hasScreen?.(app).catch(() => undefined)) ?? true;
}

/**
 * A device's driver object on its way to a session: warmed before the session opens, which then takes the same one,
 * and opened with a first call's launch begun alongside.
 */
export class DeviceOpener {
  /** Driver objects warmed before their session opened: it takes the same one. */
  private readonly warmed = new Map<string, Device>();

  /** Whether the app of a first call's launch ran before that launch began alongside its device's start. */
  private firstLaunch: { serial: string; app: string; ran: boolean | undefined } | undefined;

  constructor(
    /** A device's driver object, cold, or a refusal. */
    private readonly deviceFor: (serial: string) => Device,
  ) {}

  /** Starts what a first call on `serial` needs, once; a device no driver takes is left for its call to refuse. */
  warm(serial: string, app: string | undefined) {
    if (this.warmed.has(serial)) return;
    try {
      const device = this.deviceFor(serial);
      this.warmed.set(serial, device);
      device.warm?.(app);
    } catch {
      // no driver takes it: its first call says so
    }
  }

  async open(serial: string, launching: string | undefined, app?: string): Promise<Device> {
    const device = this.warmed.get(serial) ?? this.deviceFor(serial);
    this.warmed.delete(serial);
    device.warm?.(app);
    reportProgress(`connecting to ${serial}`);
    if (launching) {
      // the launch alongside would hide whether the app ran before it, which the launch's answer says
      this.firstLaunch = {
        serial,
        app: launching,
        ran: await comesBack(device, launching),
      };
      device.launchAlongside(launching);
    }
    await device.open();
    return device;
  }

  /** Whether `app` runs with a screen to come back to before a launch of it, asked before the launch that began alongside a start; unknown: undefined. */
  ranBeforeLaunch(s: Session, app: string): Promise<boolean | undefined> {
    const first = this.firstLaunch;
    this.firstLaunch = undefined;
    if (first?.serial === s.device.serial && first.app === app) return Promise.resolve(first.ran);
    return comesBack(s.device, app);
  }

  /** Its device is going away: a driver object warmed for it closes. */
  drop(serial: string) {
    this.warmed.get(serial)?.close(true);
    this.warmed.delete(serial);
  }

  close() {
    for (const device of this.warmed.values()) device.close(true);
  }
}
