import type { Adb } from './adb.js';

/** The port of a proxy on this Mac by its loopback address, which a device reaches by its own port led here. */
export const loopbackPort = (proxy: string) => /^(127\.0\.0\.1|localhost):(\d+)$/.exec(proxy)?.[2];

/** Leads the device's own `port` to this Mac's, until the connection by which it was asked ends. */
export const leadPort = (adb: Adb, serial: string, port: string | number) =>
  adb.run(['-s', serial, 'reverse', `tcp:${port}`, `tcp:${port}`]);

/** Takes it back; one that is gone already, or whose device is, is no failure. */
export const unleadPort = (adb: Adb, serial: string, port: string | number) =>
  adb.run(['-s', serial, 'reverse', '--remove', `tcp:${port}`]).catch(() => undefined);

/**
 * Leads `port` here again where the connection that held it was lost, as adb drops each led port with its transport: a
 * cable pulled and put back leaves the app asking a port nobody hears. What that did, for the answer; none where it
 * leads here still, or the device cannot be asked.
 */
export async function leadAgain(adb: Adb, serial: string, port: string | number) {
  try {
    const listed = await adb.run(['-s', serial, 'reverse', '--list'], 10_000);
    if (listed.split(/\r?\n/).some((line) => line.trim().endsWith(` tcp:${port} tcp:${port}`)))
      return undefined;
    await leadPort(adb, serial, port);
  } catch {
    return undefined;
  }
  return "the device lost its way to appdyno's proxy, as a cable pulled takes it: what the app asked for meanwhile failed, and from now on goes through again";
}
