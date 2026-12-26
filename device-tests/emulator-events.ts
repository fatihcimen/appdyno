import { expect } from 'vitest';
import type { Adb } from '../packages/driver-android/src/index.js';

/**
 * Takes away what a suite brought into an emulator by its console, failed or not: the SMS from `sms`, the calls from
 * `calls`, and the notifications of them; then checks none of either is left. A run's SMS and missed call each, piled up
 * on a long-lived emulator, starved its System UI, and the heads-up banner it showed on restart took another suite's
 * touch.
 */
export async function takeAwayEvents(
  adb: Adb,
  serial: string,
  { sms, calls }: { sms: string; calls: string },
) {
  const sh = (command: string) => adb.exec(serial, command).catch((e: unknown) => String(e));
  // the shell writes the SMS store only where its app op says so, which is put back: "No operations." where none was
  // set, which `default` puts back, and not the default mode it names
  const was = /WRITE_SMS: (\w+)/.exec(await sh('appops get com.android.shell WRITE_SMS'))?.[1];
  await sh('appops set com.android.shell WRITE_SMS allow');
  await sh(`content delete --uri content://sms --where "address='${sms}'"`);
  await sh(`appops set com.android.shell WRITE_SMS ${was ?? 'default'}`);
  await sh(`content delete --uri content://call_log/calls --where "number='${calls}'"`);
  // a stopped app's notifications go with it
  await sh(
    'am force-stop com.google.android.apps.messaging; am force-stop com.google.android.dialer',
  );
  // a query that failed says neither
  const rows = async (uri: string, column: string) => {
    const said = await sh(`content query --uri ${uri} --projection ${column}`);
    expect(said).toMatch(/^Row: |No result found/m);
    return said;
  };
  expect(await rows('content://sms', 'address')).not.toContain(`address=${sms}`);
  expect(await rows('content://call_log/calls', 'number')).not.toContain(`number=${calls}`);
}
