import { execFileSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Adb, androidProvider } from './workspace.js';
import { opsOn, type Answer } from './helpers.js';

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
    ctx.close();
    server.close();
  });

  it('slows an app on Wi-Fi, and puts it back', async () => {
    await open();
    /** The fixture's own time for the download, from its tap to its last byte. */
    const download = async () => {
      ok(await call('tap_screen', { selector: { id: 'cond_download_start' }, read: 'none' }));
      for (let i = 0; i < 60; i++) {
        const said =
          (await call('read_screen', { selector: { id: 'cond_download' } })).data.matches[0]
            ?.label ?? '';
        const ms = new RegExp(`${BIG} bytes in (\\d+) ms`).exec(said)?.[1];
        if (ms) return Number(ms);
        await new Promise((r) => setTimeout(r, 500));
      }
      throw new Error('the download did not end');
    };
    // the app's network is Wi-Fi, which netsim carries on an emulator from 36.5
    expect(adb('shell', 'ip route get 10.0.2.2')).toContain('wlan0');
    const full = [await download(), await download(), await download()];
    expect(ok(await call('set_device', { name: 'network', value: 'slow' })).text).toContain(
      'a download cap alone',
    );
    const slow = [await download(), await download(), await download()];
    expect(ok(await call('set_device', { name: 'restore' })).text).toContain('network');
    const back = await download();
    console.log(`full ${full.join(', ')} ms; slow ${slow.join(', ')} ms; back ${back} ms`);
    expect(Math.max(...full, back)).toBeLessThan(2_000);
    // about 7 s at 29.6 kB/s, less what the cap lets through at once
    expect(Math.min(...slow)).toBeGreaterThan(3_000);
  }, 180_000);
});
