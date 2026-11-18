import type { Adb } from './adb.js';
import { AndroidEmulators } from './emulators.js';

/** This Mac's AVDs, and for appdyno's pool, instances of one that keep nothing. */
export class PoolEmulators extends AndroidEmulators {
  constructor(private readonly bus: Adb) {
    super(bus);
  }

  /**
   * A read-only instance of the AVD `from`, running, on a port of its own: several run from one AVD at once, and what
   * each changes is gone at its exit, so a lane starts from the AVD as it was. Its serial, which `boot` takes as it is.
   */
  copy(from: string) {
    return new AndroidEmulators(this.bus, ['-read-only']).boot(from);
  }
}
