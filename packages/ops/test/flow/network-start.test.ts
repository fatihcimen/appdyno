import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NetworkApp, NetworkPath } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { captures, PROBE_IN_PROCESS } from '../../src/network-capture.js';
import { probeSetup } from './fake-probe.js';
import { callerOf } from './harness.js';

describe('a start with no way named', () => {
  const at = probeSetup();
  const { context, refusal } = at.helpers;
  const start = (args: Record<string, unknown> = {}) =>
    callerOf(context())('capture_network', { action: 'start', ...args });
  /** The device's own ways, beside the proxy every device of the tests has. */
  const ways = (...paths: NetworkPath[]) =>
    Object.assign(at.probe, { paths: () => Promise.resolve(paths) });
  const counts: NetworkPath[] = [
    { via: 'packets', sees: 'counts' },
    { via: 'bytes', sees: 'counts' },
  ];

  it('takes the one that lists an app’s requests, where there is one, and names it', async () => {
    ways({ via: 'probe', sees: 'requests' }, { via: 'dart', refused: 'no Flutter app' }, ...counts);
    expect((await start({ bodies: true })).text).toContain(
      "capturing by probe, as no other way here lists requests and leaves the device's settings alone: dev.app was restarted with it\nforeground: dev.app\n",
    );
    expect(at.probe.started).toEqual([{ app: 'dev.app', bodies: true }]);
  });

  it('is refused where two would do, naming what there is', async () => {
    ways({ via: 'probe', sees: 'requests' }, { via: 'dart', sees: 'requests' });
    const e = await refusal(start());
    expect(e).toMatchObject({
      code: 'INVALID_ARGUMENT',
      message: 'start needs via: this device has proxy, probe, dart',
    });
    expect(at.probe.started).toEqual([]);
  });

  it('never sets a device’s proxy, nor counts packets, that no one asked for', async () => {
    ways({ via: 'probe', refused: 'no app can be probed' }, ...counts);
    expect((await refusal(start())).message).toBe(
      'start needs via: this device has proxy, packets, bytes',
    );
  });

  it('is through the proxy where its address is given', async () => {
    ways({ via: 'probe', sees: 'requests' });
    expect((await refusal(start({ proxy: 'nowhere' }))).message).toBe(
      'proxy: host:port, not nowhere',
    );
    expect(at.probe.started).toEqual([]);
  });
});

describe('what a start keeps', () => {
  const at = probeSetup();
  const { context, refusal } = at.helpers;
  const caller = () => callerOf(context([], { app: 'dev.app' }));

  it('is each request’s headers and bodies, with nothing said, and none where that is asked', async () => {
    const call = caller();
    const said = await call('capture_network', { action: 'start', via: 'probe' });
    expect(said.text).not.toContain('bodies');
    expect(captures.read(at.device.serial)?.bodies).toBe(true);
    await call('capture_network', { action: 'stop' });
    const none = await call('capture_network', { action: 'start', via: 'probe', bodies: false });
    expect(none.text).toContain('bodies are not kept');
    expect(captures.read(at.device.serial)?.bodies).toBeUndefined();
    expect(at.probe.started.map((s) => s.bodies)).toEqual([true, false]);
  });

  it('is not what every app says, where the way takes the whole device’s requests', async () => {
    const call = caller();
    await call('capture_network', { action: 'start', via: 'proxy' });
    expect(captures.read(at.device.serial)?.bodies).toBeUndefined();
    // and is once asked for, with no stop between
    await call('capture_network', { action: 'start', bodies: true });
    expect(captures.read(at.device.serial)).toMatchObject({ via: 'proxy', bodies: true });
  });

  it('goes for a capture a rule started too', async () => {
    const rules = ['a.test/pay status=500'];
    await caller()('capture_network', { action: 'mock', rules });
    expect(captures.read(at.device.serial)).toMatchObject({ via: 'probe', bodies: true });
  });

  it('begins in the capture that runs where bodies are asked for then, and the app goes on', async () => {
    const call = caller();
    await call('capture_network', { action: 'start', via: 'probe', bodies: false });
    const said = await call('capture_network', { action: 'start', bodies: true });
    expect(said.text).toBe(
      'the capture by probe goes on, and keeps headers and bodies from here on: what came before has none',
    );
    expect(captures.read(at.device.serial)?.bodies).toBe(true);
    expect(at.probe.started).toHaveLength(1);
    // one that keeps them, or a start that names another way, is a second capture
    for (const more of [{}, { bodies: true }])
      expect((await refusal(call('capture_network', { action: 'start', ...more }))).code).toBe(
        'DEVICE_CLAIMED',
      );
  });

  it('is said where a request has none, with the call that keeps the next one’s', async () => {
    const call = caller();
    await call('capture_network', { action: 'start', via: 'probe', bodies: false });
    at.probe.entries = [
      {
        id: 0,
        at: '2026-12-31T10:00:00.000Z',
        method: 'GET',
        url: 'https://a.test/x',
        status: 500,
      },
    ];
    const said = await call('capture_network', { action: 'read', id: 0 });
    expect(said.text).toContain(
      'its headers and bodies were not kept: appdyno capture-network start --bodies keeps them from then on',
    );
  });
});

describe('the best way for the app', () => {
  const at = probeSetup();
  const { context, refusal } = at.helpers;
  const call = (args: Record<string, unknown>, app: string | null = 'dev.app') =>
    callerOf(context([], { app }))('capture_network', args);
  const start = (args: Record<string, unknown> = {}, app?: string | null) =>
    call({ action: 'start', ...args }, app);
  /** What the device's proxy is set to. */
  let proxy = 'none';
  /** An Android device whose app is `app`, with every way but those in `refused`. */
  const android = (app: NetworkApp | Error, refused: Partial<Record<string, string>> = {}) => {
    proxy = 'none';
    const asked: string[] = [];
    Object.assign(at.probe, {
      paths: () =>
        Promise.resolve(
          (['bytes', 'packets', 'probe', 'dart'] as const).map((via) =>
            refused[via] ? { via, refused: refused[via] } : { via, sees: `what ${via} sees` },
          ),
        ),
      about: (id: string) => {
        asked.push(id);
        return app instanceof Error ? Promise.reject(app) : Promise.resolve(app);
      },
      start: (via: string, id: string, bodies: boolean) => {
        at.probe.started.push({ app: `${via} ${id}`, bodies });
        return Promise.resolve({ via, app: id });
      },
    });
    at.device.settings = {
      get: () => Promise.resolve(proxy),
      set: (_, value) => {
        proxy = value;
        return Promise.resolve(undefined);
      },
    };
    return asked;
  };
  const DEBUG: NetworkApp = { debuggable: true };
  const RELEASE: NetworkApp = { debuggable: false };

  it('is the probe for a debug build, and the answer says which, why and what it did to the app', async () => {
    android(DEBUG);
    expect((await start({ bodies: true })).text.split('\n')[0]).toBe(
      'capturing by probe, as dev.app is a debug build: it was restarted with it',
    );
    expect(at.probe.started).toEqual([{ app: 'probe dev.app', bodies: true }]);
    expect(proxy).toBe('none');
  });

  it('is the probe for any app of a device that lets it into every build, as a simulator does', async () => {
    android({ debuggable: true, anyBuild: true });
    expect((await start({ bodies: true })).text.split('\n')[0]).toBe(
      'capturing by probe, as a simulator lets it into any app: dev.app was restarted with it',
    );
  });

  it('is dart for a Flutter app whose Dart VM service is there, a profile build too, and restarts nothing', async () => {
    for (const debuggable of [true, false]) {
      android({ debuggable, flutter: { vm: true } });
      expect((await start({ bodies: true })).text.split('\n')[0]).toBe(
        'capturing by dart, as dev.app is a Flutter app: nothing was restarted',
      );
      await call({ action: 'stop' });
    }
  });

  it('is none for a Flutter app with no Dart VM service, which every other way would list nothing of', async () => {
    android({ debuggable: true, flutter: { vm: false } });
    const debug = await refusal(start());
    expect(debug.message).toBe(
      'start needs via: dev.app is a Flutter app, whose requests dart alone lists, and its Dart VM service is not there now; this device has proxy, bytes, packets, probe, dart',
    );
    expect(debug.hint).toBe('launch_app restart:true starts it with one, then start again');
    android({ debuggable: false, flutter: { vm: false } });
    const release = await refusal(start());
    expect(release.message).toContain('dev.app is a Flutter app that is no debug build');
    expect(release.hint).toContain('a debug or profile build');
    expect(at.probe.started).toEqual([]);
  });

  it("is appdyno's proxy only for a virtual device's app that no other way lists, and says so", async () => {
    android(RELEASE);
    const { text } = await start();
    expect(text).toMatch(
      /^capturing by proxy, as dev\.app is no debug build, which the probe needs: traffic goes through appdyno's proxy at 127\.0\.0\.1:\d+, none before, put back at stop/,
    );
    expect(captures.read(at.device.serial)?.via).toBe('proxy');
    await call({ action: 'stop' });
    expect(proxy).toBe('none');
    android(DEBUG, { probe: 'the probe needs Android 14; this is SDK 33' });
    expect((await start()).text).toMatch(
      /^capturing by proxy, as dev\.app is a debug build and the probe needs Android 14; this is SDK 33: /,
    );
    await call({ action: 'stop' });
  });

  it('never sets the proxy of a phone, nor takes the place of a proxy a person set', async () => {
    android(RELEASE);
    at.device.virtual = false;
    const phone = await refusal(start());
    expect(phone.message).toBe(
      'start needs via: dev.app is no debug build, which the probe needs; this device has proxy, bytes, packets, probe, dart',
    );
    expect(phone.hint).toBe(
      "via proxy sees it, by this phone's own proxy setting, which stop puts back; a debug build needs none",
    );
    expect(proxy).toBe('none');
    // a debug build on a phone is probed there as anywhere
    android(DEBUG);
    expect((await start()).text).toMatch(/^capturing by probe, as dev\.app is a debug build/);
    await call({ action: 'stop' });
    at.device.virtual = true;
    android(RELEASE);
    proxy = '10.0.2.2:8888';
    expect((await refusal(start())).message).toContain(
      'this device goes through a proxy already, 10.0.2.2:8888',
    );
    expect(proxy).toBe('10.0.2.2:8888');
  });

  it('is by the app in front where none is named or selected, and with none there says what to do', async () => {
    const asked = android(DEBUG);
    expect((await start({}, null)).text).toMatch(/^capturing by probe, as dev\.app is a debug/);
    expect(asked).toEqual(['dev.app']);
    await call({ action: 'stop' });
    // a launcher in front is no app to capture
    const home = at.device.current.bind(at.device);
    at.device.current = () => {
      const t = home();
      const pkg = 'com.google.android.apps.nexuslauncher';
      return { ...t, windows: t.windows.map((w) => ({ ...w, pkg })) };
    };
    const e = await refusal(start({}, null));
    expect(e).toMatchObject({
      code: 'INVALID_ARGUMENT',
      message:
        'start needs via: the best way is by the app, and none is named, selected or in front; this device has proxy, bytes, packets, probe, dart',
      hint: 'launch_app opens one, and start then takes the best way for it; manage_app list names the installed apps by id',
    });
  });

  it('is marked by paths, first, with why; the rest follow by what they cost, those refused last', async () => {
    android(DEBUG, { packets: 'no packet source' });
    const r = await call({ action: 'paths' });
    expect(r.text.split('\n').map((l) => l.slice(0, 48))).toEqual([
      'probe (best here, as dev.app is a debug build): ',
      expect.stringMatching(/^dart: what dart sees/) as unknown,
      expect.stringMatching(/^proxy: /) as unknown,
      'bytes: what bytes sees',
      'packets: no: no packet source',
    ]);
    expect(r.data.paths?.[0]).toMatchObject({ via: 'probe', best: 'dev.app is a debug build' });
    expect(r.data.paths?.slice(1).every((p) => p.best === undefined)).toBe(true);
    expect(at.probe.started).toEqual([]);
    // where none is best it says why, and lists them
    android({ debuggable: false, flutter: { vm: false } });
    const none = await call({ action: 'paths' });
    expect(none.text).toMatch(/^none is best: dev\.app is a Flutter app that is no debug build/);
    // at a terminal, where what lists its requests would end with its command, it says where to go, once
    android(DEBUG, { probe: PROBE_IN_PROCESS });
    const typed = callerOf(
      context([], {
        app: 'dev.app',
        remember: join(mkdtempSync(join(tmpdir(), 'appdyno-ways-')), 'remember'),
      }),
    );
    const [first, ...ways] = (await typed('capture_network', { action: 'paths' })).text.split('\n');
    expect(first).toBe(
      "a capture that lists this app's requests ends with its command, so none can start here: ask your agent, or open the Network window with appdyno hub",
    );
    expect(ways.map((l) => l.split(':')[0])).toContain('probe');
    expect(await refusal(typed('capture_network', { action: 'start' }))).toMatchObject({
      code: 'INVALID_ARGUMENT',
      hint: 'ask your agent, or open the Network window with appdyno hub',
    });
    // and one whose app cannot be told lists them all the same
    android(new Error('adb: device offline'));
    expect((await call({ action: 'paths' })).text).toMatch(/^dart: what dart sees\nprobe: /);
  });
});
