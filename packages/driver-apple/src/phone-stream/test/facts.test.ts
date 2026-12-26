import { describe, expect, it } from 'vitest';
import { factsOf } from '../facts.js';

/** Lockdown's battery and disk domains, as an iPhone on iOS 27.2 gave them, cut to what is read. */
const BATTERY = { BatteryCurrentCapacity: 100, BatteryIsCharging: false, ExternalConnected: true };
const DISK = { AmountDataAvailable: 206_391_275_520, TotalDataCapacity: 233_926_885_376 };

describe("a phone's facts by lockdown", () => {
  it('are its battery in percent, whether it charges, and the space free', () => {
    expect(factsOf(BATTERY, DISK)).toEqual({
      battery: { level: 100, charging: false },
      freeBytes: 206_391_275_520,
    });
  });

  it('leave out what a domain does not give', () => {
    expect(factsOf(undefined, { TotalDataCapacity: 1 })).toEqual({});
    expect(factsOf({ BatteryIsCharging: true }, undefined)).toEqual({});
  });
});
