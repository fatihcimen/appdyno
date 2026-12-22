import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { endWhatOutlives, server } from '../scripts/mcp-stdio.mjs';
import { Adb, androidProvider, KEPT_DIR, must } from './workspace.js';
import { opsOn, type Answer, type Call } from './helpers.js';
import { takeAwayEvents } from './emulator-events.js';

/**
 * An emulator's conditions as an app reads them, on the fixture's conditions screen (APPDYNO_ANDROID_SERIAL, an
 * emulator): a slow network that slows an app on Wi-Fi, which an emulator's console does not reach from 36.5, timed by
 * the app itself.
 */
const serial = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const EMULATOR = serial.startsWith('emulator-');
const APP = 'dev.appdyno.fixture';
/** What the app downloads: at the slow network's 29.6 kB/s about 7 s, on an emulator's Wi-Fi well under one. */
const BIG = 200_000;

const adb = (...args: string[]) =>
  execFileSync('adb', ['-s', serial, ...args], { encoding: 'utf8' });

/** The download cap, a setting the device keeps through a reboot: none, or the -1 or 0 a device may hold for none. */
const CAP = 'ingress_rate_limit_bytes_per_second';

/**
 * A server killed outright with the emulator's network slow and a place fixed, as a crash or a timeout ends one: the next
 * server, of another state folder as a run of the suites has, finds the device's own record of them, puts back the cap,
 * the place and the shell's right to mock a location the place turned on, says so, and leaves no record behind.
 */
describe.skipIf(!EMULATOR)('what a killed server left', () => {
  const cap = () => adb('shell', `settings get global ${CAP}`).trim();
  const mock = () =>
    /MOCK_LOCATION: (\w+)/.exec(
      adb('shell', 'appops get com.android.shell android:mock_location'),
    )?.[1] ?? 'default';
  const kept = (name: string) =>
    adb('shell', `cat ${KEPT_DIR}/${name}.json 2>/dev/null; true`).trim();
  const states: string[] = [];
  let held = '';
  let heldMock = '';
  /** A server of a state folder of its own, as a client starts one. */
  const started = async () => {
    const state = mkdtempSync(join(tmpdir(), 'appdyno-killed-'));
    states.push(state);
    const s = server({ serial, app: APP, state });
    await s.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'console', version: '1' },
    });
    s.write({ method: 'notifications/initialized' });
    return s;
  };
  /** Every line of a call's answer, its notes among them. */
  const said = async (s: Awaited<ReturnType<typeof started>>, args: object) => {
    const r = (await s.request('tools/call', { name: 'set_device', arguments: args })).message;
    return (r.result?.content ?? []).map((c) => c.text ?? '').join('\n');
  };

  /** What the device's record holds, each entry with its file's name: none where the folder is gone. */
  const record = () =>
    adb(
      'shell',
      `cd ${KEPT_DIR} 2>/dev/null || exit 0; for f in *; do echo "$f $(cat "$f")"; done; true`,
    ).trim();

  beforeAll(() => {
    held = cap();
    heldMock = mock();
    // one left by a run before this case is said, and taken off: the case starts from none
    const before = record();
    if (before) console.log(`the record held at the start:\n${before}`);
    adb('shell', `rm -rf ${KEPT_DIR}`);
    // a right none ever set, so that the place's turning it on shows
    adb('shell', 'appops set com.android.shell android:mock_location default');
  });
  afterAll(async () => {
    // the emulator as it was for the suites after this one, whatever became of the case, and on its disk
    adb(
      'shell',
      /^-?\d+$/.test(held) ? `settings put global ${CAP} ${held}` : `settings delete global ${CAP}`,
    );
    adb('shell', `appops set com.android.shell android:mock_location ${heldMock}`);
    adb('shell', `rm -rf ${KEPT_DIR}; sleep 3; sync`);
    for (const state of states) await endWhatOutlives(state);
  });

  it('is put back by the next server, which says so once', async () => {
    const first = await started();
    // what is put back: the network as the device read it, and the location switch only where the place turned it on
    const was = (await said(first, { name: 'network' })).split('\n')[0] ?? '';
    const on = adb('shell', 'cmd location is-location-enabled').trim() === 'true';
    expect(await said(first, { name: 'network', value: 'slow' })).toContain('a download cap alone');
    expect(await said(first, { name: 'location', value: '41.0082,28.9784' })).toContain(
      'location: 41.008200, 28.978400',
    );
    expect([cap(), mock()]).toEqual(['29600', 'allow']);
    expect(JSON.parse(kept('network'))).toMatchObject({ set: '29600', owner: { pid: first.pid } });
    expect(JSON.parse(kept('mock_location'))).toMatchObject({ was: 'default', set: 'allow' });
    process.kill(must(first.pid, "the server's pid"), 'SIGKILL');
    await first.stop();
    // nothing of the killed server put them back
    expect([cap(), mock()]).toEqual(['29600', 'allow']);
    const next = await started();
    try {
      const read = await said(next, { name: 'network' });
      console.log(`after the kill: ${read}`);
      const back = read
        .split('\n')
        .find((l) => l.startsWith('restored what an ended session left'));
      for (const one of [was, 'location: the real one', 'mock_location: default'])
        expect(back).toContain(one);
      expect((back ?? '').includes('location_switch')).toBe(!on);
      expect([cap(), mock()]).toEqual([held, 'default']);
      expect(await said(next, { name: 'network' })).not.toContain('restored');
      // each entry goes once the setting put back is on the device's disk, and the folder with the last
      const until = Date.now() + 15_000;
      while (
        adb('shell', 'ls /data/local/tmp').includes('appdyno.conditions') &&
        Date.now() < until
      )
        await new Promise((r) => setTimeout(r, 1_000));
      const left = record();
      if (left) console.log(`the record still holds:\n${left}`);
      expect(adb('shell', 'ls /data/local/tmp')).not.toContain('appdyno.conditions');
    } finally {
      await next.stop();
    }
  }, 180_000);
});

describe.skipIf(!EMULATOR)("an emulator's conditions, as the app reads them", () => {
  const { ctx, call } = opsOn(androidProvider(new Adb(), {}), serial, APP);
  let server: Server;
  let port = 0;
  const ok = <A extends Answer>(r: A) => {
    expect(r.error ? r.text : '').toBe('');
    return r;
  };
  const open = async () =>
    ok(
      await call('open_link', {
        url: `appdyno-fixture://open/conditions?url=${encodeURIComponent(`http://10.0.2.2:${port}/big`)}`,
        read: 'none',
      }),
    );

  beforeAll(async () => {
    server = createServer((_req, res) => res.end(Buffer.alloc(BIG, 7)));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as AddressInfo).port;
    ok(await call('launch_app', { read: 'none' }));
    await open();
  }, 120_000);
  afterAll(async () => {
    await call('set_device', { name: 'restore' });
    // the session's end, which waits for the device's record to go once what went back is on its disk
    await ctx.end();
    ctx.close();
    server.close();
  }, 30_000);

  const set = (c: Call, name: string, value?: string) =>
    c('set_device', { name, ...(value !== undefined && { value }) });
  /** The app's own line `id` comes to hold `text`, as the app reads the device. */
  const shows = async (id: string, text: string) =>
    ok(await call('check_element', { selector: { id, text }, timeoutMs: 8_000 })).data.met;

  for (const n of [1, 2, 3])
    it(`sets the battery by the console alone, which the app reads, and puts it back: go ${n}`, async () => {
      const was = String(ok(await set(call, 'battery')).data.value);
      expect(was).toBe('100, plugged, charging, good, present');
      expect(ok(await set(call, 'battery', 'unplugged')).data.reads?.battery).toBe(
        '100, unplugged, discharging, good, present',
      );
      expect(await shows('cond_battery', 'unplugged, status 3')).toBe(true);
      ok(await set(call, 'battery', '15'));
      ok(await set(call, 'battery', 'overheat'));
      expect(await shows('cond_battery', 'Battery: 15%, unplugged, status 3, health 3')).toBe(true);
      expect(ok(await set(call, 'restore')).data.reads?.battery).toBe(was);
      expect(
        await shows('cond_battery', 'Battery: 100%, plugged, status 2, health 2, present'),
      ).toBe(true);
      // one owner: the system was never held to values of its own
      expect(adb('shell', 'dumpsys battery')).not.toContain('UPDATES STOPPED');
    });

  for (const n of [1, 2, 3])
    it(`sets a sensor, which the app reads, and puts them all back: go ${n}`, async () => {
      const line = async () =>
        (await call('read_screen', { selector: { id: 'cond_sensors' } })).data.matches[0]?.label;
      // a new emulator's app reads -1e30 for a temperature never sent, where its console says 0, which restore puts back
      const seen = (await line())?.replace(/temperature -1\d{30}\.0\b/, 'temperature 0.0');
      const was = String(ok(await set(call, 'sensor')).data.value);
      expect(was).toMatch(/^light \S+, proximity \S+, pressure \S+/);
      // every sensor this profile has on, each as the app reads it
      for (const [value, read] of [
        ['light 250', 'light 250.0'],
        ['proximity 0', 'proximity 0.0'],
        ['pressure 990', 'pressure 990.0'],
        ['humidity 40', 'humidity 40.0'],
        ['temperature 30', 'temperature 30.0'],
        ['magnetic-field 10:20:-30', 'magnetic-field 10.0:20.0:-30.0'],
      ] as const) {
        expect(ok(await set(call, 'sensor', value)).data.reads?.sensor).toContain(value);
        expect(await shows('cond_sensors', read)).toBe(true);
      }
      expect(ok(await set(call, 'restore')).data.reads?.sensor).toBe(was);
      // what the app reads after is what it read before, a value it was never sent among them
      await expect.poll(line, { timeout: 8_000 }).toBe(seen);
    });

  it("unplugs for Doze by the console, and the battery's one record plugs it back", async () => {
    const was = String(ok(await set(call, 'battery')).data.value);
    expect(ok(await set(call, 'doze', 'on')).text).toContain('on battery until');
    expect(adb('emu', 'power', 'display')).toContain('AC: offline');
    expect(adb('shell', 'dumpsys deviceidle get deep').trim()).toBe('IDLE');
    expect(adb('shell', 'dumpsys battery')).not.toContain('UPDATES STOPPED');
    const back = ok(await set(call, 'restore'));
    expect(back.data.reads?.battery).toBe(was);
    expect(adb('emu', 'power', 'display')).toContain('AC: online');
    expect(String(back.data.reads?.doze)).toMatch(/^off/);
  });

  it("puts the battery back at a session's end", async () => {
    const other = opsOn(androidProvider(new Adb(), {}), serial, APP);
    ok(await set(other.call, 'battery', 'unplugged'));
    expect(adb('emu', 'power', 'display')).toContain('AC: offline');
    expect(await other.ctx.end()).toEqual([]);
    other.ctx.close();
    expect(adb('emu', 'power', 'display')).toContain('AC: online');
  });

  it('answers an incoming call, and ends it', async () => {
    /** The call's state once the system has it so, as telecom lists it: none where it holds no call. */
    const state = async (want?: string) => {
      let now: string | undefined;
      for (let i = 0; i < 20; i++) {
        now = /mCalls: \n\s+\[Call id=\S+, state=(\w+)/.exec(adb('shell', 'dumpsys telecom'))?.[1];
        if (now === want) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      return now;
    };
    let ended = false;
    try {
      ok(await set(call, 'call', '5551234'));
      expect(await state('RINGING')).toBe('RINGING');
      expect(ok(await set(call, 'call', 'accept 5551234')).text).toContain('was answered');
      expect(await state('ACTIVE')).toBe('ACTIVE');
      ok(await set(call, 'call', 'end 5551234'));
      ended = true;
      expect(await state()).toBeUndefined();
    } finally {
      // a call left ringing rings on over the next suite's screen, which restore does not end; its log row goes too
      if (!ended) await set(call, 'call', 'end 5551234');
      await takeAwayEvents(new Adb(), serial, { sms: '5551234', calls: '5551234' });
    }
    ok(await call('press_key', { key: 'home' }));
  });

  it('has no network offline: it is refused, naming what it takes', async () => {
    const r = await set(call, 'network', 'offline');
    console.log(`network offline: ${r.text}`);
    expect(r.error).toBe(true);
  });

  /** The fixture's own time for the download, from its tap to its last byte. */
  const download = async (reads = 60) => {
    ok(await call('tap_screen', { selector: { id: 'cond_download_start' }, read: 'none' }));
    for (let i = 0; i < reads; i++) {
      const said =
        (await call('read_screen', { selector: { id: 'cond_download' } })).data.matches[0]?.label ??
        '';
      const ms = new RegExp(`${BIG} bytes in (\\d+) ms`).exec(said)?.[1];
      if (ms) return Number(ms);
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error('the download did not end');
  };
  // the cap is a setting the device keeps: none, or the -1 or 0 a device may hold for none
  const cap = () => adb('shell', 'settings get global ingress_rate_limit_bytes_per_second').trim();

  it('slows an app on Wi-Fi, and puts it back', async () => {
    await open();
    // the app's network is Wi-Fi, which netsim carries on an emulator from 36.5
    expect(adb('shell', 'ip route get 10.0.2.2')).toContain('wlan0');
    // the first through netsim after a boot is its own: 200 kB took 36 s on a fresh emulator, then 0.5 s
    await download(150);
    const full = [await download(), await download(), await download()];
    const held = cap();
    expect(ok(await call('set_device', { name: 'network', value: 'slow' })).text).toContain(
      'a download cap alone',
    );
    const slow = [await download(), await download(), await download()];
    expect(ok(await call('set_device', { name: 'restore' })).text).toContain('network: full');
    expect(cap()).toBe(held);
    const back = await download();
    console.log(`full ${full.join(', ')} ms; slow ${slow.join(', ')} ms; back ${back} ms`);
    expect(Math.max(...full, back)).toBeLessThan(2_000);
    // about 7 s at 29.6 kB/s, less what the cap lets through at once
    expect(Math.min(...slow)).toBeGreaterThan(3_000);
  }, 300_000);

  it("caps the downloads at a throttle's speed by its name, and refuses a name that loses requests", async () => {
    await open();
    const held = cap();
    expect(ok(await set(call, 'network', 'edge')).text).toMatch(
      /a download cap alone.*, at 30 kB\/s/,
    );
    expect(cap()).toBe('29600');
    const edge = await download();
    expect(ok(await set(call, 'network', '3g')).text).toMatch(
      /a download cap alone.*, at 240 kB\/s/,
    );
    expect(cap()).toBe('240000');
    const fast = await download();
    for (const name of ['lossy', 'flaky']) {
      const r = await set(call, 'network', name);
      console.log(`network ${name}: ${r.text}`);
      expect(r.error).toBe(true);
      expect(r.data.code).toBe('UNSUPPORTED');
      expect(r.text).toContain(`network ${name}: Android's cap`);
    }
    // nothing was changed by a refusal
    expect(cap()).toBe('240000');
    expect(ok(await set(call, 'restore')).text).toContain('network: full');
    expect(cap()).toBe(held);
    console.log(`edge by its name ${edge} ms, 3g ${fast} ms`);
    expect(edge).toBeGreaterThan(3_000);
    expect(fast).toBeLessThan(edge);
  }, 300_000);
});
