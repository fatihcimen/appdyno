import type { ListedDevice, Need, UsbPhone } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { cableSerial } from './adb.js';
import type { AdbDevice } from './adb-wire.js';

/** The Android phones on this Mac's cables, whatever they allow. */
export type OnCable = () => Promise<UsbPhone[]>;

/** What keeps adb from a phone on the cable, which is its state in the list too. */
const SILENT = new Set<string | undefined>(['debugging-off', 'no-adb'] satisfies Need[]);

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
 * The phones on the cable that adb does not list, each with why: with no adb on this Mac every one, else one whose USB
 * debugging is off. One that shows its debugging part is about to be listed, and is left out until then.
 */
export async function unheardPhones(
  onCable: OnCable,
  heard: AdbDevice[] | undefined,
): Promise<ListedDevice[]> {
  const known = new Set(heard?.flatMap((d) => [d.serial, cableSerial(d.serial)]));
  return (await onCable()).flatMap(({ maker, name, serial, adb }) =>
    maker === 'apple' || !serial || known.has(serial) || (heard && adb)
      ? []
      : [
          {
            serial,
            state: heard ? 'debugging-off' : 'no-adb',
            ready: false,
            ...(name && { model: name }),
            link: 'USB' as const,
          },
        ],
  );
}
