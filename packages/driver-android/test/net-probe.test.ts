import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VM_CODE } from '@appdyno/testing/dart-vm.js';
import type { Adb } from '../src/adb.js';
import { AndroidApps } from '../src/apps.js';
import { probed } from '../src/net-probe.js';
import { AndroidNetwork } from '../src/network.js';

const APP = 'dev.app';
/** The ask for the app's live processes: by pidof, none kept for a crash dialog. */
const LIVE = /^p=\$\(pidof 'dev\.app'\) && ! .*rashing=true.* && echo "\$p"/;
const SERIAL = 'emulator-5554';

/** A device that answers by what each command starts with, and keeps every command it was sent. */
function fakeAdb(answers: [RegExp, string][]) {
  const ran: string[] = [];
  const adb = {
    exec: (_: string, c: string) => {
      ran.push(c);
      return Promise.resolve(answers.find(([re]) => re.test(c))?.[1] ?? '');
    },
    run: (args: string[]) => {
      ran.push(`adb ${args.slice(2).join(' ')}`);
      return Promise.resolve('');
    },
  } as unknown as Adb;
  return { adb, ran };
}

/** A capture's folder and what appdyno's proxy gives the probe's start. */
function proxyFor() {
  const dir = join(mkdtempSync(join(tmpdir(), 'appdyno-probe-')), '0a1b2c3d');
  mkdirSync(dir);
  writeFileSync(join(dir, 'ca.pem'), 'PEM');
  return { via: 'proxy', dir, log: join(dir, 'log.jsonl'), port: 40123, ca: join(dir, 'ca.pem') };
}

describe('the probe of an Android app', () => {
  beforeEach(() => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-probe-state-')));
    return () => vi.unstubAllEnvs();
  });

  it('is refused before Android 14, and for a build that is not debuggable before anything on the device changes', async () => {
    const old = fakeAdb([[/getprop/, '33\n']]);
    const paths = await new AndroidNetwork(old.adb, SERIAL).paths();
    expect(paths.find((p) => p.via === 'probe')).toEqual({
      via: 'probe',
      refused: 'the probe needs Android 14; this is SDK 33',
    });
    await expect(
      new AndroidNetwork(old.adb, SERIAL).start('probe', APP, false, proxyFor()),
    ).rejects.toMatchObject({
      code: 'UNSUPPORTED',
    });
    const release = fakeAdb([
      [/getprop/, '34\n'],
      [/^run-as /, 'run-as: package not debuggable: dev.app\n'],
    ]);
    const net = new AndroidNetwork(release.adb, SERIAL);
    expect((await net.paths()).find((p) => p.via === 'probe')?.sees).toMatch(
      /^the requests of a debuggable build/,
    );
    const refused = await net.start('probe', APP, false, proxyFor()).then(
      () => undefined,
      (e: unknown) => e as { code: string; message: string; hint?: string },
    );
    expect(refused).toMatchObject({
      code: 'UNSUPPORTED',
      message: 'dev.app is not a debuggable build: the probe goes into one alone',
    });
    expect(refused?.hint).toMatch(/via proxy/);
    // a file staged in the app was the first thing asked, and nothing came after it
    expect(release.ran.at(-1)).toMatch(/^run-as 'dev\.app' sh -c /);
    expect(release.ran.some((c) => /reverse|am start/.test(c))).toBe(false);
    expect(probed.read(SERIAL)).toBeUndefined();
  });

  it('takes back its file, its port and its hold where the start fails, and at stop each alone', async () => {
    const { adb, ran } = fakeAdb([
      [/getprop/, '34\n'],
      [/^run-as 'dev\.app' sh -c /, 'dir=/data/user/0/dev.app\n'],
      [/resolve-activity/, 'dev.app/.Main\n'],
      [/^am start/, 'Error: Activity class {dev.app/.Main} does not exist.\n'],
    ]);
    const net = new AndroidNetwork(adb, SERIAL);
    const proxy = proxyFor();
    await expect(net.start('probe', APP, false, proxy)).rejects.toMatchObject({
      code: 'APP_NOT_RUNNING',
    });
    expect(ran.find((c) => c.startsWith('am start'))).toMatch(
      /^am start -S -D --suspend .* -n 'dev\.app\/\.Main'/,
    );
    expect(ran).toContain('adb reverse tcp:40123 tcp:40123');
    expect(ran).toContain("run-as 'dev.app' rm -f code_cache/appdyno-net-0a1b2c3d 2>&1");
    expect(ran).toContain('adb reverse --remove tcp:40123');
    expect(probed.read(SERIAL)).toBeUndefined();
    // a stop on the handle alone, as a sweep after a dead session makes it, with the app gone from the device
    ran.length = 0;
    const handle = {
      ...proxy,
      via: 'probe',
      app: APP,
      marker: '/data/user/0/dev.app/code_cache/appdyno-net-0a1b2c3d',
    };
    const stopped = await net.stop(handle);
    expect(stopped.note).toMatch(
      /stays in the app until it next starts, and does nothing more there/,
    );
    expect(ran).toEqual([
      "run-as 'dev.app' rm -f code_cache/appdyno-net-0a1b2c3d 2>&1",
      'adb reverse --remove tcp:40123',
    ]);
    expect(existsSync(proxy.dir)).toBe(false);
    // a file named in a handle from disk goes into the device's shell only in the form a start writes
    await net.stop({ ...handle, marker: '/x/appdyno-net-0a1b2c3d; reboot' });
    expect(ran.some((c) => c.includes('reboot'))).toBe(false);
  });

  it('refuses a log it cannot read, and at stop takes back its file and port first and says why after', async () => {
    const { adb, ran } = fakeAdb([]);
    const net = new AndroidNetwork(adb, SERIAL);
    const proxy = proxyFor();
    const handle = {
      ...proxy,
      via: 'probe',
      app: APP,
      marker: '/data/user/0/dev.app/code_cache/appdyno-net-0a1b2c3d',
    };
    // none yet in its folder is no request yet
    expect((await net.read(handle, true)).entries).toEqual([]);
    // a log that cannot be read, as a disk that refuses it: never a list of none
    mkdirSync(proxy.log);
    await expect(net.read(handle, true)).rejects.toThrow(/EISDIR/);
    const stopped = await net.stop(handle);
    expect(stopped).toMatchObject({
      entries: [],
      unread: expect.stringMatching(/EISDIR/) as string,
    });
    expect(ran).toEqual([
      "run-as 'dev.app' rm -f code_cache/appdyno-net-0a1b2c3d 2>&1",
      'adb reverse --remove tcp:40123',
    ]);
    expect(existsSync(proxy.dir)).toBe(false);
    await expect(net.read(handle, true)).rejects.toThrow("the capture's folder is gone");
  });

  it('says that its list may lack requests where the app runs as a process the probe is not in', async () => {
    const { adb } = fakeAdb([[/pidof 'dev\.app'/, '5151\n']]);
    // its port leads here still
    adb.run = () => Promise.resolve('UsbFfs tcp:40123 tcp:40123\n');
    const net = new AndroidNetwork(adb, SERIAL);
    const handle = { ...proxyFor(), via: 'probe', app: APP };
    const at = { app: APP, port: 40123, ca: '/x/ca.pem', marker: '/m/appdyno-net-0a1b2c3d' };
    probed.write(SERIAL, { ...at, pid: 5151 });
    expect((await net.read(handle)).lacks).toBeUndefined();
    // started again by its icon, or by the system
    probed.write(SERIAL, { ...at, pid: 4242 });
    const { note, lacks } = await net.read(handle);
    expect(lacks).toBe(
      'dev.app runs as a process the probe is not in: its requests since are not seen',
    );
    expect(note).toBe(
      `no request has finished in the app since the probe went in; ${String(lacks)}`,
    );
  });

  it('leads its port to this Mac again where the connection that held it was lost, as a cable pulled loses it, and says so', async () => {
    const { adb, ran } = fakeAdb([]);
    let listed = 'UsbFfs tcp:40123 tcp:40123\n\n';
    const run = adb.run.bind(adb);
    adb.run = (args) => run(args).then((r) => (args.includes('--list') ? listed : r));
    const net = new AndroidNetwork(adb, SERIAL);
    const handle = { ...proxyFor(), via: 'probe', app: APP, marker: '/m/appdyno-net-0a1b2c3d' };
    const none = 'no request has finished in the app since the probe went in';
    expect((await net.read(handle)).note).toBe(none);
    expect(ran).not.toContain('adb reverse tcp:40123 tcp:40123');
    expect((await net.read(handle)).lost).toBeUndefined();
    listed = '\n';
    expect((await net.read(handle)).lost).toMatch(/^the device lost its way to appdyno's proxy/);
    expect((await net.read(handle)).note).toBe(
      `${none}; the device lost its way to appdyno's proxy, as a cable pulled takes it: what the app asked for meanwhile failed, and from now on goes through again`,
    );
    expect(ran).toContain('adb reverse tcp:40123 tcp:40123');
    // a device that is gone has nothing to say, and its requests are read all the same
    adb.run = () => Promise.reject(new Error('device not found'));
    expect((await net.read(handle)).note).toBe(none);
  });

  it('puts the probe back in a launch by this tool of a new process of its app, and only of that app', async () => {
    const { adb, ran } = fakeAdb([
      [/resolve-activity/, 'dev.app/.Main\n'],
      [/^am start -S -D/, 'Error: stopped here\n'],
      // its process up, and not one the system keeps for a crash dialog
      [LIVE, '4242\n:appdyno-end:\n'],
      [/pidof 'dev\.app'/, '4242\n'],
    ]);
    const screen = {} as ConstructorParameters<typeof AndroidApps>[2];
    const apps = new AndroidApps(adb, SERIAL, screen);
    probed.write(SERIAL, {
      app: APP,
      port: 40123,
      ca: '/x/ca.pem',
      marker: '/m/appdyno-net-0a1b2c3d',
    });
    await expect(apps.launchWith(APP, { args: ['flag=on'] })).rejects.toMatchObject({
      code: 'APP_NOT_RUNNING',
    });
    expect(ran.find((c) => c.startsWith('am start'))).toMatch(
      /^am start -S -D --suspend .* -n 'dev\.app\/\.Main' --es 'flag' 'on' 2>&1/,
    );
    // a launch that brings the app to the front, running in the process the probe went into, starts no process, and
    // the probe in it stays; as does one where no process was noted, as a capture begun before pids were kept
    for (const pid of [4242, undefined]) {
      probed.write(SERIAL, {
        app: APP,
        port: 40123,
        ca: '/x/ca.pem',
        marker: '/m/appdyno-net-0a1b2c3d',
        ...(pid && { pid }),
      });
      ran.length = 0;
      await apps.start(APP).catch(() => undefined);
      expect(ran.some((c) => c.includes('-D --suspend'))).toBe(false);
      expect(ran.some((c) => c.includes('am start -W'))).toBe(true);
    }
    ran.length = 0;
    await apps.launchWith('dev.other', {}).catch(() => undefined);
    expect(ran.some((c) => c.includes('-D --suspend'))).toBe(false);
  });

  it('puts the probe in a start of an app a crash ended, kept for its dialog or started again by the system', async () => {
    const screen = {} as ConstructorParameters<typeof AndroidApps>[2];
    // the crash's process, which the system marks crashing until its dialog is answered; one it started by itself
    for (const live of [':appdyno-end:\n', '5151\n:appdyno-end:\n']) {
      const { adb, ran } = fakeAdb([
        [/resolve-activity/, 'dev.app/.Main\n'],
        [/^am start -S -D/, 'Error: stopped here\n'],
        [LIVE, live],
        [/pidof 'dev\.app'/, '4242\n'],
      ]);
      probed.write(SERIAL, {
        app: APP,
        port: 40123,
        ca: '/x/ca.pem',
        marker: '/m/appdyno-net-0a1b2c3d',
        pid: 4242,
      });
      await expect(new AndroidApps(adb, SERIAL, screen).start(APP)).rejects.toMatchObject({
        code: 'APP_NOT_RUNNING',
      });
      expect(
        ran.find((c) => c.startsWith('am start')),
        live,
      ).toMatch(/^am start -S -D --suspend .* -n 'dev\.app\/\.Main' +2>&1/);
      // and no plain start, which would bring to the front a process the probe is not in
      expect(ran.some((c) => c.includes('am start -W'))).toBe(false);
    }
  });
});

describe('what a build says of the way to take', () => {
  const about = async (
    runAs: string,
    framework?: 'Flutter' | 'React Native',
    log = 'pid=4242\n',
  ) => {
    const { adb, ran } = fakeAdb([
      [/^run-as /, runAs],
      [/^pid=/, log],
    ]);
    const net = new AndroidNetwork(adb, SERIAL, () => Promise.resolve(framework));
    return { said: await net.about(APP), ran };
  };

  it('is whether run-as lets a shell in, with nothing on the device changed', async () => {
    const debug = await about('');
    expect(debug.said).toEqual({ debuggable: true });
    expect(debug.ran).toEqual(["run-as 'dev.app' true 2>&1"]);
    const release = await about('run-as: package not debuggable: dev.app\n');
    expect(release.said).toEqual({ debuggable: false });
    // one of the system's own is no debug build either
    expect((await about('run-as: package not an application: dev.app\n')).said).toEqual({
      debuggable: false,
    });
    await expect(about('run-as: unknown package: dev.app\n')).rejects.toMatchObject({
      code: 'APP_NOT_RUNNING',
      message: 'dev.app is not installed',
    });
    expect((await about('', 'React Native')).said).toEqual({ debuggable: true });
  });

  it("is, of a Flutter app, whether its Dart VM service is there: a profile build's too, a release build's never", async () => {
    const line = `pid=4243
11-21 23:11:50.676  4243  4250 I flutter : The Dart VM service is listening on http://127.0.0.1:41205/${VM_CODE}/
`;
    expect((await about('', 'Flutter', line)).said).toEqual({
      debuggable: true,
      flutter: { vm: true },
    });
    const no = 'run-as: package not debuggable: dev.app\n';
    expect((await about(no, 'Flutter', line)).said).toEqual({
      debuggable: false,
      flutter: { vm: true },
    });
    expect((await about(no, 'Flutter')).said).toEqual({
      debuggable: false,
      flutter: { vm: false },
    });
    // one that does not run has none now
    expect((await about('', 'Flutter', 'pid=\n')).said).toEqual({
      debuggable: true,
      flutter: { vm: false },
    });
  });
});
