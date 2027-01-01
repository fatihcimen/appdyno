import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { inCall } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import {
  Adb,
  amStartError,
  assertSerial,
  cableSerial,
  literal,
  overNetwork,
  shq,
} from '../src/adb.js';
import { parseDevices } from '../src/adb-wire.js';
import { heldForDialog } from '../src/crashes.js';
import { AndroidDevice } from '../src/device.js';
import { fakeAgent, HELLO } from '@appdyno/testing/fake-agent.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';

describe('an agent reached', () => {
  const reached = (animations: 'on' | 'off', started: boolean) => {
    const asked: string[] = [];
    const ran: string[] = [];
    const rpc = {
      closed: false,
      call: (method: string) => {
        asked.push(method);
        return Promise.resolve({ result: {} });
      },
      close: () => undefined,
    };
    const hello = { model: 'Pixel' };
    const adb = {
      exec: (_: string, c: string) => Promise.resolve((ran.push(c), '')),
    } as unknown as Adb;
    const device = new AndroidDevice('emulator-5640', adb, { animations });
    Object.assign(device, {
      reach: { connect: () => Promise.resolve({ rpc, hello, started }) },
    });
    return { asked, ran, device, hello };
  };

  it("takes the session's animations off, and clears what a dead host left on a new agent", async () => {
    const { asked, ran, device, hello } = reached('off', true);
    expect(await device.open()).toBe(hello);
    expect(asked).toEqual(['animations.set']);
    expect(ran.length).toBeGreaterThan(0);
    expect(device.lastStartWasCold).toBe(true);
  });

  it('says what the agent said of a read with no window, as an app that hangs reads so', async () => {
    const said = 'no window to read: the app in front is not answering';
    const rpc = {
      closed: false,
      call: () => {
        return Promise.reject(new DeviceError('NOT_FOUND', said));
      },
      close: () => undefined,
    };
    const adb = { exec: () => Promise.resolve('mWakefulness=Awake') } as unknown as Adb;
    const device = new AndroidDevice('emulator-5640', adb);
    Object.assign(device, {
      reach: { connect: () => Promise.resolve({ rpc, hello: {}, started: false }) },
    });
    // with what to do, which the agent does not say
    const hint = expect.stringMatching(
      /^its main thread is busy: read again in a moment/,
    ) as unknown;
    await expect(device.tree()).rejects.toMatchObject({ code: 'NOT_FOUND', message: said, hint });
    await expect(device.tree({ asItIs: true })).rejects.toMatchObject({ message: said, hint });
    // the assistant's sheet over the app gives no window either, and no app hangs under it: API 35's focus then
    const assistant = (_: string, c: string) =>
      Promise.resolve(
        c.includes('mCurrentFocus')
          ? '  mCurrentFocus=Window{7f503e5 u0 VoiceInteractionSession}\n'
          : 'mWakefulness=Awake',
      );
    Object.assign(device, { adb: { exec: assistant } });
    const sheet = {
      code: 'NOT_FOUND',
      message: "no window to read: the assistant's sheet is in front, which gives no elements",
      hint: expect.stringMatching(
        /^read again in a moment: while the assistant listens.*it may take no key.*the home key closes the sheet/,
      ) as unknown,
    };
    await expect(device.tree()).rejects.toMatchObject(sheet);
    await expect(device.tree({ asItIs: true })).rejects.toMatchObject(sheet);
  });

  it('says the screen as it stands now, where its hello is of the screen as it stood then', async () => {
    const status = { active: 0, on: true, w: 2400, h: 1080, rotation: 1, modes: [], dropped: 0 };
    const rpc = {
      closed: false,
      call: (method: string) =>
        Promise.resolve({ result: method === 'stream.status' ? status : {} }),
      close: () => undefined,
    };
    const hello = { screen: { w: 1080, h: 2400, density: 420, rotation: 0 } };
    const device = new AndroidDevice('emulator-5640', {} as Adb);
    Object.assign(device, {
      reach: { connect: () => Promise.resolve({ rpc, hello, started: false }) },
    });
    expect(await device.screenNow()).toEqual({ w: 2400, h: 1080, density: 420, rotation: 1 });
  });

  it('asks nothing of one found running with animations on', async () => {
    const { asked, ran, device } = reached('on', false);
    await device.open();
    expect(asked).toEqual([]);
    expect(ran).toEqual([]);
    expect(device.lastStartWasCold).toBe(false);
  });
});

describe('launching an app', () => {
  const STARTED = 'Starting: Intent { cmp=a.b/.Main }\n';
  /** A device whose `am start` answers `answer`; what it was told to run is kept. */
  const device = (answer: string, ps = '') => {
    const ran: string[] = [];
    const adb = {
      exec: (_serial: string, command: string) => {
        ran.push(command);
        return Promise.resolve(
          command.startsWith('ps ')
            ? ps
            : command.includes('resolve-activity')
              ? 'priority=0\na.b/.Main\n'
              : answer,
        );
      },
    } as unknown as Adb;
    return { d: new AndroidDevice('emulator-5640', adb), ran };
  };
  const starts = (ran: string[]) => ran.filter((c) => c.includes('am start'));

  it('takes a start still drawing when the wait ended for a start: a read tells what is on the screen', async () => {
    const out = `${STARTED}Status: timeout\nLaunchState: UNKNOWN (0)\nWaitTime: 10001\nComplete\n`;
    await expect(device(out).d.launch('a.b')).resolves.toBeUndefined();
  });

  it('stops first a process the system holds for its crash dialog, which takes no start', async () => {
    const { d, ran } = device(`${STARTED}Status: ok\n`);
    await d.launch('a.b');
    // only a process held so, and before the start: `am start -W` waited 10 s on one, its dialog still up
    expect(starts(ran)).toEqual([
      expect.stringMatching(
        /^pidof 'a\.b' >\/dev\/null && \{ dumpsys activity processes 'a\.b' \| sed .* \| grep -qE '\(mC\|c\)rashing=true'; \} 2>\/dev\/null && am force-stop 'a\.b'; am start -W /,
      ),
    ]);
  });

  it('takes a process held for its crash dialog for no running app', async () => {
    const held = device(':appdyno-end:\n');
    expect(await held.d.appRunning('a.b')).toBe(false);
    expect(held.ran).toEqual([
      `p=$(pidof 'a.b') && ! ${heldForDialog('a.b')} && echo "$p"; echo :appdyno-end:`,
    ]);
    expect(await device('4242\n:appdyno-end:\n').d.appRunning('a.b')).toBe(true);
  });

  it('says whether an app has a screen to come back to, by the tasks the system lists', async () => {
    const task = (n: number, name: string) =>
      `RootTask id=${n} bounds=[0,0][720,1600] displayId=0 userId=0\n  taskId=${n}: ${name} bounds=[0,0][720,1600] userId=0 visible=false\n`;
    const listed = `${task(7, 'a.b/a.b.Main')}${task(8, 'a.bc/a.bc.Main')}`;
    const { d, ran } = device(listed);
    expect([await d.hasScreen('a.b'), await d.hasScreen('a.c'), await d.hasScreen('a')]).toEqual([
      true,
      false,
      false,
    ]);
    expect(ran[0]).toBe('am stack list 2>&1');
    // a system that lists none leaves it unknown, and the process alone tells
    await expect(device('Unknown command: list\n').d.hasScreen('a.b')).rejects.toThrow();
  });

  it('takes an answer that a connection ended cleanly in the middle of for a device gone, not for no process', async () => {
    // adb's server ends a client's connection with no error when the device's transport goes
    const cut = device('');
    for (const ask of [
      () => cut.d.appPid('a.b'),
      () => cut.d.appRunning('a.b'),
      () => cut.d.appCrashing('a.b'),
    ])
      await expect(ask()).rejects.toMatchObject({ code: 'DEVICE_GONE' });
    expect(await device('4242\n:appdyno-end:\n').d.appPid('a.b')).toBe('4242');
    expect(await device(':appdyno-end:\n').d.appPid('a.b')).toBeUndefined();
  });

  it('holds the app for its crash dialog only where its own process crashed, not another of its processes', () => {
    /** As `dumpsys activity processes a.b` lists them: the app's own process and its `:push` one, either crashing. */
    const processes = (own: boolean, push: boolean) =>
      [
        'ACTIVITY MANAGER RUNNING PROCESSES (dumpsys activity processes)',
        '  All known processes:',
        '  *APP* UID 10190 ProcessRecord{6f1b2a3 5120:a.b/u0a190}',
        '    user #0 uid=10190 gids={50190, 20190, 9997}',
        `    mCrashing=${String(own)} mNotResponding=false`,
        '  *APP* UID 10190 ProcessRecord{1c2d3e4 5188:a.b:push/u0a190}',
        '    user #0 uid=10190 gids={50190, 20190, 9997}',
        `    mCrashing=${String(push)} mNotResponding=false`,
        '  PID mappings:',
        '    PID #5120: ProcessRecord{6f1b2a3 5120:a.b/u0a190}',
        '    PID #5188: ProcessRecord{1c2d3e4 5188:a.b:push/u0a190}',
      ].join('\n');
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-held-'));
    const held = (own: boolean, push: boolean) => {
      writeFileSync(join(dir, 'out'), processes(own, push));
      // the shell line as the device runs it, by adb's `exec:`, which gives stderr with the answer; its dumpsys answers
      // from the file, and says the pipe closed once grep has its line
      const dumpsys = `dumpsys() { cat ${shq(join(dir, 'out'))}; echo 'Failed to write while dumping service activity: Broken pipe' >&2; }`;
      const line = `{ ${dumpsys}; ${heldForDialog('a.b')} && echo held; } 2>&1`;
      return spawnSync('sh', ['-c', line], { encoding: 'utf8' }).stdout.trim() === 'held';
    };
    expect([held(true, false), held(false, true), held(false, false)]).toEqual([
      true,
      false,
      false,
    ]);
    rmSync(dir, { recursive: true });
  });

  it('says what went wrong, not what it was starting', async () => {
    await expect(
      device(`${STARTED}Error: Activity class {a.b/.Main} does not exist.\n`).d.launch('a.b'),
    ).rejects.toMatchObject({
      code: 'APP_NOT_RUNNING',
      message: 'a.b did not start: Error: Activity class {a.b/.Main} does not exist.',
    });
  });

  it('tells an emulator by its AVD, as two of one image have one build, and a phone by its serial number', async () => {
    const identity = (props: string) => {
      const exec = () => Promise.resolve(`${props}:appdyno-end:\n`);
      return new AndroidDevice('emulator-5640', { exec } as unknown as Adb).identity();
    };
    expect(await identity('appdyno-emu-1\n\nEMULATOR37X2X12X0\n')).toBe('appdyno-emu-1');
    expect(await identity('\n\nR58N91XYZ2Q\n')).toBe('R58N91XYZ2Q');
  });

  it('refuses an app with no launcher activity, saying whether it is installed', async () => {
    const launch = (paths: string, off = '') => {
      const exec = (_: string, command: string) =>
        Promise.resolve(
          command.startsWith('pm path ')
            ? paths
            : command.startsWith('pm list packages -d ')
              ? off
              : 'No activity found\n',
        );
      return new AndroidDevice('emulator-5640', { exec } as unknown as Adb).launch('a.b');
    };
    await expect(launch('')).rejects.toMatchObject({
      code: 'APP_NOT_RUNNING',
      message: 'a.b is not installed',
    });
    // an install the system no longer resolves an activity of, as `am start` then says its class does not exist
    await expect(launch('package:/data/app/~~x==/a.b-y==/base.apk\n')).rejects.toMatchObject({
      code: 'APP_NOT_RUNNING',
      message: 'a.b is installed, but the system resolves no launcher activity for it',
      hint: 'an app that has one on its icon is installed broken: install it again',
    });
    // one a person turned off has no icon either, and installing it again helps nothing: the list names any that holds the words
    const installed = 'package:/product/app/A/A.apk\n';
    await expect(launch(installed, 'package:a.b.c\npackage:a.b\n')).rejects.toMatchObject({
      code: 'APP_NOT_RUNNING',
      message: 'a.b is installed, but turned off on this device',
      hint: "a person turns it on in the device's Settings, under Apps",
    });
    await expect(launch(installed, 'package:a.b.c\n')).rejects.toMatchObject({
      message: 'a.b is installed, but the system resolves no launcher activity for it',
    });
  });

  it("says that a window left in the app's task came to the front in its place, not that it started", async () => {
    // as API 35 answers a start of the fixture, ended behind its permission prompt
    const prompt = 'com.google.android.permissioncontroller';
    const brought = `${STARTED}Warning: Activity not started, intent has been delivered to currently running top-most instance.\nStatus: ok\nLaunchState: UNKNOWN (0)\nActivity: ${prompt}/com.android.permissioncontroller.permission.ui.GrantPermissionsActivity\nComplete\n`;
    const { d, ran } = device(`${brought}Process: none\n`);
    await expect(d.launch('a.b')).rejects.toMatchObject({
      code: 'APP_NOT_RUNNING',
      message: `a.b did not start: the start brought ${prompt} to the front, whose window was left in the app's task when the app ended`,
      hint: 'a read of the elements on the screen has that window: once it is answered or closed, the app starts',
    });
    expect(starts(ran)[0]).toContain(" 2>&1; pidof 'a.b' >/dev/null || echo 'Process: none'");
    // an app that runs behind another's window started, and one in front already is no other app's
    await expect(device(brought).d.launch('a.b')).resolves.toBeUndefined();
    const own = brought.replace(/Activity: .*/, 'Activity: a.b/.Main');
    await expect(device(`${own}Process: none\n`).d.launch('a.b')).resolves.toBeUndefined();
  });

  it('starts the first of two launcher activities, not the chooser they resolve to', async () => {
    const ran: string[] = [];
    const adb = {
      exec: (_serial: string, command: string) => {
        ran.push(command);
        if (command.includes('resolve-activity'))
          return Promise.resolve(
            'priority=0 preferredOrder=0 match=0x0 specificIndex=-1 isDefault=false\nandroid/com.android.internal.app.ResolverActivity\n',
          );
        if (command.includes('query-activities'))
          return Promise.resolve(
            '2 activities found:\n  priority=0 preferredOrder=0 match=0x108000 specificIndex=-1 isDefault=true\n  a.b/.Main\n  priority=0 preferredOrder=0 match=0x108000 specificIndex=-1 isDefault=true\n  a.b/leakcanary.internal.activity.LeakLauncherActivity\n',
          );
        return Promise.resolve(command.startsWith('ps ') ? '' : `${STARTED}Status: ok\n`);
      },
    } as unknown as Adb;
    await new AndroidDevice('emulator-5640', adb).launch('a.b');
    // as an icon's tap: an app on Android 16 may refuse an intent its launcher's filter does not match
    expect(starts(ran)).toEqual([
      expect.stringContaining(
        "am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n 'a.b/.Main' ",
      ),
    ]);
  });

  it('says an emulator is virtual and a phone is not', () => {
    const adb = {} as Adb;
    expect(new AndroidDevice('emulator-5640', adb).virtual).toBe(true);
    expect(new AndroidDevice('R58M', adb).virtual).toBe(false);
  });

  it('starts it once when the start began alongside the agent', async () => {
    const { d, ran } = device(`${STARTED}Status: ok\n`);
    d.launchAlongside('a.b');
    await d.launch('a.b');
    expect(starts(ran)).toHaveLength(1);
    await d.launch('a.b');
    expect(starts(ran)).toHaveLength(2);
  });

  it('leaves the device alone alongside another tool’s automation: that session may be refused', async () => {
    const { d, ran } = device(`${STARTED}Status: ok\n`, '1234 shell uiautomator runtest x.jar\n');
    d.launchAlongside('a.b');
    await new Promise((r) => setTimeout(r, 10));
    expect(starts(ran)).toHaveLength(0);
    await d.launch('a.b');
    expect(starts(ran)).toHaveLength(1);
  });
});

describe('a device that stopped answering', () => {
  let server: Server;
  afterEach(() => void server.close());

  /** An adb server: it takes the choice of a device, and then says nothing of what that device was asked. */
  const silentAfterTransport = async () => {
    server = createServer((socket) => {
      socket.on('error', () => undefined);
      socket.on('data', (asked) => {
        if (asked.includes('host:transport')) socket.write('OKAY');
      });
    });
    await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
    return new Adb({ port: (server.address() as AddressInfo).port, answerMs: 50 });
  };

  it('fails a command, so that what waits on it goes on', async () => {
    const adb = await silentAfterTransport();
    await expect(adb.exec('X1', 'getprop')).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('fails a stream that does not open', async () => {
    const adb = await silentAfterTransport();
    await expect(adb.open('X1', 'localabstract:a')).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('fails a list adb never gives', async () => {
    const adb = await silentAfterTransport();
    await expect(adb.devices()).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('fails a command whose connection broke on the way, rather than answer what came as whole', async () => {
    server = createServer((socket) => {
      socket.on('error', () => undefined);
      socket.on('data', (asked) => {
        if (asked.includes('host:transport')) socket.write('OKAY');
        // the start of an answer, then the transport goes, as a phone's Wi-Fi does
        else socket.write('OKAY12', () => setTimeout(() => socket.resetAndDestroy(), 20));
      });
    });
    await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
    const adb = new Adb({ port: (server.address() as AddressInfo).port, answerMs: 5_000 });
    await expect(adb.exec('X1', 'pidof a.b')).rejects.toMatchObject({ code: 'DEVICE_GONE' });
  });

  it('bounds a command given input, as one without', async () => {
    // it starts, takes its input, and then never ends
    server = createServer({ allowHalfOpen: true }, (socket) => {
      socket.on('error', () => undefined);
      socket.on('data', () => socket.write('OKAY'));
    });
    await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
    const adb = new Adb({ port: (server.address() as AddressInfo).port, answerMs: 5_000 });
    await expect(adb.execIn('X1', 'cat > t', 'x', 100)).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('leaves an open stream as quiet as its user likes', async () => {
    server = createServer((socket) => {
      socket.on('error', () => undefined);
      socket.on('data', () => socket.write('OKAY'));
    });
    await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
    const adb = new Adb({ port: (server.address() as AddressInfo).port, answerMs: 50 });
    const { socket } = await adb.open('X1', 'localabstract:a');
    await new Promise((r) => setTimeout(r, 150));
    expect(socket.destroyed).toBe(false);
    socket.destroy();
  });
});

describe('adb helpers', () => {
  it('parses the device list with its properties', () => {
    expect(
      parseDevices(
        'emulator-5580          device product:sdk model:sdk_gphone64 transport_id:3\nABC unauthorized usb:1\n',
      ),
    ).toEqual([
      {
        serial: 'emulator-5580',
        state: 'device',
        props: { product: 'sdk', model: 'sdk_gphone64', transport_id: '3' },
      },
      { serial: 'ABC', state: 'unauthorized', props: { usb: '1' } },
    ]);
  });

  it('quotes shell arguments so nothing in them runs', () => {
    expect(shq("a'b; rm -rf /")).toBe(`'a'\\''b; rm -rf /'`);
    expect(shq('demo://x?a=1&b=2')).toBe(`'demo://x?a=1&b=2'`);
  });

  it('puts a text in a pattern as itself, a backslash in it too', () => {
    const odd = 'a\\.b*c+d?e^f$g(h)i[j]k{l}m|n\\';
    expect(new RegExp(`^${literal(odd)}$`).test(odd)).toBe(true);
    expect(literal('com.example.app')).toBe(String.raw`com\.example\.app`);
    expect(new RegExp(`^${literal('com.example.app')}$`).test('comXexample.app')).toBe(false);
    expect(literal(String.raw`\d`)).toBe(String.raw`\\d`);
  });

  it('reads a phone found by name on the network, a second one of that name too', () => {
    expect(
      parseDevices(
        '192.168.1.5:41111 device model:A transport_id:7\nadb-R68-Ab (2)._adb-tls-connect._tcp device model:B\n',
      ),
    ).toMatchObject([
      { serial: '192.168.1.5:41111', state: 'device', props: { model: 'A' } },
      { serial: 'adb-R68-Ab (2)._adb-tls-connect._tcp', state: 'device', props: { model: 'B' } },
    ]);
    expect(overNetwork('192.168.1.5:41111')).toBe(true);
    expect(overNetwork('[fe80::1]:5555')).toBe(true);
    expect(overNetwork('adb-R68-Ab._adb-tls-connect._tcp')).toBe(true);
    expect(overNetwork('emulator-5580')).toBe(false);
    expect(overNetwork('R58TEST0001')).toBe(false);
    expect(cableSerial('adb-R68-Ab._adb-tls-connect._tcp')).toBe('R68');
    expect(cableSerial('192.168.1.5:41111')).toBeUndefined();
  });

  it('pairs by what the phone shows, and says what adb said when it did not', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-adb-'));
    const bin = join(dir, 'adb');
    writeFileSync(bin, '#!/bin/sh\necho "$@" > "$0.args"\necho "Successfully paired to $2"\n');
    chmodSync(bin, 0o755);
    await new Adb({ bin }).pair('192.168.1.5:37000', '123456');
    expect(readFileSync(`${bin}.args`, 'utf8').trim()).toBe('pair 192.168.1.5:37000 123456');
    writeFileSync(bin, '#!/bin/sh\necho "Enter pairing code: nothing"\n');
    await expect(new Adb({ bin }).pair('192.168.1.5:37000', '1')).rejects.toThrow('did not pair');
    writeFileSync(bin, '#!/bin/sh\necho "Failed: Wrong password"\nexit 1\n');
    await expect(new Adb({ bin }).pair('192.168.1.5:37000', '1')).rejects.toThrow('Wrong password');
    await expect(new Adb({ bin }).pair('a;b', '1')).rejects.toThrow('not a device serial');
    rmSync(dir, { recursive: true });
  });

  it('refuses a serial that could inject into the adb request', () => {
    expect(() => assertSerial('emulator-5580')).not.toThrow();
    expect(() => assertSerial('a;b')).toThrow();
    expect(() => assertSerial('x'.repeat(97))).toThrow();
    for (const wireless of [
      '192.168.1.5:41111',
      '[fe80::1%wlan0]:5555',
      'adb-R58TEST0001-AbCdEf._adb-tls-connect._tcp',
      'adb-R58TEST0001-AbCdEf (2)._adb-tls-connect._tcp',
    ])
      expect(assertSerial(wireless)).toBe(wireless);
    expect(() => assertSerial('a$(b)')).toThrow();
  });
});

describe('adb server', () => {
  /** A stand-in adb that writes down each start-server it is asked, by `script`; nothing listens, so every dial fails. */
  const standIn = async (script: (count: string) => string) => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-adb-'));
    const count = join(dir, 'starts');
    const bin = join(dir, 'adb');
    writeFileSync(bin, script(count));
    chmodSync(bin, 0o755);
    const free = await new Promise<number>((r) => {
      const s = createServer().listen(0, '127.0.0.1', () => {
        const port = (s.address() as { port: number }).port;
        s.close(() => r(port));
      });
    });
    return { adb: new Adb({ bin, port: free }), count };
  };

  it('starts the server again after each outage (kill-server between calls)', async () => {
    const { adb, count } = await standIn((to) => `#!/bin/sh\necho "$1" >> ${to}\n`);
    await expect(adb.devices()).rejects.toThrow();
    await expect(adb.devices()).rejects.toThrow();
    expect(readFileSync(count, 'utf8').trim().split('\n')).toEqual([
      'start-server',
      'start-server',
    ]);
  });

  it('says its server did not start only where its start failed, and what failed after it otherwise', async () => {
    // started, as adb said: the call to it failed, and says so itself
    const started = await standIn(() => '#!/bin/sh\nexit 0\n');
    await expect(started.adb.devices()).rejects.toMatchObject({
      code: 'INTERNAL',
      message: expect.stringMatching(/^connect ECONNREFUSED/) as string,
      hint: 'run `adb devices` in a terminal: it says why',
    });
    const refused = await standIn(() => '#!/bin/sh\necho "could not bind"\nexit 1\n');
    await expect(refused.adb.devices()).rejects.toThrow("adb's server did not start");
  });
});

describe('what a window calls a device', () => {
  const answers = (table: Record<string, string>) =>
    ({
      exec: (_s: string, command: string) => Promise.resolve(table[command] ?? ''),
    }) as unknown as Adb;
  const PROPS = 'getprop ro.product.marketname;';
  const withProps = (out: string, rest: Record<string, string>) =>
    ({
      exec: (_s: string, command: string) =>
        Promise.resolve(command.startsWith(PROPS) ? out : (rest[command] ?? '')),
    }) as unknown as Adb;

  it('is plainly an emulator, whatever its model says', async () => {
    const adb = answers({ 'getprop ro.product.model': 'sdk_gphone64_arm64\n' });
    expect(await new AndroidDevice('emulator-5640', adb).hardware()).toMatchObject({
      model: 'sdk_gphone64_arm64',
      name: 'Android emulator',
    });
  });

  it('is what a phone is sold as, where its maker says, and its model picks the frame', async () => {
    const adb = withProps('\n\nRedmi Note 13\n', { 'getprop ro.product.model': '23129RAA4G\n' });
    expect(await new AndroidDevice('R58M', adb).hardware()).toMatchObject({
      model: '23129RAA4G',
      name: 'Redmi Note 13',
    });
  });

  it("is the phone's own name where no property has it", async () => {
    const adb = withProps('\n', {
      'getprop ro.product.model': 'SM-S918B\n',
      'settings get global device_name': 'Galaxy S23 Ultra\n',
    });
    expect((await new AndroidDevice('R58M', adb).hardware()).name).toBe('Galaxy S23 Ultra');
  });

  it('is its model where it says nothing', async () => {
    const adb = withProps('\n', {
      'getprop ro.product.model': 'Pixel 7\n',
      'settings get global device_name': 'null\n',
    });
    const hardware = await new AndroidDevice('R58M', adb).hardware();
    expect(hardware.model).toBe('Pixel 7');
    expect(hardware.name).toBeUndefined();
  });
});

describe('an agent stuck on an app that is not responding', () => {
  it(
    'says which app the system asks about, as what held it up, from within the call that found it stuck',
    fakeTimed(async () => {
      const adb = {
        exec: (_serial: string, command: string) =>
          Promise.resolve(
            command.includes('Application Not Responding')
              ? 'Application Not Responding: org.wikipedia.alpha\n'
              : '',
          ),
      } as unknown as Adb;
      const d = new AndroidDevice('emulator-5640', adb, { animations: 'on' });
      const never = () => new Promise<never>(() => undefined);
      const { rpc } = fakeAgent({ 'app.foreground': never });
      Object.assign(d, {
        reach: { connect: () => Promise.resolve({ rpc, hello: HELLO, started: false }) },
        launcher: { stop: () => Promise.resolve() },
      });
      const began = Date.now();
      await expect(d.foreground()).rejects.toMatchObject({
        code: 'TIMEOUT',
        hint: expect.stringContaining(
          "org.wikipedia.alpha is not responding, and the system asks whether to wait for it or close it: that alert is answered as any of the system's",
        ) as string,
      });
      // the call holds the device's turn: a read that waited for one would come when the wait is given up
      expect(Date.now() - began).toBeLessThan(60_000);
    }),
  );
});

describe('what am start said went wrong', () => {
  const said = (name: string) =>
    readFileSync(new URL(`./fixtures/android/${name}`, import.meta.url), 'utf8');

  it('is no line that only names an activity called after an exception', async () => {
    const out = said('android-am-start-W-exception-activity.txt');
    expect(amStartError(out)).toBeUndefined();
    const adb = { exec: () => Promise.resolve(out) } as unknown as Adb;
    await expect(
      new AndroidDevice('emulator-5640', adb).openUrl('demo://errors/1', 'dev.app'),
    ).resolves.toBeUndefined();
  });

  it('is the line am or the system refused with', () => {
    expect(amStartError(said('android-am-start-W.txt'))).toBeUndefined();
    for (const line of [
      'Error: Activity class {dev.app/dev.app.Gone} does not exist.',
      'Error type 3',
      "Exception occurred while executing 'start':",
      'java.lang.SecurityException: Permission Denial: starting Intent { cmp=dev.app/.Secret } not exported from uid 10190',
    ])
      expect(amStartError(`Starting: Intent { cmp=dev.app/.Secret }\n${line}\n`)).toBe(line);
  });
});

describe('an adb command ended before it was done', () => {
  const slow = () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-adb-'));
    const bin = join(dir, 'adb');
    writeFileSync(bin, '#!/bin/sh\necho "[ 12%] /data/local/tmp/big"\nexec sleep 20\n');
    chmodSync(bin, 0o755);
    return { adb: new Adb({ bin }), done: () => rmSync(dir, { recursive: true }) };
  };

  it('says the time it was given, with what adb had said so far kept', async () => {
    const { adb, done } = slow();
    await expect(
      adb.run(['-s', 'R58M', 'push', 'big', '/data/local/tmp/big'], 300),
    ).rejects.toMatchObject({
      code: 'TIMEOUT',
      message: 'adb did not end within 0.3 s (-s R58M push big /data/local/tmp/big)',
      cause: expect.any(String) as string,
    });
    done();
  });

  it("says the client cancelled it, as the call's other waits do", async () => {
    const { adb, done } = slow();
    const cancel = new AbortController();
    setTimeout(() => cancel.abort(), 300);
    await expect(
      inCall({ signal: cancel.signal }, () => adb.run(['-s', 'R58M', 'pull', 'a', 'b'])),
    ).rejects.toMatchObject({ code: 'CANCELLED', cause: expect.any(String) as string });
    done();
  });
});
