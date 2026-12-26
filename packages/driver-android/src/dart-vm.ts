import { DartVm, noVmService, vmAddressIn, type DartVmReach, type VmAddress } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { assertPkg, shq, type Adb } from './adb.js';

/** Each process's address once read, by device and pid: the line that named it goes as the log fills. */
const seen = new Map<string, VmAddress>();

/**
 * A Flutter app's Dart VM service on an Android device: its address from the line the app logged as it started, its port
 * forwarded to this Mac for the call, and taken back after it.
 */
export function androidDartVm(adb: Adb, serial: string): DartVmReach {
  return async (app, f) => {
    const pkg = shq(assertPkg(app));
    const said = await adb.exec(
      serial,
      `pid=$(pidof ${pkg}); echo "pid=$pid"; [ -n "$pid" ] && logcat -d --pid=$pid -s flutter:I`,
    );
    const pid = /^pid=(\d*)/m.exec(said)?.[1];
    if (!pid) throw new DeviceError('APP_NOT_RUNNING', `${app} is not running`);
    const key = `${serial}/${pid}`;
    const at = vmAddressIn(said) ?? seen.get(key);
    if (!at) {
      // only a debuggable build lets run-as in, and says why not otherwise
      const runAs = await adb.exec(serial, `run-as ${pkg} true 2>&1`);
      throw noVmService(app, !runAs.includes('not debuggable'));
    }
    seen.set(key, at);
    const port = (
      await adb.run(['-s', serial, 'forward', 'tcp:0', `tcp:${String(at.port)}`], 15_000)
    ).trim();
    try {
      return await f(DartVm.at({ port: Number(port), code: at.code }));
    } finally {
      await adb
        .run(['-s', serial, 'forward', '--remove', `tcp:${port}`], 15_000)
        .catch(() => undefined);
    }
  };
}
