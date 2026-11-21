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

/**
 * A simulator's status bar, `on` while simctl draws one of its own over it and `off` while it draws the device's: the
 * list under simctl's heading is empty where nothing is drawn over.
 */
export async function statusBar(simctl: Simctl, udid: string) {
  const listed = await simctl.exec(['status_bar', udid, 'list']);
  const under = listed.split(/^=+$/m)[1] ?? '';
  return under.trim() ? 'on' : 'off';
}

export async function setStatusBar(simctl: Simctl, udid: string, value: string) {
  if (value === 'off') {
    await simctl.exec(['status_bar', udid, 'clear']);
    return undefined;
  }
  const time = value === 'on' ? '9:41' : TIME.test(value) ? value : undefined;
  if (!time)
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `status_bar: on (9:41), a time as HH:MM, or off, not ${value}`,
    );
  await simctl.exec(['status_bar', udid, 'override', '--time', time, ...CLEAN]);
  return DRAWN;
}
