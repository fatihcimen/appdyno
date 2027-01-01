import type { CrashesQuery, Device } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { boundLines } from '../src/diagnose.js';
import { DEFAULT_POLICY, redactLog } from '../src/policy.js';
import { CrashesOut, LogsOut } from '../src/diagnose-schemas.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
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

  it('says whether the lines that slow an app are followed, and how to have them', async () => {
    const device = new FakeDevice();
    device.logNote = 'the log is kept from 10:42:06: earlier lines were not seen';
    const { call } = await connect(device);
    expect((await call('read_logs')).text).not.toContain('info and debug lines');
    device.logFine = false;
    expect((await call('read_logs')).structuredContent).toMatchObject({
      note: `${device.logNote}; info and debug lines are not followed, as they slow the app: level debug follows them`,
    });
    device.logNote = undefined;
    device.logFine = true;
    expect((await call('read_logs', { level: 'debug' })).text).toContain(
      '\ninfo and debug lines are followed, so the app runs slower, until a flow runs or 2 min after the last read at level debug',
    );
  });

  it('says a line the log repeats once, where it came first, with its count and last time', async () => {
    const device = new FakeDevice();
    const busy = '2026-11-18 10:42:07.120 E  App[1:2] [dev.app:net] asked of a link not open';
    device.logLines = [
      busy,
      busy,
      '2026-11-18 10:42:07.300 E  App[1:2] [dev.app:net] the link closed',
      busy.replace('07.120', '09.500'),
      '2026-11-18 10:42:09.700 E  App[1:2] [dev.app:net] the link opened',
    ];
    const { call } = await connect(device);
    const all = await call('read_logs');
    expect(all.text.split('\n')).toEqual([
      '3 lines of dev.app from fake log (2 repeats counted in them)',
      'every line: 2026-11-18, App[1], left out below',
      '10:42:07.120 E  2 [dev.app:net] asked of a link not open ×3, last 10:42:09.500',
      '10:42:07.300 E  2 [dev.app:net] the link closed',
      '10:42:09.700 E  2 [dev.app:net] the link opened',
    ]);
    // what is shown, and how many of the log's lines more it stands for
    expect(LogsOut.parse(all.structuredContent)).toMatchObject({
      lines: 3,
      repeats: 2,
      dropped: 0,
    });
  });

  it('counts by limit what is shown, and keeps a line that came again lately however early it came first', async () => {
    const device = new FakeDevice();
    const at = (s: number, words: string) =>
      `12-31 12:00:${String(s).padStart(2, '0')}.000  4242  4242 E App: ${words}`;
    device.logLines = [
      at(1, 'noise'),
      at(2, 'old'),
      at(3, 'crashed'),
      at(4, 'noise'),
      at(5, 'noise'),
    ];
    const { call } = await connect(device);
    const two = await call('read_logs', { limit: 2 });
    expect(two.text.split('\n')).toEqual([
      '2 lines of dev.app from fake log (2 repeats counted in them, 1 older line left out)',
      `${at(1, 'noise')} ×3, last 12:00:05.000`,
      at(3, 'crashed'),
    ]);
    expect(two.structuredContent).toMatchObject({ lines: 2, repeats: 2, dropped: 1 });
    // so the device is asked for more of its log than are shown, where only a count bounds what it reads
    expect(device.logAsked?.maxLines).toBeGreaterThan(1_000);
  });

  it("keeps the app's own lines where not all fit, before those the system's libraries write in its process", async () => {
    const device = new FakeDevice();
    const at = (s: number, words: string) =>
      `12-31 12:00:${String(s).padStart(2, '0')}.000  4242  4242 E ${words}`;
    device.logLines = [
      at(1, 'Cart: no such item'),
      at(2, 'Gfx: no switch'),
      at(3, 'Cart: total is off'),
      at(4, 'Gfx: no file'),
      at(5, 'Gfx: no node'),
    ];
    device.logSystem = [false, true, false, true, true];
    const { call } = await connect(device);
    const three = await call('read_logs', { limit: 3 });
    expect(three.text.split('\n')).toEqual([
      "3 lines of dev.app from fake log (2 lines of the system's libraries left out)",
      'every line: 12-31, pid 4242, left out below',
      '12:00:01.000 4242 E Cart: no such item',
      '12:00:03.000 4242 E Cart: total is off',
      '12:00:05.000 4242 E Gfx: no node',
    ]);
    expect(three.structuredContent).toMatchObject({ lines: 3, dropped: 2 });
    // the app's own past the limit go as before, by age, and both are said
    expect((await call('read_logs', { limit: 1 })).text.split('\n')[0]).toBe(
      "1 line of dev.app from fake log (1 older line and 3 lines of the system's libraries left out)",
    );
    // and one asked for by its words is found whoever wrote it
    expect((await call('read_logs', { contains: 'no file' })).text).toContain('Gfx: no file');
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
      '<a href="https://cdn.example/f?e=1&amp;sig=SECRETSIG">':
        '<a href="https://cdn.example/f?e=1&amp;sig=•••">',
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

  it("hides a one-time code, a PIN, a private key, a JWT, a Google key and a Figma token, and shows an error's name and what is none", () => {
    const clean = (s: string) => redactLog(DEFAULT_POLICY, s);
    const hidden = {
      'otp=123456 sent': 'otp=••• sent',
      'pin: 4821': 'pin: •••',
      '{"private_key": "-----BEGIN PRIVATE KEY-----\\nMIIEvQIBADANBg", "id": 1}':
        '{"private_key": "•••", "id": 1}',
      '{"pin": 4821}': '{"pin": •••}',
      'jwt: abc': 'jwt: •••',
      'maps key=AIzaSyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q ok': 'maps key=••• ok',
      'figma figd_Ab1-x_Yz9KQm2wLp0 ok': 'figma ••• ok',
      'GET /v1/files/K (figd_Ab1-x_Yz9KQm2wLp0)': 'GET /v1/files/K (•••)',
    };
    for (const [line, shown] of Object.entries(hidden)) expect(clean(line)).toBe(shown);
    const ordinary = [
      'pwd: /Users/me/project PWD=/home/u',
      'pass: 3 of 4, spin: 2',
      'fetch credentials: include, secret: false, apiKey: null, sessionId=12',
      '{"secret": false, "apiKey": null}',
      'code=ERR_NETWORK_CHANGED_1234567',
      '{"code": "ERR_HTTP2_PROTOCOL_ERROR"}',
      'configd_loaded figd_ alone',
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

  it('gives the newest crash whole and each older one in a line, with the name of its file', async () => {
    const device = new FakeDevice();
    const report = (n: number, dir = '/state/crashes') => ({
      at: `2026-11-02 23:59:3${n}`,
      reason: 'APP CRASH(EXCEPTION)',
      detail: `java.lang.Boom: no ${n}\nat Main.kt:${n}`,
      file: `${dir}/${n}.txt`,
    });
    device.crashReports = [
      report(3),
      { ...report(2), symbolicated: '/state/crashes/2.symbolicated.txt' },
      report(1, '/elsewhere'),
      { at: '2026-11-02 23:59:30', reason: 'SIGNALED' },
    ];
    const { call } = await connect(device);
    const r = await call('read_logs', { source: 'crashes' });
    expect(r.text.split('\n').slice(1, 9)).toEqual([
      '2026-11-02 23:59:33 APP CRASH(EXCEPTION)',
      '  file: /state/crashes/3.txt',
      '  | java.lang.Boom: no 3',
      '  | at Main.kt:3',
      '3 older, their files beside it:',
      '  2026-11-02 23:59:32 APP CRASH(EXCEPTION): java.lang.Boom: no 2 (2.txt, named: 2.symbolicated.txt)',
      '  2026-11-02 23:59:31 APP CRASH(EXCEPTION): java.lang.Boom: no 1 (/elsewhere/1.txt)',
      '  2026-11-02 23:59:30 SIGNALED',
    ]);
    const { reports } = CrashesOut.parse(r.structuredContent);
    expect(reports.map((c) => c.detail)).toEqual([
      'java.lang.Boom: no 3\nat Main.kt:3',
      'java.lang.Boom: no 2',
      'java.lang.Boom: no 1',
      undefined,
    ]);
    expect(reports.map((c) => c.file)).toEqual([
      '/state/crashes/3.txt',
      '/state/crashes/2.txt',
      '/elsewhere/1.txt',
      undefined,
    ]);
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
    const r = await call('tap_screen', { selector: { text: 'Form' } });
    // the touch is named, though its own answer was lost with the app
    expect(r.text).toMatch(/^APP_NOT_RUNNING: tapped \S+ "Form"; the app died: EXC_BREAKPOINT/);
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

  it('says an app a launch started died under a touch, with another app selected', async () => {
    const d = new FakeDevice();
    d.crashReports = [{ at: 'now', reason: 'fatal: no such row', file: '/tmp/report.txt' }];
    let front = 'dev.app';
    const shown = d.current.bind(d);
    d.current = () => {
      const t = shown();
      for (const w of t.windows) w.pkg = front;
      return t;
    };
    d.launch = (pkg) => ((front = pkg), Promise.resolve());
    const { call } = await connect(d);
    await call('read_screen');
    await call('launch_app', { app: 'dev.other' });
    const act = d.act.bind(d);
    d.act = (a, o) => {
      front = 'launcher';
      d.running = false;
      return act(a, o);
    };
    const r = await call('tap_screen', { selector: { text: 'Form' } });
    expect([r.isError, r.text.split('\n')[0]]).toEqual([
      true,
      expect.stringMatching(
        /^APP_NOT_RUNNING: tapped \S+ "Form"; the app died: fatal: no such row/,
      ),
    ]);
  });

  it("asks for the app's own report, and last for a crash the system wrote none of", async () => {
    const device = new FakeDevice();
    const { call } = await connect(device);
    await call('read_screen');
    diesAsItStarts(device);
    const asked: CrashesQuery[] = [];
    device.crashes = (q) => {
      asked.push(q);
      const reports = [
        { at: 'now', reason: 'Cart.swift:40: Fatal error: no such row', unkept: true as const },
      ];
      return Promise.resolve({ reports: q.quick ? [] : reports, source: 'fake reports' });
    };
    const r = await call('launch_app', { read: 'none' });
    expect(r).toMatchObject({ isError: true, structuredContent: { code: 'APP_NOT_RUNNING' } });
    expect(r.text).toContain('the app died: Cart.swift:40: Fatal error: no such row');
    // no report is promised, nor sent for
    expect(r.text).not.toContain('can take a minute');
    expect(r.text).toContain('why it died is above');
    expect(r.text).toContain('the system wrote no report of it');
    expect(r.text).not.toContain('has the whole report');
    expect(asked.every((q) => q.own)).toBe(true);
    // the system's log takes a second to read: it is asked once, when no report has come
    expect(asked.map((q) => q.quick)).toEqual([true, true, true, undefined]);
  });

  it("does not wait for the system's log under a step that failed in an app that runs on", async () => {
    const device = new FakeDevice();
    const { call } = await connect(device);
    await call('read_screen');
    const asked: CrashesQuery[] = [];
    device.crashes = (q) => {
      asked.push(q);
      return Promise.resolve({ reports: [], source: 'fake reports' });
    };
    const r = await call('run_steps', {
      steps: [{ tool: 'tap_screen', selector: { text: 'no such button' } }],
    });
    expect(r.isError).toBe(true);
    expect(r.text).not.toContain('the app died');
    expect(asked.map((q) => q.quick)).toEqual([true]);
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

  it('does not try again for the reports of a device too busy to give them in time', async () => {
    const device = new FakeDevice();
    const { call } = await connect(device);
    await call('read_screen');
    let asked = 0;
    device.permissionUp = true;
    device.appRunning = () => Promise.resolve(false);
    device.crashes = () => {
      asked++;
      return Promise.reject(new DeviceError('TIMEOUT', 'the device cut its record short'));
    };
    const r = await call('tap_screen', { x: 5, y: 2390 });
    expect(r.text).toContain('the app died');
    expect(r.text).toContain('no crash report says why yet');
    // the look for the death, and the refusal's own last one
    expect(asked).toBe(2);
  });
});
