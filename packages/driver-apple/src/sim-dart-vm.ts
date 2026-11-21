import {
  DartVm,
  noVmService,
  run,
  vmAddressIn,
  type DartVmReach,
  type VmAddress,
} from '@appdyno/core';
import { localTime } from './logs.js';
import { assertUdid, type Simctl } from './simctl.js';

/** How long after its process starts an app's VM service has logged its address, at most: the window the log is read in. */
const LOGGED_WITHIN_MS = 300_000;

/** Each process's address once read, by simulator and pid. */
const seen = new Map<string, VmAddress>();

/** `ps`'s elapsed time, `[[dd-]hh:]mm:ss`, in seconds. */
export function elapsedSeconds(etime: string) {
  const [, d = '0', h = '0', m = '0', s = '0'] =
    /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/.exec(etime.trim()) ?? [];
  return ((Number(d) * 24 + Number(h)) * 60 + Number(m)) * 60 + Number(s);
}

/**
 * A Flutter app's Dart VM service on a simulator: the app is a process of this Mac, so its port is on this Mac's
 * loopback, and its address is in the line the app logged as its process started, read from the simulator's log in the
 * minutes after that.
 */
export function simDartVm(simctl: Simctl, udid: string): DartVmReach {
  return async (app, f) => {
    const pid = await simctl.pid(udid, app);
    const key = `${udid}/${String(pid)}`;
    let at = seen.get(key);
    if (!at) {
      const { stdout } = await run('/bin/ps', ['-o', 'etime=', '-p', String(pid)]);
      const started = Date.now() - elapsedSeconds(stdout) * 1000;
      const log = await simctl.exec([
        'spawn',
        assertUdid(udid),
        'log',
        'show',
        '--style',
        'compact',
        '--start',
        localTime(started - 2_000),
        '--end',
        localTime(started + LOGGED_WITHIN_MS),
        '--predicate',
        `processID == ${String(pid)} AND eventMessage CONTAINS "Dart VM service is listening"`,
      ]);
      at = vmAddressIn(log);
      // a simulator runs a debug build alone: one that logged none is not Flutter's, or its line has gone
      if (!at) throw noVmService(app, true);
      seen.set(key, at);
    }
    return f(DartVm.at(at));
  };
}
