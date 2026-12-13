import { describe, it } from 'vitest';
import { SWEEP_MS, sweepSeeded } from './fault-sweep.js';
import { serial } from './net-probe-android.js';

/**
 * A run's network from files, by the built command line, on the fixture on an emulator (APPDYNO_ANDROID_SERIAL), as the
 * simulator's suite runs it: `--faults` finds the crash seeded on the fixture's own screen for it, and none where the
 * screen says what failed. The fixture's requests reach this Mac's server through appdyno's proxy, by the emulator's
 * own address for this Mac.
 */
// a phone has no 10.0.2.2 of this Mac's
describe.skipIf(!serial.startsWith('emulator-'))(
  "a run's network from files, on an emulator",
  () => {
    it(
      'sweeps faults through the seeded screen: the promo’s crash found, the list’s handled ones not flagged',
      () => sweepSeeded(serial, '10.0.2.2'),
      SWEEP_MS,
    );
  },
);
