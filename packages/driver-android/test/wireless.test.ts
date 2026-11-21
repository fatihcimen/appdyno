import { describe, expect, it } from 'vitest';
import type { Adb } from '../src/adb.js';
import { mdnsServices, serverStatus, wirelessCheck } from '../src/wireless.js';

/** `adb server-status` of adb 37.0.1 on a Mac, as it printed it, its paths left out. */
const STATUS_37 = `usb_backend: NATIVE
mdns_backend: LIBADBMDNS
version: "37.0.1"
build: "15733141"
os: "Darwin 25.6.0 (arm64)"
trace_level: ""
burst_mode: false
mdns_enabled: true
`;
/** `adb mdns services` with nothing on the network, as adb 37.0.1 printed it. */
const NONE = 'List of discovered mdns services\n';
/** The same with two phones, in the shape adb's documentation gives: a name, its service and its address, by tabs. */
const TWO = `${NONE}adb-R5CW00EXAMPLE-QkKOfm\t_adb-tls-connect._tcp\t192.168.1.5:37155
adb-7A1B00EXAMPLE-x9Ab12\t_adb-tls-pairing._tcp\t192.168.1.9:41233
`;

/** An adb whose binary answers each command as recorded; any other fails, as an older adb does. */
const adbSaying = (said: Record<string, string>) =>
  ({
    run: (args: string[]) => {
      const out = said[args.join(' ')];
      return out === undefined
        ? Promise.reject(new Error('unknown command'))
        : Promise.resolve(out);
    },
  }) as unknown as Adb;

describe("adb over Wi-Fi, as this Mac's adb has it", () => {
  it('reads adb 37 with mDNS on and nothing on the network', async () => {
    const check = await wirelessCheck(
      adbSaying({ 'server-status': STATUS_37, 'mdns services': NONE }),
      [],
    );
    expect(check).toEqual({
      name: 'adb wireless',
      ok: true,
      detail:
        'adb 37.0.1, mDNS on (LIBADBMDNS); no phone on this network offers wireless debugging',
    });
  });

  it('names a paired phone not connected, with the connect a person runs, and one that offers a code', async () => {
    const check = await wirelessCheck(
      adbSaying({ 'server-status': STATUS_37, 'mdns services': TWO }),
      ['emulator-5554'],
    );
    expect(check.detail).toBe(
      'adb 37.0.1, mDNS on (LIBADBMDNS); adb-R5CW00EXAMPLE-QkKOfm at 192.168.1.5:37155 is paired and not connected, and joins by itself on a trusted network from Android 17; adb-7A1B00EXAMPLE-x9Ab12 at 192.168.1.9:41233 offers a pairing code',
    );
    expect(check.fix).toBe('adb connect 192.168.1.5:37155');
  });

  it('a phone joined by its name or its address is no phone to connect', async () => {
    for (const serial of ['adb-R5CW00EXAMPLE-QkKOfm._adb-tls-connect._tcp', '192.168.1.5:37155']) {
      const check = await wirelessCheck(
        adbSaying({ 'server-status': STATUS_37, 'mdns services': TWO }),
        [serial],
      );
      expect(check.detail).not.toContain('not connected');
      expect(check.fix).toBeUndefined();
    }
  });

  it('warns where adb looks for no phone, and says a restart ends every connection', async () => {
    const check = await wirelessCheck(
      adbSaying({
        'server-status': STATUS_37.replace('mdns_enabled: true', 'mdns_enabled: false'),
      }),
      [],
    );
    expect(check).toMatchObject({ ok: true, warn: true });
    expect(check.fix).toContain('adb kill-server ends every device connection');
  });

  it('an adb with no server-status is no failure: it says what Wi-Fi 2.0 needs', async () => {
    const check = await wirelessCheck(adbSaying({}), []);
    expect(check.ok).toBe(true);
    expect(check.detail).toContain('from adb 37 and Android 17');
  });

  it('parses each line it knows, and leaves the rest', () => {
    expect(serverStatus(STATUS_37)).toMatchObject({ version: '37.0.1', mdns_enabled: 'true' });
    expect(mdnsServices(TWO).map((s) => s.service)).toEqual([
      '_adb-tls-connect._tcp',
      '_adb-tls-pairing._tcp',
    ]);
    expect(mdnsServices(NONE)).toEqual([]);
  });
});
