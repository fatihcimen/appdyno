import { BlockList, isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';
import { run } from '@appdyno/core';

/** The IPv4 addresses of a Mac's a phone could reach: no loopback, no link-local, no point-to-point one, as a VPN's. */
const reachable = (of: ReturnType<typeof networkInterfaces>) =>
  Object.entries(of).flatMap(([name, list]) =>
    (list ?? [])
      .filter(
        (a) =>
          a.family === 'IPv4' &&
          !a.internal &&
          !a.address.startsWith('169.254.') &&
          a.netmask !== '255.255.255.255',
      )
      .map((a) => ({ name, address: a.address })),
  );

/**
 * This Mac's IPv4 addresses a phone on its network can reach, the one of the interface the default route goes by
 * first: no loopback, no link-local address, and no point-to-point one, as a VPN's.
 */
export async function lanAddresses() {
  const route = await run('route', ['-n', 'get', 'default'], { timeout: 5_000 }).catch(() => ({
    stdout: '',
  }));
  const by = /interface: (\S+)/.exec(route.stdout)?.[1];
  return reachable(networkInterfaces())
    .sort((a, b) => Number(b.name === by) - Number(a.name === by))
    .map((a) => a.address);
}

/** This Mac's address on the network a phone is on, as the phone's own address and mask there tell it. */
export function onNetworkOf(phone: string, mask: string, of = networkInterfaces()) {
  if (!isIPv4(phone) || !isIPv4(mask)) return undefined;
  const bits = mask.split('.').map((part) => Number(part).toString(2).padStart(8, '0'));
  const theirs = new BlockList();
  theirs.addSubnet(phone, bits.join('').replace(/0+$/, '').length, 'ipv4');
  return reachable(of).find((a) => theirs.check(a.address, 'ipv4'))?.address;
}
