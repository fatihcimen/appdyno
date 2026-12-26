import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { BlockList, isIP, type LookupFunction } from 'node:net';

/** The loopback and the unspecified address, each way an address can be written: IPv4 mapped into IPv6 too. */
const OWN = new BlockList();
OWN.addSubnet('127.0.0.0', 8, 'ipv4');
OWN.addSubnet('0.0.0.0', 8, 'ipv4');
OWN.addAddress('::1', 'ipv6');
OWN.addAddress('::', 'ipv6');

/** A socket's address as it names a device: an IPv4 one as IPv4, where IPv6 writes it mapped; nothing that is no address. */
export const plainAddress = (at: string | undefined) => {
  const plain = (at ?? '').replace(/^::ffff:(?=[\d.]+$)/i, '');
  return isIP(plain) ? plain : undefined;
};

/** Whether a connection comes from `client`, an IPv4 address also as IPv6 writes it mapped. */
export function onlyFrom(client: string) {
  const one = new BlockList();
  one.addAddress(client, isIP(client) === 6 ? 'ipv6' : 'ipv4');
  return (s: { remoteAddress?: string | undefined }) => {
    const at = plainAddress(s.remoteAddress);
    return !!at && one.check(at, isIP(at) === 6 ? 'ipv6' : 'ipv4');
  };
}

/** An address that names whoever asks: on the Mac the proxy would take it for the Mac's own. */
export const isLoopback = (host: string) => {
  const h = host.replace(/^\[(.*)\]$/, '$1');
  const family = isIP(h);
  return family === 0
    ? /^(.*\.)?localhost\.?$/i.test(h)
    : OWN.check(h, family === 6 ? 'ipv6' : 'ipv4');
};

/** The name a TLS connection asks its server for: none for an address, which is no name, and which Node refuses there. */
export const serverName = (host: string) => (isIP(host) ? '' : host);

/** The emulator's own name for the Mac's loopback, which an app on it reaches with no proxy too. */
export const EMULATOR_HOST = '10.0.2.2';

/** Where a request of a device's app is dialled from this Mac: an emulator's name for the Mac's loopback is none here. */
export const fromMac = (host: string, emulator: boolean) =>
  emulator && host === EMULATOR_HOST ? '127.0.0.1' : host;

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
