import { openDevice } from 'appdyno/device';
import { test as base } from 'vitest';

/** The app the tests drive. */
export const APP = 'dev.appdyno.fixture';

/** The device they drive it on, by the serial `appdyno devices` lists: named, as others may be attached. */
export function serial() {
  const named = process.env.APPDYNO_DEVICE;
  if (!named) throw new Error('APPDYNO_DEVICE names the device, by a serial appdyno devices lists');
  return named;
}

/**
 * `device`: opened once for a file and let go at its end. On an emulator or a simulator the app's data is cleared
 * first, so that each file begins from the app's first start.
 */
export const test = base.extend('device', { scope: 'file' }, async ({}, { onCleanup }) => {
  const device = await openDevice(serial(), { app: APP });
  onCleanup(() => device.close());
  if (device.virtual) await device.clearData(APP);
  await device.launch(APP);
  return device;
});
