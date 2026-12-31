import { sleep, type ListedDevice, type Need, type UsbPhone } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { cableSerial, type Adb } from './adb.js';
import type { AdbDevice } from './adb-wire.js';

/** The Android phones on this Mac's cables, whatever they allow. */
export type OnCable = () => Promise<UsbPhone[]>;

/** adb lists a phone within about a second of its cable, or of its own start: until then its silence says nothing. */
const LISTED_IN_MS = 2_000;
const LOOK_MS = 250;

/** What keeps adb from a phone on the cable, which is its state in the list too. */
const SILENT = new Set<string | undefined>([
  'debugging-off',
  'adb-silent',
  'no-adb',
] satisfies Need[]);

/** The need of a phone that only the cable tells of, by its state. */
export const silentNeed = (state: string | undefined): Need | undefined =>
  SILENT.has(state) ? (state as Need) : undefined;

/** adb's list, or none where this Mac has no adb; any other failure of it is said. */
export const heardBy = (devices: Promise<AdbDevice[]>): Promise<AdbDevice[] | undefined> =>
  devices.catch((e: unknown) => {
    if (e instanceof DeviceError && e.code === 'UNSUPPORTED') return undefined;
    throw e;
  });

/**
 * The phones on the cable that adb does not list, each with why: no adb on this Mac, its USB debugging off, or on and
 * adb still silent about it.
 */
export async function unheardPhones(
  onCable: OnCable,
  heard: AdbDevice[] | undefined,
): Promise<ListedDevice[]> {
  const known = new Set(heard?.flatMap((d) => [d.serial, cableSerial(d.serial)]));
  return (await onCable()).flatMap(({ maker, name, serial, adb }) =>
    maker === 'apple' || !serial || known.has(serial)
      ? []
      : [
          {
            serial,
            state: heard ? (adb ? 'adb-silent' : 'debugging-off') : 'no-adb',
            ready: false,
            ...(name && { model: name }),
            link: 'USB' as const,
          },
        ],
  );
}

/**
 * What adb lists, and the phones on the cable that it does not. One whose USB debugging is on is waited for once, as
 * adb is about to list it: `waited` holds those that had their time, for as long as they stay so.
 */
export async function everyPhone(adb: Pick<Adb, 'devices'>, onCable: OnCable, waited: Set<string>) {
  const end = Date.now() + LISTED_IN_MS;
  for (;;) {
    const heard = await heardBy(adb.devices());
    const silent = await unheardPhones(onCable, heard);
    const due = silent.filter((d) => d.state === 'adb-silent' && !waited.has(d.serial));
    if (due.length && Date.now() < end) {
      await sleep(LOOK_MS);
      continue;
    }
    for (const serial of waited)
      if (!silent.some((d) => d.serial === serial)) waited.delete(serial);
    for (const { serial } of due) waited.add(serial);
    return { heard, silent };
  }
}
