import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { must, NEEDS, type UsbPhone } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { Adb } from '../src/adb.js';
import type { AdbDevice } from '../src/adb-wire.js';
import { androidChecks, androidNeed, androidProvider } from '../src/provider.js';

const withAdb = (devices: Adb['devices']) => androidProvider({ devices } as Adb);

describe('the devices of a Mac', () => {
  it('none when adb is not installed, so that an iOS setup still lists its own', async () => {
    const list = withAdb(() => {
      return Promise.reject(new DeviceError('UNSUPPORTED', 'adb could not be started'));
    }).list();
    await expect(list).resolves.toEqual([]);
  });

  it('a real failure of adb is still said', async () => {
    const list = withAdb(() => {
      return Promise.reject(new DeviceError('DEVICE_GONE', 'the adb server went away'));
    }).list();
    await expect(list).rejects.toThrow(/went away/);
  });

  it('a server that does not start is said in a sentence with what to do, its log left to doctor', async () => {
    // a stand-in adb that says what the real one did where its server could not listen
    const log = [
      '* daemon not running; starting now at tcp:5037',
      "ADB server didn't ACK",
      'Full server startup log: /tmp/adb.501.log',
      'could not install *smartsocket* listener: Operation not permitted',
      '* failed to start daemon',
    ];
    const bin = join(mkdtempSync(join(tmpdir(), 'appdyno-adb-')), 'adb');
    const lines = log.map((l) => `echo "${l}" >&2`).join('\n');
    writeFileSync(
      bin,
      `#!/bin/sh\n[ "$1" = version ] && echo 'Version 37' && exit 0\n${lines}\nexit 1\n`,
    );
    chmodSync(bin, 0o755);
    const port = await new Promise<number>((r) => {
      const s = createServer().listen(0, '127.0.0.1', () => {
        const at = (s.address() as { port: number }).port;
        s.close(() => r(at));
      });
    });
    const adb = new Adb({ bin, port });
    await expect(androidProvider(adb).list()).rejects.toMatchObject({
      message: "Android devices could not be listed: adb's server did not start",
      hint: 'run `adb start-server` in a terminal: it says why',
    });
    const check = (await androidChecks(adb)).find((c) => c.name === 'adb server');
    expect(check).toMatchObject({ ok: false, warn: true });
    expect(check?.detail).toContain('could not install *smartsocket* listener');
  });

  it('only a device adb calls `device` can be driven', async () => {
    const devices = await withAdb(() =>
      Promise.resolve([
        { serial: 'a', state: 'device', props: {} },
        { serial: 'b', state: 'unauthorized', props: {} },
      ]),
    ).list();
    expect(devices.map((d) => [d.serial, d.ready])).toEqual([
      ['a', true],
      ['b', false],
    ]);
  });

  it('a phone on the cable that adb does not list, with what keeps it: its USB debugging, or no adb here', async () => {
    const bus: UsbPhone[] = [
      { maker: 'xiaomi', name: 'REDMI 15C', serial: 'Y9DE' },
      // listed, by its cable and by the network: neither is said twice
      { maker: 'samsung', name: 'SM-S928B', serial: 'R58M' },
      { maker: 'samsung', name: 'SM-A525F', serial: 'R59N' },
      { maker: 'apple', name: 'iPhone', serial: '000081200123456789ABCDEF' },
      { maker: 'other', name: 'No serial' },
    ];
    const on = (devices: Adb['devices']) =>
      androidProvider({ devices } as Adb, { usb: () => Promise.resolve(bus) });
    const heard = on(() =>
      Promise.resolve([
        { serial: 'R58M', state: 'unauthorized', props: {} },
        { serial: 'adb-R59N-abcdef._adb-tls-connect._tcp', state: 'device', props: {} },
      ]),
    );
    const row = { serial: 'Y9DE', ready: false, model: 'REDMI 15C', link: 'USB' };
    const listed = await heard.list();
    expect(listed.slice(2)).toEqual([{ ...row, state: 'debugging-off' }]);
    expect(await heard.need?.(must(listed[2], 'the row'))).toBe('debugging-off');
    const none = on(() => Promise.reject(new DeviceError('UNSUPPORTED', 'no adb')));
    const rows = await none.list();
    expect(rows.map((d) => [d.serial, d.state, d.ready])).toEqual([
      ['Y9DE', 'no-adb', false],
      ['R58M', 'no-adb', false],
      ['R59N', 'no-adb', false],
    ]);
    expect(await none.need?.(must(rows[0], 'the row'))).toBe('no-adb');
  });

  it('a phone with USB debugging on that adb does not list: once adb had its time to, and at once from then on', async () => {
    const pixel: UsbPhone = { maker: 'google', name: 'Pixel 8', serial: 'PX8', adb: true };
    let bus = [pixel];
    let asked = 0;
    /** Which ask of adb's list has the phone, as a server just started lists none for a moment. */
    let from = 3;
    const adb = {
      devices: () =>
        Promise.resolve(++asked >= from ? [{ serial: 'PX8', state: 'device', props: {} }] : []),
    } as unknown as Adb;
    const on = androidProvider(adb, { usb: () => Promise.resolve(bus) });
    // adb lists it a moment later: that is its row, and nothing false is said before
    expect(await on.list()).toMatchObject([{ serial: 'PX8', state: 'device', ready: true }]);
    from = Infinity;
    const silent = {
      serial: 'PX8',
      state: 'adb-silent',
      ready: false,
      model: 'Pixel 8',
      link: 'USB',
    };
    const at = Date.now();
    expect(await on.list()).toEqual([silent]);
    expect(Date.now() - at).toBeGreaterThan(1_000);
    expect(await on.need?.(silent)).toBe('adb-silent');
    // it had its time: the list that a sidebar asks each 2 s waits no more for it
    asked = 0;
    expect(await on.list()).toEqual([silent]);
    expect(asked).toBe(1);
    // plugged in anew it has its time again
    bus = [];
    expect(await on.list()).toEqual([]);
    [bus, asked, from] = [[pixel], 0, 2];
    expect(await on.list()).toMatchObject([{ serial: 'PX8', state: 'device' }]);
  });

  it("doctor names a phone on the cable whose USB debugging is off, as a word of care and no failure of the Mac's", async () => {
    const bin = join(mkdtempSync(join(tmpdir(), 'appdyno-adb-')), 'adb');
    writeFileSync(bin, "#!/bin/sh\necho 'Android Debug Bridge version 1.0.41'\n");
    chmodSync(bin, 0o755);
    const adb = {
      bin,
      devices: () => Promise.resolve([]),
      run: () => Promise.resolve(''),
    } as unknown as Adb;
    const bus: UsbPhone[] = [{ maker: 'xiaomi', name: 'REDMI 15C', serial: 'Y9DE' }];
    const checks = await androidProvider(adb, { usb: () => Promise.resolve(bus) }).doctor?.();
    expect(checks?.find((c) => c.name === 'android Y9DE')).toEqual({
      name: 'android Y9DE',
      ok: false,
      warn: true,
      detail: 'REDMI 15C: USB debugging is off',
      fix: NEEDS['debugging-off'].fix,
    });
  });

  it('a phone by how it is joined, an emulator by no cable', async () => {
    const devices = await withAdb(() =>
      Promise.resolve<AdbDevice[]>([
        { serial: 'R58M', state: 'device', props: { usb: '1048576X' } },
        { serial: '192.168.1.5:5555', state: 'device', props: {} },
        { serial: 'emulator-5580', state: 'device', props: {} },
      ]),
    ).list();
    expect(devices.map((d) => [d.serial, d.link])).toEqual([
      ['R58M', 'USB'],
      ['192.168.1.5:5555', 'Wi-Fi'],
      ['emulator-5580', undefined],
    ]);
    // the port as adb names its path: a Mac's location id
    expect(devices.map((d) => d.port)).toEqual(['usb:1048576X', undefined, undefined]);
  });
});

describe('what blocks a listed device', () => {
  const need = (out: string, state = 'device') =>
    androidNeed({ exec: () => Promise.resolve(out) } as unknown as Adb, { serial: 'a', state });

  it('by adb alone when adb cannot reach it', async () => {
    expect(await need('', 'unauthorized')).toBe('not-trusted');
    expect(await need('', 'offline')).toBe('not-connected');
  });

  it('a lock only behind a credential', async () => {
    expect(await need('34\ndeviceLocked=1\n')).toBe('locked');
    expect(await need('34\ndeviceLocked=0\n')).toBeUndefined();
    // a maker's build that prints no such line blocks nothing
    expect(await need('34\n')).toBeUndefined();
  });

  it('an Android the agent does not run on', async () => {
    expect(await need('25\ndeviceLocked=0\n')).toBe('os-too-old');
  });
});

describe("the tools of a run's record", () => {
  it("names adb's own release, as adb version says it", async () => {
    const bin = join(mkdtempSync(join(tmpdir(), 'appdyno-adb-')), 'adb');
    writeFileSync(
      bin,
      "#!/bin/sh\nprintf 'Android Debug Bridge version 1.0.41\\nVersion 37.0.1-15733141\\nInstalled as /x/adb\\n'\n",
      { mode: 0o755 },
    );
    await expect(androidProvider(new Adb({ bin })).tools?.()).resolves.toEqual({
      adb: '37.0.1-15733141',
    });
  });
});
