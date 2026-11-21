import { endInBackground, type Backgrounds } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { addSimulatorMedia } from './sim-media.js';
import { assertBundle, type Simctl } from './simctl.js';

/** The notification a simulator's UIKit takes for a shake, as Simulator's own menu sends it. */
const SHAKE = 'com.apple.UIKit.SimulatorShake';

/**
 * The file each process of a simulator watches for memory pressure, by the name its environment gives it: one change of
 * its times is one warning to every process that runs there.
 */
const MEMORY_FILE = 'SIMULATOR_MEMORY_WARNINGS';

/** What a simulator's memory warning reaches. */
export const EVERY_APP = 'every app that runs on the simulator gets it, as from its own menu';

/** iOS warns of memory at one level: a level asked for is Android's, refused. */
export function noLevel(level: string | undefined) {
  if (level)
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `an iOS memory warning has no level: ${level} is one of Android's trim levels`,
    );
}

/** A simulator's memory warnings, shakes, photos and the end the system makes of an app in the background. */
export class SimulatorLifecycle {
  constructor(
    private readonly simctl: Simctl,
    private readonly udid: string,
    private readonly device: Backgrounds,
  ) {}

  private spawn = (...words: string[]) => this.simctl.exec(['spawn', this.udid, ...words]);

  async memoryWarning(app: string, level?: string) {
    noLevel(level);
    if (!(await this.device.appRunning(app)))
      throw new DeviceError(
        'APP_NOT_RUNNING',
        `${app} is not running: a memory warning reaches only an app that runs`,
      );
    const file = (
      await this.simctl.exec(['getenv', this.udid, MEMORY_FILE]).catch(() => '')
    ).trim();
    if (!file)
      throw new DeviceError(
        'UNSUPPORTED',
        `this simulator's runtime names no file for its memory warnings (${MEMORY_FILE})`,
      );
    // the simulator's own call writes the file from this Mac, and the first write of it by a process the Mac tracks adds
    // an attribute beside its times: two warnings on that call. The runtime's own truncate, inside it, changes the times
    // alone, one warning each call, the first too
    await this.spawn('truncate', '-s', '0', file).catch((e: unknown) => {
      throw new DeviceError(
        'UNSUPPORTED',
        `this simulator's runtime cannot change its memory warning file: ${(e as Error).message}`,
      );
    });
    return EVERY_APP;
  }

  async shake() {
    await this.spawn('notifyutil', '-p', SHAKE);
    return 'the app in front gets it';
  }

  endInBackground(app: string) {
    return endInBackground(this.device, app, async () => {
      // the process is this Mac's, found in the app's own folder of this simulator
      process.kill(await this.simctl.pid(this.udid, assertBundle(app)), 'SIGKILL');
    });
  }

  addMedia(files: string[]) {
    return addSimulatorMedia(this.simctl, this.udid, files);
  }
}
