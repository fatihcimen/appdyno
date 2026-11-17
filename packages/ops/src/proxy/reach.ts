import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import type { LookupFunction } from 'node:net';

/** An address that names whoever asks: on the Mac the proxy would take it for the Mac's own. */
export const isLoopback = (host: string) =>
  /^(localhost|.*\.localhost|127(\.\d{1,3}){3}|::1|0\.0\.0\.0|::|::ffff:127(\.\d{1,3}){3})$/i.test(
    host.replace(/^\[(.*)\]$/, '$1'),
  );

/** The emulator's own name for the Mac's loopback, which an app on it reaches with no proxy too. */
export const EMULATOR_HOST = '10.0.2.2';

/**
 * Names looked up as the system does, but one that leads to this Mac's own loopback is not found: a device's app
 * means its own, and the proxy would hand it the Mac's local services.
 */
export function guardedLookup(base: typeof dnsLookup = dnsLookup): LookupFunction {
  return (host, options, done) =>
    base(host, options, (err, address: string | LookupAddress[], family?: number) => {
      const all = Array.isArray(address) ? address : [{ address, family: family ?? 4 }];
      if (!err && all.some((a) => isLoopback(a.address))) {
        const own = Object.assign(new Error(`${host} leads to this Mac's own address`), {
          code: 'ENOTFOUND',
        });
        done(own, address, family);
        return;
      }
      done(err, address, family);
    });
}
