import type { CrashesQuery, Device } from '@appdyno/core';
import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DeviceError, type AuditIssue } from '@appdyno/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { boundLines } from '../src/diagnose.js';
import { DEFAULT_POLICY, redactLog } from '../src/policy.js';
import { CrashesOut, LogsOut } from '../src/diagnose-schemas.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { tree } from '@appdyno/testing/fake-screens.js';
import { connect } from './truth-client.js';

// a crash report's wait and a deadline are the code's: the clock is faked, and runs on under a call
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('logs', () => {
  it('reads since the last action, at the level asked, bounded and redacted', async () => {
    const device = new FakeDevice();
    device.logLines = [
      'I app: started',
      'I app: Authorization: Bearer abcdef123456',
      'I app: password=hunter2 ok',
      'I app: gizli-kod-9911 typed',
    ];
    const { call } = await connect(device, { secrets: ['gizli-kod-9911'] });
    await call('read_screen');
    const before = Date.now();
    await call('tap_screen', { x: 5, y: 2390 });
    const r = await call('read_logs', { level: 'warn' });
    expect(r.isError).toBeUndefined();
    expect(device.logAsked).toMatchObject({ app: 'dev.app', level: 'warn' });
    expect(device.logAsked?.since).toBeGreaterThanOrEqual(before);
    expect(r.text).toContain('I app: started');
    for (const secret of ['abcdef123456', 'hunter2', 'gizli-kod-9911'])
      expect(r.text).not.toContain(secret);
    expect(LogsOut.parse(r.structuredContent)).toMatchObject({ lines: 4, dropped: 0 });
  });

  it('reads from when the last action began: what a push or a tap set off is logged while it runs', async () => {
    const device = new FakeDevice();
    let reached = 0;
    const slowly = async <T>(work: () => Promise<T>) => {
      reached = Date.now();
      await new Promise((r) => setTimeout(r, 40));
      return work();
    };
    const act = device.act.bind(device);
    device.act = (action, opts) => slowly(() => act(action, opts));
    device.events = {
      pushRoutes: () =>
        Promise.resolve([
          { type: 'background', route: 'by hand', fields: ['data'], template: '{}' },
        ]),
      push: () => slowly(() => Promise.resolve('pushed')),
    } as unknown as Device['events'];
    const { call } = await connect(device);
    await call('send_push', { type: 'background', data: { orderId: '43' }, read: 'none' });
    await call('read_logs');
    expect(device.logAsked?.since).toBeLessThanOrEqual(reached);
    await call('read_screen');
    await call('tap_screen', { x: 5, y: 2390 });
    await call('read_logs');
    expect(device.logAsked?.since).toBeLessThanOrEqual(reached);
  });

  it('takes a given time, refuses a bad one, and says what the platform cannot', async () => {
    const device = new FakeDevice();
    device.logNote = 'devicectl cannot read this';
    const { call } = await connect(device);
    await call('read_logs', { since: '2026-11-02T10:00:00Z' });
    expect(device.logAsked?.since).toBe(Date.parse('2026-11-02T10:00:00Z'));
    expect((await call('read_logs', { since: 'yesterday' })).structuredContent).toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
    expect((await call('read_logs')).text).toContain('devicectl cannot read this');
  });

  it("says an iPhone's lines as a simulator's: their day once, found by their words, redacted", async () => {
    const device = new FakeDevice();
    device.logLines = [
      '2026-11-18 10:42:07.120 Df [dev.app:link] appdyno-fixture log i1-a',
      '2026-11-18 10:42:07.300 I (Foundation) <private>',
      '2026-11-18 10:42:08.001 Df [dev.app:link] password=hunter2 i1-b',
    ];
    device.logNote = 'the log is kept from 10:42:06: earlier lines were not seen';
    const { call } = await connect(device);
    const all = await call('read_logs');
    expect(all.text).toContain('every line: 2026-11-18, left out below');
    expect(all.text).toContain('\n10:42:07.120 Df [dev.app:link] appdyno-fixture log i1-a');
    expect(all.text).toContain(device.logNote);
    const found = await call('read_logs', { contains: 'I1-' });
    expect(found.structuredContent).toMatchObject({ lines: 2 });
    expect(found.text).not.toContain('hunter2');
  });

  it('says a line the log repeats as it is once, with how many times it came', async () => {
    const device = new FakeDevice();
    const busy = '2026-11-18 10:42:07.120 E  App[1:2] [dev.app:net] asked of a link not open';
    device.logLines = [
      busy,
      busy,
      busy,
      '2026-11-18 10:42:07.300 E  App[1:2] [dev.app:net] the link closed',
      busy,
    ];
    const { call } = await connect(device);
    const all = await call('read_logs');
    expect(all.text.split('\n').slice(1)).toEqual([
      'every line: 2026-11-18, App[1], left out below',
      '10:42:07.120 E  2 [dev.app:net] asked of a link not open ×3',
      '10:42:07.300 E  2 [dev.app:net] the link closed',
      '10:42:07.120 E  2 [dev.app:net] asked of a link not open',
    ]);
    // the count is the log's lines, each of them
    expect(all.structuredContent).toMatchObject({ lines: 5 });
  });

  it('takes a time as long ago, 30s, 5m or 2h, for logs and crashes alike', async () => {
    const device = new FakeDevice();
    const { call } = await connect(device);
    for (const [since, ago] of [
      ['30s', 30_000],
      ['5m', 300_000],
      ['2h', 7_200_000],
    ] as const) {
      const before = Date.now();
      const r = await call('read_logs', { since });
      expect(r.isError).toBeUndefined();
      expect(device.logAsked?.since).toBeGreaterThanOrEqual(before - ago);
      expect(device.logAsked?.since).toBeLessThanOrEqual(Date.now() - ago);
    }
    expect((await call('read_logs', { source: 'crashes', since: '5m' })).isError).toBeUndefined();
    expect((await call('read_logs', { since: '5 minutes' })).structuredContent).toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
  });

  it('keeps the newest lines that fit', () => {
    const lines = Array.from({ length: 50 }, (_, i) => `line ${i}`);
    expect(boundLines(lines, 3).kept).toEqual(['line 47', 'line 48', 'line 49']);
    expect(boundLines(lines, 3).dropped).toBe(47);
    expect(boundLines(['x'.repeat(100), 'y'.repeat(100)], 10, 150).kept).toEqual(['y'.repeat(100)]);
  });

  it('hides credentials a log wrote by itself', () => {
    const clean = (s: string) => redactLog(DEFAULT_POLICY, s);
    expect(clean('token=abc123&x=1')).toBe('token=•••&x=1');
    expect(clean('"api_key": "k-1"')).toBe('"api_key": "•••"');
    expect(clean('eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.abcdEFGH')).toBe('•••');
    expect(clean('cookie: a=b; c=d')).not.toContain('a=b');
    expect(clean('count=3 tokens left')).toBe('count=3 tokens left');
  });

  it('hides a credential whose key ends in a word of one, and a header to its end', () => {
    const clean = (s: string) => redactLog(DEFAULT_POLICY, s);
    const hidden = {
      'GET https://api.example/cb?access_token=ya29.a0AfB_byC1x2&state=ok 200':
        'GET https://api.example/cb?access_token=•••&state=ok 200',
      '{"access_token":"ya29.a0AfB_byC1x2","expires_in":3599}':
        '{"access_token":"•••","expires_in":3599}',
      '{"accessToken":"abcSECRET123"}': '{"accessToken":"•••"}',
      'refresh_token: 1//0gSECRETVALUE': 'refresh_token: •••',
      'client_secret=GOCSPX-SECRET99&grant_type=authorization_code':
        'client_secret=•••&grant_type=authorization_code',
      'X-Api-Key: SECRETVALUE99': 'X-Api-Key: •••',
      'jsessionid=SECRETVALUE99': 'jsessionid=•••',
      'db_pass=hunter2 host=db': 'db_pass=••• host=db',
      'password="hunter2 with space" user=bob': 'password="•••" user=bob',
      '{"Authorization": "Basic dXNlcjpwYXNz", "Accept": "*/*"}':
        '{"Authorization": "•••", "Accept": "*/*"}',
      'Authorization: Token SECRETVALUE99': 'Authorization: •••',
      'Cookie: a=1; sid=SECRETSESSION; csrftoken=SECRETCSRF\nnext line': 'Cookie: •••\nnext line',
      'Set-Cookie: sessionid=SECRETSESSION; Path=/; HttpOnly': 'Set-Cookie: •••',
    };
    for (const [line, shown] of Object.entries(hidden)) expect(clean(line)).toBe(shown);
    const ordinary = [
      'bypass=true compass: 270',
      'Cookie consent shown, 3 cookies kept',
      'authorization failed for user bob',
      'tokenizer ready: 512 tokens',
      'password field focused',
      'GET https://api.example/items?page=2&sort=asc 200 31 ms',
    ];
    for (const line of ordinary) expect(clean(line)).toBe(line);
  });

  it("hides a password's other names, a signature, a code or signature in a link, and a link's password", () => {
    const clean = (s: string) => redactLog(DEFAULT_POLICY, s);
    const hidden = {
      'GET https://app.example/cb?code=4/0AeanS0SECRET&state=ok 200':
        'GET https://app.example/cb?code=•••&state=ok 200',
      'GET https://cdn.example/f.png?Expires=1&sig=SECRETSIG&x=1':
        'GET https://cdn.example/f.png?Expires=1&sig=•••&x=1',
      'signature=SECRETSIG99 ok': 'signature=••• ok',
      'connecting to https://bob:hunter2@db.example/x':
        'connecting to https://bob:•••@db.example/x',
      'pwd=hunter2 next': 'pwd=••• next',
      'passphrase: "correct horse"': 'passphrase: "•••"',
      'credential=SECRETVALUE99&x=1': 'credential=•••&x=1',
      'aws_credentials: SECRETVALUE99': 'aws_credentials: •••',
      'api key: SECRETVALUE99': 'api key: •••',
      '{"token": {"value": "ya29.SECRET", "expiry": 3600}, "ok": true}':
        '{"token": •••, "ok": true}',
      'secret_key_base: 9f8e7d6c5b4a32109f8e7d6c5b4a3210': 'secret_key_base: •••',
      'SECRET_KEY_BASE=9f8e7d6c5b4a3210 rails': 'SECRET_KEY_BASE=••• rails',
      '{"code": "4/0AeanS0SECRETVALUE99", "state": "ok"}': '{"code": "•••", "state": "ok"}',
      'sig: Zm9vYmFyYmF6cXV4MTIzNDU2 end': 'sig: ••• end',
    };
    for (const [line, shown] of Object.entries(hidden)) expect(clean(line)).toBe(shown);
    const ordinary = [
      '{"statusCode": 200, "errorCode": 5} encode=utf8',
      'GET https://example.com:8080/a@b 200',
      'mailto:bob@example.com from host:8080',
      'GET https://api.example/items?zipcode=12345 200',
      '{"code": 404, "message": "not found"} code: "ERR_CONNECTION_REFUSED" exit code 1',
      'error_code: E1234567890123456789 secretary: Jane, 3 tokens: {"used": 2}',
      'code: com.example.app2.Main sig: v2',
    ];
    for (const line of ordinary) expect(clean(line)).toBe(line);
  });

  it("hides a one-time code, a PIN, a private key, a JWT and a Google key, and shows an error's name and what is none", () => {
    const clean = (s: string) => redactLog(DEFAULT_POLICY, s);
    const hidden = {
      'otp=123456 sent': 'otp=••• sent',
      'pin: 4821': 'pin: •••',
      '{"private_key": "-----BEGIN PRIVATE KEY-----\\nMIIEvQIBADANBg", "id": 1}':
        '{"private_key": "•••", "id": 1}',
      '{"pin": 4821}': '{"pin": •••}',
      'jwt: abc': 'jwt: •••',
      'maps key=AIzaSyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q ok': 'maps key=••• ok',
    };
    for (const [line, shown] of Object.entries(hidden)) expect(clean(line)).toBe(shown);
    const ordinary = [
      'pwd: /Users/me/project PWD=/home/u',
      'pass: 3 of 4, spin: 2',
      'fetch credentials: include, secret: false, apiKey: null, sessionId=12',
      '{"secret": false, "apiKey": null}',
      'code=ERR_NETWORK_CHANGED_1234567',
      '{"code": "ERR_HTTP2_PROTOCOL_ERROR"}',
    ];
    for (const line of ordinary) expect(clean(line)).toBe(line);
  });
});

describe('crashes', () => {
  it('gives a bounded summary and the file', async () => {
    const device = new FakeDevice();
    device.crashReports = [
      {
        at: '2026-11-02 23:59:33',
        reason: 'APP CRASH(EXCEPTION)',
        detail: `java.lang.Boom\n${'at x\n'.repeat(1_000)}`,
        file: '/tmp/report.txt',
      },
    ];
    const { call } = await connect(device);
    const r = await call('read_logs', { source: 'crashes' });
    expect(r.text).toContain('APP CRASH(EXCEPTION)');
    expect(r.text).toContain('file: /tmp/report.txt');
    expect(r.text.length).toBeLessThan(1_600);
    expect(CrashesOut.parse(r.structuredContent).reports).toHaveLength(1);
  });

  it('says so when an action killed the app, with the reason', async () => {
    const device = new FakeDevice();
    const { call } = await connect(device);
    await call('read_screen');
    const read = device.current.bind(device);
    let gone = true;
    device.current = () => {
      const t = read();
      if (gone) t.windows = t.windows.filter((w) => w.pkg !== 'dev.app');
      return t;
    };
    device.running = false;
    device.permissionUp = true; // another window in front, the app's process gone
    device.crashReports = [{ at: 'now', reason: 'APP CRASH(EXCEPTION)', file: '/tmp/report.txt' }];
    const r = await call('tap_screen', { x: 5, y: 2390 });
    expect(r.text).toContain('the app died: APP CRASH(EXCEPTION) (/tmp/report.txt)');
    // refused: the touch went out, and the app it was for is gone
    expect(r).toMatchObject({
      isError: true,
      structuredContent: { code: 'APP_NOT_RUNNING', dispatched: true },
    });
    // it died once: an action after that, with it still gone, says nothing more of it
    device.crashReports = [];
    expect((await call('tap_screen', { x: 5, y: 2390 })).text).not.toContain('the app died');
    // back in front, then gone with no report
    gone = false;
    device.running = true;
    device.permissionUp = false;
    await call('read_screen');
    gone = true;
    device.running = false;
    device.permissionUp = true;
    const again = await call('tap_screen', { x: 5, y: 2390 });
    expect(again.text).toContain(
      'the app died: its process is gone, and no crash report says why yet',
    );
    // a report may come later, and crashes reads it then
    expect(again.text).toContain(
      'crashes says why it died once the system has written its report, which can take a minute',
    );
  });

  it("says the app died where the device's own read after the touch failed as it died", async () => {
    const device = new FakeDevice();
    const { call } = await connect(device);
    await call('read_screen');
    const act = device.act.bind(device);
    device.act = async (...a: Parameters<FakeDevice['act']>) => {
      await act(...a);
      device.running = false;
      // a simulator writes its report some seconds after the end: none at the first look
      let looked = 0;
      device.crashes = (q) =>
        Promise.resolve({
          reports: (looked++ < 1
            ? []
            : [{ at: 'now', reason: 'EXC_BREAKPOINT SIGTRAP', file: '/tmp/Shop.ips' }]
          ).slice(0, q.limit),
          source: 'fake reports',
        });
      // the runner's read of an app that ended under it
      throw new DeviceError(
        'APP_NOT_RUNNING',
        'the screen could not be read: Lost connection to the application',
      );
    };
    device.logLines = ['Shop: Fatal error: Index out of range'];
    const r = await call('tap_screen', { x: 5, y: 2390 });
    expect(r.text).toContain(
      'the app died: EXC_BREAKPOINT SIGTRAP (/tmp/Shop.ips)\nits last log lines:\nShop: Fatal error: Index out of range',
    );
    expect(r).toMatchObject({ isError: true, structuredContent: { code: 'APP_NOT_RUNNING' } });
  });

  it('says no app died of one a link opened another app over, where it never ran', async () => {
    const device = new FakeDevice();
    device.running = false;
    device.current = ((orig) => () => {
      const t = orig();
      t.windows = t.windows.filter((w) => w.pkg !== 'dev.app');
      return t;
    })(device.current.bind(device));
    device.permissionUp = true; // another app in front, and the selected one never started
    const { call } = await connect(device);
    const r = await call('open_link', { url: 'https://example.com' });
    expect(r.text).not.toContain('the app died');
    expect(r.isError).toBeFalsy();
    // a launch of it that leaves it gone, with no report, is a death at its start
    const launched = await call('launch_app');
    expect(launched.text).toContain(
      'the app died: its process is gone, and no crash report says why yet',
    );
  });

  /** The system's launch came back, and the app ended before it was in front: the home screen stays. */
  const diesAsItStarts = (device: FakeDevice, died: () => void = () => undefined) => {
    const launch = device.launch.bind(device);
    device.launch = async (pkg) => {
      await launch(pkg);
      device.permissionUp = true;
      device.running = false;
      device.current = ((orig) => () => {
        const t = orig();
        t.windows = t.windows.filter((w) => w.pkg !== 'dev.app');
        return t;
      })(device.current.bind(device));
      died();
      // the launch waits for the app to come in front, which it never does
      await new Promise((r) => setTimeout(r, 15_000));
    };
  };

  it('says an app that died as it started died, with read none and with another app selected', async () => {
    const device = new FakeDevice();
    const { call } = await connect(device);
    await call('read_screen');
    // its report is written at once
    diesAsItStarts(device, () => (reported = Date.now()));
    let reported = Infinity;
    device.crashes = (q) =>
      Promise.resolve({
        reports:
          (q.since ?? 0) <= reported
            ? [{ at: 'now', reason: 'EXC_CRASH SIGABRT', file: '/tmp/Shop.ips' }]
            : [],
        source: 'fake reports',
      });
    // the line that says why, whole: its reason came cut at 200 characters
    const why =
      "2026-11-14 09:23:31.337 Df Wikipedia[21835:1ea4688] (CoreFoundation) *** Terminating app due to uncaught exception 'NSInvalidArgumentException', reason: '*** -[NSURL initFileURLWithPath:isDirectory:]: nil string parameter'";
    device.logLines = [why];
    const r = await call('launch_app', { read: 'none' });
    expect(r).toMatchObject({ isError: true, structuredContent: { code: 'APP_NOT_RUNNING' } });
    expect(r.text).toContain(
      `the app died: EXC_CRASH SIGABRT (/tmp/Shop.ips)\nits last log lines:\n${why}\n`,
    );
    // the app launched is the one looked at, not the one selected
    await call('use_device', { device: device.serial, app: 'dev.other' });
    expect((await call('launch_app', { app: 'dev.app' })).text).toContain(
      'the app died: EXC_CRASH',
    );
  });

  it("asks for the app's own report, and says none will come where the system keeps no more", async () => {
    const device = new FakeDevice();
    const { call } = await connect(device);
    await call('read_screen');
    diesAsItStarts(device);
    const unkept =
      'this Mac holds 25 crash reports of Shop, and macOS saves none past 25: a crash now leaves no report. Move Shop-*.ips out of ~/Library/Logs/DiagnosticReports, and the next one is kept';
    const asked: CrashesQuery[] = [];
    device.crashes = (q) => {
      asked.push(q);
      return Promise.resolve({ reports: [], source: 'fake reports', note: unkept, unkept });
    };
    const r = await call('launch_app', { read: 'none' });
    expect(r).toMatchObject({ isError: true, structuredContent: { code: 'APP_NOT_RUNNING' } });
    expect(r.text).toContain(
      `the app died: its process is gone, and no crash report says why: ${unkept}`,
    );
    // none is waited for, nor promised
    expect(r.text).not.toContain('can take a minute');
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((q) => q.own)).toBe(true);
  });

  it('says so when the system restarted the app at once, only with a report to go by', async () => {
    const device = new FakeDevice();
    device.pid = '100';
    device.appPid = device.fakePid;
    const { call } = await connect(device);
    await call('read_screen');
    expect((await call('tap_screen', { x: 5, y: 2390 })).text).not.toContain('the app died');
    device.pid = '200';
    device.crashReports = [{ at: 'now', reason: 'APP CRASH(NATIVE)' }];
    const r = await call('tap_screen', { x: 5, y: 2390 });
    expect(r).toMatchObject({
      isError: true,
      structuredContent: { code: 'APP_NOT_RUNNING', dispatched: true },
    });
    // a launch starts a new process on purpose, and no report means no death
    device.crashReports = [];
    await call('launch_app');
    device.pid = '300';
    expect((await call('tap_screen', { x: 5, y: 2390 })).text).not.toContain('the app died');
  });

  it('tells a crash the first action after a launch that read nothing set off, where a read of the process beside it saw the restart', async () => {
    const device = new FakeDevice();
    device.pid = '100';
    // as adb's: the read of the process answers once the tap it ran beside has crashed the app and the system restarted it
    device.appPid = () => new Promise((r) => setTimeout(() => r(device.pid), 50));
    const act = device.act.bind(device);
    device.act = (a, o) => {
      device.pid = '200';
      return act(a, o);
    };
    device.crashReports = [{ at: 'now', reason: 'APP CRASH(EXCEPTION)' }];
    const { call } = await connect(device);
    await call('launch_app', { read: 'none' });
    const r = await call('tap_screen', { x: 5, y: 2390 });
    expect(r).toMatchObject({
      isError: true,
      structuredContent: { code: 'APP_NOT_RUNNING', dispatched: true },
    });
  });

  it("takes the app's process after an action from the action's own answer, and asks for it only where an agent has none", async () => {
    const device = new FakeDevice();
    device.pid = '100';
    let asked = 0;
    device.appPid = () => {
      asked++;
      return Promise.resolve(device.pid);
    };
    // as the agent's: the process of the app named, once the action is over
    const act = device.act.bind(device);
    const naming: typeof act = async (a, o) => ({
      ...(await act(a, o)),
      ...(o?.pidOf && { pid: Number(device.pid ?? 0) }),
    });
    device.act = naming;
    const { call } = await connect(device);
    await call('read_screen');
    // the first action asks once, before it, as nothing knew the process then
    await call('tap_screen', { x: 5, y: 2390 });
    expect(asked).toBe(1);
    await call('tap_screen', { x: 5, y: 2390 });
    expect(asked).toBe(1);
    // the system restarted it at once: the answer names another process, and the report says why
    device.pid = '200';
    device.crashReports = [{ at: 'now', reason: 'APP CRASH(NATIVE)' }];
    const died = await call('tap_screen', { x: 5, y: 2390 });
    expect(died).toMatchObject({
      isError: true,
      structuredContent: { code: 'APP_NOT_RUNNING', dispatched: true },
    });
    expect(asked).toBe(1);
    device.crashReports = [];
    // a batch's steps that read nothing take it from their answers too
    const tap = { tool: 'tap_screen', x: 5, y: 2390 };
    device.calls = [];
    expect((await call('run_steps', { steps: [tap, tap, tap] })).isError).toBeFalsy();
    const named = device.calls
      .filter((c) => c.name === 'act')
      .map((c) => (c.args[1] as { pidOf?: string }).pidOf);
    expect(named).toEqual(['dev.app', 'dev.app', 'dev.app']);
    expect(asked).toBe(1);
    // an older agent, which names none: asked after the action, as before
    device.act = act;
    await call('tap_screen', { x: 5, y: 2390 });
    expect(asked).toBe(2);
  });

  it('says so when the app has no process left after an action, though its screen is still the one in front', async () => {
    const device = new FakeDevice();
    device.pid = '100';
    device.appPid = device.fakePid;
    const { call } = await connect(device);
    await call('read_screen');
    // the tap crashes it: the system's "keeps stopping" stands over the app's last screen, its process gone
    const act = device.act.bind(device);
    device.act = (a, o) => {
      device.pid = undefined;
      return act(a, o);
    };
    device.crashReports = [{ at: 'now', reason: 'APP CRASH(EXCEPTION)' }];
    const r = await call('tap_screen', { x: 5, y: 2390 });
    expect(r).toMatchObject({
      isError: true,
      structuredContent: { code: 'APP_NOT_RUNNING', dispatched: true },
    });
  });

  it('says nothing of the sort when the app only went to the background', async () => {
    const device = new FakeDevice();
    const { call } = await connect(device);
    await call('read_screen');
    device.permissionUp = true;
    const r = await call('tap_screen', { x: 5, y: 2390 });
    expect(r.text).not.toContain('the app died');
  });

  it('says where it could not read whether the app still runs, as no death is then known', async () => {
    const device = new FakeDevice();
    const { call } = await connect(device);
    await call('read_screen');
    device.permissionUp = true;
    device.appRunning = () => Promise.reject(new Error('adb: device offline'));
    const r = await call('tap_screen', { x: 5, y: 2390 });
    expect(r.text).not.toContain('the app died');
    expect(r.text).toContain(
      'not checked for a crash: could not read whether it still runs: adb: device offline',
    );
    // said once: an answer after a look that read is clean
    device.appRunning = () => Promise.resolve(true);
    expect((await call('tap_screen', { x: 5, y: 2390 })).text).not.toContain('not checked');
  });
});

describe('audit', () => {
  // each test's own last scans, so that none compares with another's
  beforeEach(() => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-audit-')));
  });
  afterEach(() => vi.unstubAllEnvs());

  const contrast: AuditIssue = {
    type: 'contrast',
    rule: 'text-contrast',
    message: 'text contrast',
    b: [0, 100, 1080, 200] as [number, number, number, number],
    element: { c: 'android.widget.TextView', t: 'Ana sayfa' },
    source: 'appdyno' as const,
    measured: { kind: 'contrast', ratio: 2.1, fg: '#999999', bg: '#FFFFFF', colours: 'pixels' },
  };
  const observed =
    (issues: AuditIssue[], engine: 'platform' | 'rules' = 'rules') =>
    () =>
      Promise.resolve({ engine, truncated: false, elapsedMs: 3, issues });

  it('gives the findings in words and in structure, with what was not tested and no verdict on the app', async () => {
    const device = new FakeDevice();
    device.audit = observed([
      contrast,
      // a field filled is named by its label, as a read names it, not by what it holds
      {
        type: 'hitRegion',
        rule: 'target-size',
        message: 'touch target',
        element: { c: 'android.widget.EditText', d: 'Find a stop', t: 'Harbour Road' },
        source: 'appdyno',
        measured: { kind: 'target', width: 40, height: 40, unit: 'dp', hit: 'view-bounds' },
      },
    ]);
    const { call } = await connect(device);
    const r = await call('check_screen', { check: 'accessibility' });
    const lines = r.text.split('\n');
    expect(lines[0]).toBe(
      'WCAG 2.2 AA, this screen: 1 failed, 0 for a person; 8 of 55 criteria tested, 47 not. Not a conformance result.',
    );
    expect(lines[1]).toMatch(
      /^F [0-9a-z]{4} 1\.4\.3 likely 2\.1:1 #999999 on #FFFFFF "Ana sayfa"$/,
    );
    expect(lines[2]).toBe('also: platform 1 (under 48 dp: "Find a stop")');
    expect(lines.at(-1)).toBe(
      'not tested: 1.2.* 1.3.2-5 1.4.1-2,4-5,10,12-13 2.1.* 2.2.* 2.3.1 2.4.1-5,7,11 2.5.1-4,7 3.1.* 3.2.* 3.3.1,3-4,7-8 4.1.3',
    );
    expect(r.structuredContent).toMatchObject({
      engine: 'rules',
      truncated: false,
      standard: 'wcag22-aa',
      failed: 1,
      cantTell: 0,
      tested: ['1.1.1', '1.3.1', '1.4.3', '1.4.11', '2.4.6', '2.5.8', '3.3.2', '4.1.2'],
      issues: [
        {
          rule: 'text-contrast',
          outcome: 'failed',
          confidence: 'likely',
          class: 'wcag',
          criteria: ['1.4.3'],
          advisory: ['1.4.6'],
          label: 'Ana sayfa',
          x: 540,
          y: 150,
        },
        { rule: 'target-size', class: 'platform', criteria: [], label: 'Find a stop' },
      ],
    });
  });

  it('folds more than three of one rule into a line, and the same place once with how many', async () => {
    const device = new FakeDevice();
    const nameless = {
      type: 'sufficientElementDescription' as const,
      rule: 'name',
      message: 'clickable element without any text or content description',
      b: [0, 400, 1080, 600] as [number, number, number, number],
      source: 'appdyno' as const,
    };
    device.audit = observed([
      ...Array.from({ length: 12 }, () => nameless),
      { ...nameless, b: [0, 0, 10, 10] },
    ]);
    const { call } = await connect(device);
    const r = await call('check_screen', { check: 'accessibility' });
    expect(r.text.split('\n')[1]).toBe('F 13 name (4.1.2): at 540,500 ×12 at 5,5');
    const { issues } = r.structuredContent as { issues: { id: string }[] };
    expect(issues).toHaveLength(13);
    expect(new Set(issues.map((f) => f.id)).size).toBe(13);
  });

  it('says the same finding at one place once with how many, where its rule has too few to fold', async () => {
    const device = new FakeDevice();
    const nameless = {
      type: 'sufficientElementDescription' as const,
      rule: 'name',
      message: 'clickable element without any text or content description',
      b: [0, 400, 1080, 600] as [number, number, number, number],
      source: 'appdyno' as const,
    };
    device.audit = observed([nameless, nameless, { ...nameless, b: [0, 0, 10, 10] }]);
    const { call } = await connect(device);
    const r = await call('check_screen', { check: 'accessibility' });
    const lines = r.text.split('\n').filter((l) => l.startsWith('F '));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/ at 540,500 ×2$/);
    expect(lines[1]).toMatch(/ at 5,5$/);
    expect((r.structuredContent as { issues: unknown[] }).issues).toHaveLength(3);
  });

  it('counts against the standard asked for, and says what changed since the last scan of the app', async () => {
    const device = new FakeDevice();
    device.audit = observed([contrast]);
    const { call } = await connect(device);
    const first = await call('check_screen', { check: 'accessibility', standard: 'wcag20-aa' });
    expect(first.text.split('\n')[0]).toMatch(
      /^WCAG 2\.0 AA, this screen: 1 failed, 0 for a person; 6 of 38 criteria/,
    );
    const [id] = (first.structuredContent as { issues: { id: string }[] }).issues.map((f) => f.id);
    // one the device cut short is missing what it dropped: not compared, nor kept to compare the next with
    device.audit = () =>
      Promise.resolve({ engine: 'rules', truncated: true, elapsedMs: 3, issues: [] });
    const cut = await call('check_screen', { check: 'accessibility', standard: 'wcag20-aa' });
    expect(cut.text).not.toContain('since the last scan');
    expect(cut.structuredContent).toMatchObject({ truncated: true });
    device.audit = observed([]);
    const again = await call('check_screen', { check: 'accessibility', standard: 'wcag20-aa' });
    expect(again.text).toContain(`: fixed ${String(id)}; still failing none; new none; gone none`);
  });

  it('says a setting the device did not take was not set, and audits the screen once', async () => {
    const device = new FakeDevice();
    let asked = 0;
    device.audit = () => {
      asked++;
      return observed([])();
    };
    const { call } = await connect(device);
    const r = await call('check_screen', { check: 'accessibility', settings: ['dark'] });
    expect(r.text).toContain(
      'settings: dark on not set (the device reads it as before); all put back',
    );
    expect(asked).toBe(1);
    expect(r.structuredContent).toMatchObject({
      sweep: { ran: [{ setting: 'dark', value: 'on', outcome: 'not-set' }], notRestored: [] },
    });
  });

  it("keeps a scan's whole detail in dir, and says where", async () => {
    const out = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-scan-')));
    const device = new FakeDevice();
    device.audit = observed([contrast]);
    const { call } = await connect(device, { writeDirs: [out] });
    const r = await call('check_screen', { check: 'accessibility', dir: out });
    const files = (r.structuredContent as { files: { scan: string } }).files;
    expect(r.text).toContain(`\nfull detail: ${dirname(files.scan)}/scan.json`);
    const kept = JSON.parse(readFileSync(files.scan, 'utf8')) as {
      statement: string;
      criteria: { sc: string; en301549?: unknown }[];
    };
    expect(kept.statement).toContain('These are automated checks of what was on the screen.');
    expect(kept.criteria.find((c) => c.sc === '1.4.3')?.en301549).toBeDefined();
  });

  it('compares with a baseline file, and writes one with accessibility_baseline alone, inside the folders it writes in', async () => {
    const out = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-baseline-')));
    const file = join(out, '.appdyno', 'a11y-baseline.json');
    const target: AuditIssue = {
      type: 'hitRegion',
      rule: 'target-size',
      message: 'touch target',
      element: { c: 'android.widget.EditText', d: 'Find a stop', t: 'Harbour Road' },
      source: 'appdyno',
      measured: { kind: 'target', width: 40, height: 40, unit: 'dp', hit: 'view-bounds' },
    };
    let asked = 0;
    const device = new FakeDevice();
    const audits = (issues: AuditIssue[]) =>
      (device.audit = () => {
        asked++;
        return observed(issues)();
      });
    audits([contrast]);
    const { call } = await connect(device, { writeDirs: [out] });
    expect((await call('check_screen', { check: 'accessibility', baseline: file })).text).toMatch(
      /^NOT_FOUND: no accessibility baseline .*\nhint: check_screen with check accessibility_baseline and baseline writes it/,
    );
    const elsewhere = join(realpathSync(tmpdir()), 'appdyno-not-a-write-folder.json');
    const refused = await call('check_screen', {
      check: 'accessibility_baseline',
      baseline: elsewhere,
    });
    expect(refused.text).toMatch(/^POLICY_DENIED: /);
    // a file there that is no baseline is not written over
    const other = join(out, 'package.json');
    writeFileSync(other, '{"name": "shop"}\n');
    const notOne = await call('check_screen', { check: 'accessibility_baseline', baseline: other });
    expect(notOne.text).toMatch(/^INVALID_ARGUMENT: .*package\.json: /);
    expect(readFileSync(other, 'utf8')).toBe('{"name": "shop"}\n');
    expect(asked).toBe(0);

    const wrote = await call('check_screen', { check: 'accessibility_baseline', baseline: file });
    expect(wrote.text.split('\n')[1]).toBe(
      `${file} written: 1 put in, 0 taken out; known 1; waived 0`,
    );
    const text = readFileSync(file, 'utf8');
    expect(JSON.parse(text)).toMatchObject({
      version: 1,
      findings: [
        { platform: 'android', app: 'dev.app', rule: 'text-contrast', criteria: ['1.4.3'] },
      ],
      waivers: [],
    });
    expect(text).not.toContain('Ana sayfa');
    expect(text).not.toContain(device.serial);

    // a finding beside the known one is new, listed first and alone, and the known one counted
    audits([contrast, target]);
    const again = await call('check_screen', { check: 'accessibility', baseline: file });
    expect(again.text).toContain(`\nagainst ${file}: new 1; known 1; waived 0\n`);
    expect(again.text).toContain('also: platform 1 (under 48 dp: "Find a stop")');
    expect(again.text).not.toMatch(/\nF \w+ 1\.4\.3/);
    expect(again.structuredContent).toMatchObject({
      failed: 1,
      issues: [
        { rule: 'target-size', baseline: 'new' },
        { rule: 'text-contrast', baseline: 'known' },
      ],
      baseline: { file, new: [expect.any(String)], known: 1, waived: 0, fixed: [], expired: [] },
    });
    expect(readFileSync(file, 'utf8')).toBe(text);

    // gone from the screen it was on, the known one is fixed, and the file stays until a write takes it out
    const [{ id }] = (JSON.parse(text) as { findings: [{ id: string }] }).findings;
    audits([]);
    const fixed = await call('check_screen', { check: 'accessibility', baseline: file });
    expect(fixed.text).toContain(
      `\nagainst ${file}: new 0; known 0; waived 0; fixed ${id}, in it and gone now: accessibility_baseline takes them out`,
    );
    expect(readFileSync(file, 'utf8')).toBe(text);
    const shrunk = await call('check_screen', { check: 'accessibility_baseline', baseline: file });
    expect(shrunk.text).toContain(`\n${file} written: 0 put in, 1 taken out; known 0; waived 0`);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ findings: [], waivers: [] });
  });

  it('hides an e-mail address and a token an identifier holds from the baseline git keeps, though no secret of the run', async () => {
    const out = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-baseline-')));
    const file = join(out, 'a11y-baseline.json');
    const email = 'ayse.yilmaz@example.com';
    const jwt =
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';
    const ids = [`row_${email}`, `session_${jwt}`, 'price_note'];
    const at = (k: number): [number, number, number, number] => [
      0,
      100 + 200 * k,
      1080,
      200 + 200 * k,
    ];
    const device = new FakeDevice();
    device.fixture = tree(
      ids.map((id, k) => ({ t: 'Ana sayfa', id: `dev.app:id/${id}`, b: at(k) })),
    );
    device.audit = observed(ids.map((_, k) => ({ ...contrast, b: at(k) })));
    const { call } = await connect(device, { writeDirs: [out] });
    const shown = await call('check_screen', { check: 'accessibility_baseline', baseline: file });
    expect(shown.text).toContain(`${file} written: 3 put in, 0 taken out; known 3; waived 0`);
    const text = readFileSync(file, 'utf8');
    expect(text).not.toContain(email);
    expect(text).not.toContain('eyJ');
    const anchors = (JSON.parse(text) as { findings: { anchor: string }[] }).findings.map(
      (f) => f.anchor,
    );
    expect(anchors.sort()).toEqual(['#price_note', '#session_•••', '#•••']);
    // matched so hidden: the same screen is known, and written again changes no byte
    const again = await call('check_screen', { check: 'accessibility', baseline: file });
    expect(again.text).toContain(`against ${file}: new 0; known 3; waived 0`);
    await call('check_screen', { check: 'accessibility_baseline', baseline: file });
    expect(readFileSync(file, 'utf8')).toBe(text);
  });
});
