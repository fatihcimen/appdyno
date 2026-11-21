import type { Check } from '@appdyno/core';
import type { Adb } from './adb.js';

/** The service a phone with wireless debugging on advertises once paired, and the one it offers a pairing code by. */
const CONNECT = '_adb-tls-connect._tcp';
const PAIRING = '_adb-tls-pairing._tcp';
/** The adb release of Wi-Fi 2.0, with which a paired phone on Android 17 joins by itself on a trusted network. */
const WIFI_2 = 37;
const NAME = 'adb wireless';

/** `adb server-status`'s lines, `key: value`, quotes off: what an older adb lacks is missing. */
export const serverStatus = (said: string): Record<string, string> =>
  Object.fromEntries(
    said.split('\n').flatMap((l): [string, string][] => {
      const m = /^(\w+): "?([^"]*)"?$/.exec(l.trim());
      return m?.[1] && m[2] !== undefined ? [[m[1], m[2]]] : [];
    }),
  );

/** What `adb mdns services` found on this network: each line a phone's name, its service and where it answers. */
export const mdnsServices = (said: string) =>
  said.split('\n').flatMap((l) => {
    const [name = '', service = '', at = ''] = l.trim().split(/\s+/);
    return service.startsWith('_adb') && at ? [{ name, service, at }] : [];
  });

/**
 * adb over Wi-Fi as this Mac's adb has it: its release, whether it looks for phones on the network (mDNS), and the phones
 * it finds there that are paired and not connected, or that offer a pairing code. It only reads: nothing is paired,
 * connected or restarted, as a restart of adb's server ends every device's connection.
 */
export async function wirelessCheck(adb: Adb, connected: readonly string[]): Promise<Check> {
  const status = serverStatus(await adb.run(['server-status'], 10_000).catch(() => ''));
  const version = status.version;
  if (!version)
    return {
      name: NAME,
      ok: true,
      detail: `this adb has no server-status: a phone paired for Wi-Fi joins by itself on a trusted network from adb ${WIFI_2} and Android 17`,
    };
  if (status.mdns_enabled !== 'true')
    return {
      name: NAME,
      ok: true,
      warn: true,
      detail: `adb ${version} does not look for phones on this network (mDNS off)`,
      fix: 'start adb with ADB_MDNS=1 once no one else uses it: adb kill-server ends every device connection',
    };
  const found = mdnsServices(await adb.run(['mdns', 'services'], 10_000).catch(() => ''));
  // a phone joined by its name is listed by it and its service, one joined by `adb connect` by its address
  const joined = (s: (typeof found)[number]) =>
    connected.includes(`${s.name}.${s.service}`) || connected.includes(s.at);
  const away = found.filter((s) => s.service === CONNECT && !joined(s));
  const pairing = found.filter((s) => s.service === PAIRING);
  const itself =
    Number(version.split('.')[0]) >= WIFI_2
      ? ', and joins by itself on a trusted network from Android 17'
      : '';
  return {
    name: NAME,
    ok: true,
    detail: [
      `adb ${version}, mDNS on (${status.mdns_backend ?? 'its own'})`,
      ...away.map((s) => `${s.name} at ${s.at} is paired and not connected${itself}`),
      ...pairing.map((s) => `${s.name} at ${s.at} offers a pairing code`),
      ...(away.length + pairing.length === 0
        ? [
            found.length > 0
              ? 'every phone it finds is connected'
              : 'no phone on this network offers wireless debugging',
          ]
        : []),
    ].join('; '),
    ...(away.length > 0 && { fix: `adb connect ${away.map((s) => s.at).join(', ')}` }),
  };
}
