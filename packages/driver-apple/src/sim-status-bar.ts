import { DeviceError } from '@appdyno/protocol';
import type { Simctl } from './simctl.js';

/** What `status_bar` takes: `on` is 9:41, the time Apple's own screenshots show; a time of its own as HH:MM; `off`. */
const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/;

/** Full Wi-Fi and signal, a carrier and a full battery that charges no more: what a screenshot for a store shows. */
const CLEAN = [
  '--dataNetwork',
  'wifi',
  '--wifiMode',
  'active',
  '--wifiBars',
  '3',
  '--cellularMode',
  'active',
  '--cellularBars',
  '4',
  '--operatorName',
  'Carrier',
  '--batteryState',
  'charged',
  '--batteryLevel',
  '100',
];

/** By simctl's own words, "All overrides are cosmetic": what an app reads of the network and the battery is the Mac's. */
export const DRAWN = "drawn only: the time, network and battery an app reads are still the Mac's";

/** The time `on` draws, the one Apple's own screenshots show. */
const CLEAN_TIME = '9:41';

/**
 * A simulator's status bar: `off` while it draws the device's, the list under simctl's heading being empty then, `on`
 * while simctl draws the clean one over it, and the time drawn where that is another, as `set` takes it: one set over
 * the clean bar reads as changed, and is put back as it was.
 */
export async function statusBar(simctl: Simctl, udid: string) {
  const listed = await simctl.exec(['status_bar', udid, 'list']);
  const under = listed.split(/^=+$/m)[1] ?? '';
  if (!under.trim()) return 'off';
  const time = /^Time: 0?(\d{1,2}:\d\d)\s*$/m.exec(under)?.[1];
  return time === undefined || time === CLEAN_TIME ? 'on' : time.padStart(5, '0');
}

export async function setStatusBar(simctl: Simctl, udid: string, value: string) {
  if (value === 'off') {
    await simctl.exec(['status_bar', udid, 'clear']);
    return undefined;
  }
  const time = value === 'on' ? CLEAN_TIME : TIME.test(value) ? value : undefined;
  if (!time)
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `status_bar: on (9:41), a time as HH:MM, or off, not ${value}`,
    );
  await simctl.exec(['status_bar', udid, 'override', '--time', time, ...CLEAN]);
  return DRAWN;
}
