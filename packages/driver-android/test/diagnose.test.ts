import { describe, expect, it } from 'vitest';
import { androidCrashes, crashReports, parseDropbox, parseExitInfo } from '../src/crashes.js';
import { conflictHint, holdersIn, PROCESS_LIST } from '../src/holders.js';
import type { Adb } from '../src/adb.js';
import { androidLogs, logcatCommand, markOfLine } from '../src/logs.js';

const line = (pid: number, command: string, user = 'shell') =>
  `${String(pid).padStart(6)} ${user} ${command}`;

describe('who holds UI automation', () => {
  it.each([
    ['com.example.automation.Server --idle-timeout-ms=1800000', 'app_process', /^kill 901$/],
    ['com.example.automation.Server', 'app_process', /^kill 901$/],
    ['app_process /system/bin com.example.automation.Server', 'app_process', /^kill 901$/],
    ['/system/bin/app_process64 / com.example.automation.Server', 'app_process', /^kill 901$/],
    [
      'am instrument -w -r -e session s1 com.example.automation.test/androidx.test.runner.AndroidJUnitRunner',
      'instrumentation',
      /^am force-stop com\.example\.automation$/,
    ],
    ['am instrument -w', 'instrumentation', /^kill 901$/],
    ['com.example.automation.test', 'instrumentation', /^am force-stop com\.example\.automation$/],
    [
      'com.example.automation.test:remote',
      'instrumentation',
      /^am force-stop com\.example\.automation$/,
    ],
    [
      'com.example.uiautomator2.server.test',
      'instrumentation',
      /^am force-stop com\.example\.uiautomator2\.server$/,
    ],
    [
      'com.example.uiautomator2.server',
      'instrumentation',
      /^am force-stop com\.example\.uiautomator2\.server$/,
    ],
    ['uiautomator events', 'uiautomator', /^kill 901$/],
    ['/system/bin/uiautomator dump', 'uiautomator', /^kill 901$/],
    [
      'app_process /system/bin com.android.commands.uiautomator.Launcher events',
      'uiautomator',
      /^kill 901$/,
    ],
  ])('recognises %s', (command, tool, stop) => {
    const ps = ['  PID USER ARGS', line(1, 'init second_stage', 'root'), line(901, command)].join(
      '\n',
    );
    const [h] = holdersIn(ps);
    expect(h).toMatchObject({ tool, pid: 901, command });
    expect(h?.shell).toMatch(stop);
  });

  it('leaves out what holds nothing: others, our agent, the shell that started it, ps itself', () => {
    expect(
      holdersIn(
        [
          line(1, 'init second_stage'),
          line(2, 'zygote64'),
          line(3, 'app_process / dev.appdyno.agent.Main --socket s'),
          line(4, 'sh -c uiautomator events > /dev/null'),
          line(5, 'ps -A -o PID,ARGS'),
          line(6, 'grep uiautomator'),
          line(7, 'com.example.uiautomatorish'),
          line(8, 'com.example.shop'),
          line(9, 'com.Company.Game'),
          line(10, 'com.android.systemui:ui'),
        ].join('\n'),
      ),
    ).toEqual([]);
  });

  it('an instrumented package counts under its own user, as it runs as the app it tests', () => {
    expect(holdersIn(line(901, 'com.example.automation.test', 'u0_a123'))[0]).toMatchObject({
      tool: 'instrumentation',
      shell: 'am force-stop com.example.automation',
    });
  });

  it.each([
    ['an app whose process name looks like a class', 'com.example.games.Puzzle', 'u0_a123'],
    ['an app that runs app_process', 'app_process / com.example.Server', 'u0_a123'],
    ['a system service', 'app_process64 /system/bin com.vendor.daemon.Main', 'root'],
    ['the system', 'com.android.server.Helper', 'system'],
    ['a screen mirror', 'app_process / com.genymobile.scrcpy.Server 2.7', 'shell'],
  ])('--takeover never stops %s', (_, command, user) => {
    expect(holdersIn(line(901, command, user))).toEqual([]);
  });

  it('names one holder once per way to stop it', () => {
    const hs = holdersIn(
      [
        line(10, 'com.example.automation.test'),
        line(11, 'sh -c am instrument -w com.example.automation.test/.R'),
      ].join('\n'),
    );
    expect(hs.map((h) => h.shell)).toEqual(['am force-stop com.example.automation']);
  });

  it('says the exact command, and what to do when no holder is known', () => {
    const hint = conflictHint(holdersIn(line(77, 'uiautomator events')), 'emulator-5612');
    expect(hint).toContain('uiautomator (pid 77)');
    expect(hint).toContain('`uiautomator events`');
    expect(hint).toContain('`adb -s emulator-5612 shell kill 77`');
    expect(hint).toContain('--takeover');
    expect(conflictHint([], 'emulator-5612')).toContain(
      `adb -s emulator-5612 shell ${PROCESS_LIST}`,
    );
  });
});

describe('logs', () => {
  it('asks logcat for the app, the level and the time', () => {
    expect(logcatCommand('42', { since: 1_730_000_000_123, level: 'warn', maxLines: 5 })).toBe(
      "logcat -d --pid=42 -v threadtime -t 1730000000.123 '*:W'",
    );
    expect(logcatCommand('42', { level: 'info', maxLines: 5 })).toContain('-t 5 ');
  });

  it('asks for the time on each line when it is to be placed', () => {
    expect(logcatCommand('42', { level: 'info', maxLines: 5, timed: true })).toContain(
      '-v threadtime -v epoch ',
    );
  });

  it('reads a line as this logcat prints it: indented, with its time and rank', () => {
    expect(
      markOfLine('         1793841365.998  6178  6178 I Choreographer: Skipped 47 frames!'),
    ).toEqual({ at: 1793841365998 });
    expect(markOfLine('1793841366.022  6178  6260 W OpenGLRenderer: Davey!')).toEqual({
      at: 1793841366022,
      level: 'warn',
    });
    expect(markOfLine('1793841366.022  6178  6260 E App: failed')?.level).toBe('error');
    expect(markOfLine('1793841366.022  6178  6260 F libc: Fatal signal')?.level).toBe('error');
  });

  it('gives no place to what is not a line', () => {
    expect(markOfLine('--------- beginning of main')).toBeUndefined();
    expect(markOfLine('11-05 04:16:06.022  6178  6260 I OpenGLRenderer: Davey!')).toBeUndefined();
  });

  // a phone ends a crashed process at once (an emulator's dialog holds it), and may start the app anew
  const FATAL = '11-02 23:59:33.010  6374  6374 E AndroidRuntime: FATAL EXCEPTION: main';
  const afterCrash = (running: string) => {
    const asked: string[] = [];
    const adb = {
      exec: (_serial: string, c: string) => {
        asked.push(c);
        return Promise.resolve(
          c.startsWith('pidof') ? running : c.includes('exit-info') ? EXIT_INFO : `${FATAL}\n`,
        );
      },
    } as unknown as Adb;
    return { adb, asked };
  };
  const query = { app: 'dev.appdyno.fixture', level: 'info' as const, maxLines: 50 };
  /** The count logcat is asked: past the one asked, so that a message it begins inside leaves as many whole ones. */
  const widened = { ...query, maxLines: 250 };

  it('reads what a process wrote as it died, by the pid the system says ended', async () => {
    const { adb, asked } = afterCrash('');
    const r = await androidLogs(adb, 'R1', query);
    expect(r.lines).toEqual([FATAL]);
    expect(r.source).toBe('logcat --pid=6374');
    expect(r.note).toContain('not running');
    expect(asked.at(-1)).toBe(`[ -e /proc/6374 ] || ${logcatCommand('6374', widened)}`);
  });

  it('reads the process that died before the one started after it', async () => {
    const { adb, asked } = afterCrash('7001\n');
    const r = await androidLogs(adb, 'R1', query);
    expect(r.source).toBe('logcat --pid=6374,7001');
    expect(r.note).toBeUndefined();
    expect(asked.at(-1)).toBe(
      `[ -e /proc/6374 ] || ${logcatCommand('6374', widened)}; ${logcatCommand('7001', widened)}`,
    );
  });

  it('reads only the process asked for', async () => {
    const { adb, asked } = afterCrash('');
    const r = await androidLogs(adb, 'R1', { ...query, pid: '42' });
    expect(r.source).toBe('logcat --pid=42');
    expect(asked).toEqual([logcatCommand('42', widened)]);
  });

  // logcat prints each line of one message with the message's own head
  const printed = (lines: string[]) =>
    ({
      exec: (_serial: string, c: string) =>
        Promise.resolve(c.startsWith('pidof') ? '42\n' : lines.join('\n')),
    }) as unknown as Adb;
  const STACK = [
    '11-14 22:59:52.313  4242  4250 E RealImageLoader: Failed to load',
    '11-14 22:59:52.313  4242  4250 E RealImageLoader: java.io.IOException: closed',
    '11-14 22:59:52.313  4242  4250 E RealImageLoader: \tat com.android.internal.os.ZygoteInit.main(ZygoteInit.java:1)',
  ];

  it('gives a message of several lines as one, its lines after the first without their head', async () => {
    const r = await androidLogs(
      printed([
        '11-14 22:59:50.001  4242  4242 I App: started',
        ...STACK,
        '11-14 22:59:53.000  4242  4242 I App: next',
      ]),
      'R1',
      { ...query, since: 1 },
    );
    expect(r.lines).toEqual([
      '11-14 22:59:50.001  4242  4242 I App: started',
      '11-14 22:59:52.313  4242  4250 E RealImageLoader: Failed to load\njava.io.IOException: closed\n\tat com.android.internal.os.ZygoteInit.main(ZygoteInit.java:1)',
      '11-14 22:59:53.000  4242  4242 I App: next',
    ]);
  });

  it("marks what the system's libraries wrote in the app's process, and none of the app's own", async () => {
    const own = ['OkHttp: 500', 'AndroidRuntime: FATAL EXCEPTION: main', 'System.err: closed'];
    // with no tag of its own, a library's line has the process's name, its last 15 characters
    const system = [
      'appdyno.fixture: Invalid resource ID 0x00000000.',
      'ViewRootImplStubImpl: could not find all log switches',
      'FramePredict: registerContentObserver fail',
    ];
    const r = await androidLogs(
      printed([...system, ...own].map((l) => `11-14 22:59:50.001  4242  4242 E ${l}`)),
      'R1',
      { ...query, since: 1 },
    );
    expect(r.system).toEqual([true, true, true, false, false, false]);
    // as a window reads it, with each line's time
    const epoch = [...system, ...own].map((l, i) => `179468520${i}.001  4242  4242 E ${l}`);
    const timed = await androidLogs(printed(['not a line of it', ...epoch]), 'R1', {
      ...query,
      since: 1,
      timed: true,
    });
    expect([timed.lines.length, timed.system]).toEqual([6, r.system]);
  });

  it('tells an app whose tag is its own short id from the runtime, which writes under it too', async () => {
    const said = [
      'org.wikipedia: 2 events sent successfully (202)',
      'org.wikipedia: Link clicked was https://example.test/wiki/A',
      'org.wikipedia: Explicit concurrent mark compact GC freed 11MB AllocSpace bytes',
      'org.wikipedia: Using generational CollectorTypeCMC GC.',
      'org.wikipedia: Invalid resource ID 0x00000000.',
    ];
    const r = await androidLogs(
      printed(said.map((l, i) => `11-14 22:59:5${i}.001  4242  4242 W ${l}`)),
      'R1',
      { ...query, app: 'org.wikipedia', since: 1 },
    );
    expect(r.system).toEqual([false, false, true, true, true]);
  });

  it('counts what every app draws and keys with among the libraries, but what ends or is said in the app', async () => {
    const lines = [
      'W libc    : Access denied finding property "vendor.mesa.virtgpu.kumquat"',
      'E MESA    : Failed to open rendernode: No such file or directory',
      'W FrameTracker: Missed SF frame:jankTypeLegacy: JANK_COMPOSER',
      'W cr_media: BLUETOOTH_CONNECT permission is missing.',
      'W chromium: [WARNING:android_webview/browser/network_service/net_helpers.cc:137] HTTP Cache size is: 20971520',
      'W RemoteInputConnectionImpl: requestCursorUpdates on inactive InputConnection',
      'F libc    : Fatal signal 11 (SIGSEGV), code 1, fault addr 0x0 in tid 4242',
      'E chromium: [ERROR:CONSOLE(12)] "Uncaught TypeError: cart is undefined", source: https://shop.test/a.js',
      'W RecyclerView: No adapter attached; skipping layout',
    ];
    const r = await androidLogs(
      printed(lines.map((l) => `11-14 22:59:50.001  4242  4242 ${l}`)),
      'R1',
      { ...query, since: 1 },
    );
    expect(r.system).toEqual([...Array<boolean>(6).fill(true), false, false, false]);
  });

  it('places a message of several lines once, by its first', async () => {
    const epoch = STACK.map((l) => l.replace('11-14 22:59:52.313', '1794685192.313'));
    const r = await androidLogs(printed(epoch), 'R1', { ...query, since: 1, timed: true });
    expect(r.lines).toHaveLength(1);
    expect(r.marks).toEqual([{ at: 1794685192313, level: 'error' }]);
  });

  /** A device's log by process, of which `logcat -t <n>` prints the last n lines, as the shell runs the read. */
  const kept = (logs: Record<string, string[]>, running = '42') =>
    ({
      exec: (_serial: string, c: string) => {
        if (c.startsWith('pidof')) return Promise.resolve(`${running}\n`);
        if (c.includes('exit-info')) return Promise.resolve(running === '42' ? '' : EXIT_INFO);
        const out = c.split('; ').flatMap((step) => {
          const read = /logcat -d --pid=(\d+) .*-t (\d+) /.exec(step);
          return read ? (logs[read[1] ?? ''] ?? []).slice(-Number(read[2])) : [];
        });
        return Promise.resolve(out.join('\n'));
      },
    }) as unknown as Adb;
  const line = (n: number, pid = '4242') =>
    `11-14 22:59:${String(n % 60).padStart(2, '0')}.000  ${pid}  ${pid} I App: line ${n}`;
  /** One message of many lines, as a long stack prints, each line under the same head. */
  const long = (lines: number, pid = '4242') =>
    Array.from({ length: lines }, (_, i) => `11-14 22:58:00.000  ${pid}  ${pid} E App: frame ${i}`);

  it('gives the one message asked for, where the log holds no more', async () => {
    const failed = '11-14 22:59:54.000  4242  4242 E App: Checkout failed';
    const r = await androidLogs(kept({ '42': [failed] }), 'R1', { ...query, maxLines: 1 });
    expect(r.lines).toEqual([failed]);
  });

  it('gives as many of the newest messages as asked, where the log holds more', async () => {
    const log = Array.from({ length: 400 }, (_, i) => line(i));
    const one = await androidLogs(kept({ '42': log }), 'R1', { ...query, maxLines: 1 });
    expect(one.lines).toEqual([line(399)]);
    const five = await androidLogs(kept({ '42': log }), 'R1', { ...query, maxLines: 5 });
    expect(five.lines).toEqual(log.slice(-5));
  });

  it('leaves out what may be the end of a message, where the lines logcat gave begin inside it', async () => {
    const last = [line(1), line(2), line(3)];
    for (const maxLines of [1, 3]) {
      const r = await androidLogs(kept({ '42': [...long(250), ...last] }), 'R1', {
        ...query,
        maxLines,
      });
      expect(r.lines).toEqual(last.slice(-maxLines));
    }
  });

  it('leaves out no message of the process that died, where it and the one after fit', async () => {
    const died = '11-14 22:59:33.000  6374  6374 E App: died';
    const started = '11-14 22:59:40.000  7001  7001 I App: started again';
    const r = await androidLogs(kept({ '6374': [died], '7001': [started] }, '7001'), 'R1', {
      ...query,
      maxLines: 2,
    });
    expect(r.lines).toEqual([died, started]);
  });
});

// as `dumpsys activity exit-info` and `dumpsys dropbox --print` print on API 34
const EXIT_INFO = `ACTIVITY MANAGER PROCESS EXIT INFO (dumpsys activity exit-info)
Last Timestamp of Persistence Into Persistent Storage: 1970-01-01 02:00:00.000
  package: dev.appdyno.fixture
    Historical Process Exit for uid=10193
        ApplicationExitInfo #0:
          timestamp=2026-11-02 23:59:33.030 pid=6374 realUid=10193 packageUid=10193 definingUid=10193 user=0
          process=dev.appdyno.fixture reason=4 (APP CRASH(EXCEPTION)) subreason=0 (UNKNOWN) status=0
          importance=100 pss=0.00 rss=0.00 description=crash state=empty trace=null
        ApplicationExitInfo #1:
          timestamp=2026-11-02 23:50:01.000 pid=6000 realUid=10193 packageUid=10193 definingUid=10193 user=0
          process=dev.appdyno.fixture reason=10 (USER REQUESTED) subreason=0 (UNKNOWN) status=0
          importance=100 pss=0.00 rss=0.00 description=stop state=empty trace=null
`;
const DROPBOX = `Drop box contents: 57 entries
Max entries: 1000
Searching for: data_app_crash

========================================
2026-11-02 23:59:34 data_app_crash (text, 1097 bytes)
Process: dev.appdyno.fixture
PID: 6374
Flags: 0x2088be46
Package: dev.appdyno.fixture v1 (0.1.0)
Foreground: Yes

android.app.RemoteServiceException$CrashedByAdbException: shell-induced crash
	at android.app.ActivityThread.throwRemoteServiceException(ActivityThread.java:2090)
	at android.os.Looper.loop(Looper.java:294)

========================================
2026-11-02 23:00:00 data_app_crash (text, 900 bytes)
Process: com.other.app
PID: 1

java.lang.RuntimeException: not ours
`;

describe('crashes', () => {
  it('reads the exits that are deaths, not a stop someone asked for', () => {
    expect(parseExitInfo(EXIT_INFO)).toEqual([
      expect.objectContaining({
        at: '2026-11-02 23:59:33.030',
        reason: 'APP CRASH(EXCEPTION)',
        detail: 'crash',
      }),
    ]);
  });

  it('reads the dropbox entries of this app only', () => {
    const drops = parseDropbox(DROPBOX, 'dev.appdyno.fixture');
    expect(drops).toHaveLength(1);
    expect(drops[0]?.tag).toBe('data_app_crash');
    const entry = (process: string) =>
      `========================================\n2026-11-02 23:00:00 data_app_crash (text, 9 bytes)\nProcess: ${process}\n`;
    const named = parseDropbox(
      [entry('dev.appdyno.fixture:push'), entry('dev.appdyno.fixture.other')].join(''),
      'dev.appdyno.fixture',
    );
    expect(named.map((d) => d.text)).toEqual([
      '2026-11-02 23:00:00 data_app_crash (text, 9 bytes)\nProcess: dev.appdyno.fixture:push',
    ]);
  });

  it('joins an exit with its stack and keeps to the time asked', () => {
    const q = { app: 'dev.appdyno.fixture', limit: 5 };
    const [r] = crashReports(EXIT_INFO, DROPBOX, q);
    expect(r?.reason).toBe('APP CRASH(EXCEPTION)');
    expect(r?.detail).toContain('shell-induced crash');
    expect(
      crashReports(EXIT_INFO, DROPBOX, {
        ...q,
        since: new Date('2026-11-03T00:00:00').getTime(),
      }),
    ).toEqual([]);
  });

  it('refuses a record the device cut short, where none of its reports would read as no crash', async () => {
    const asked: { command: string; timeoutMs?: number }[] = [];
    // as `dumpsys` ends on a device too busy to write all of it in its time, with 0 as its exit
    const cut = "\n*** SERVICE 'dropbox' DUMP TIMEOUT (10000ms) EXPIRED ***\n\n";
    const adb = (exits: string, dropbox: string) =>
      ({
        exec: (_serial: string, command: string, opts: { timeoutMs?: number } = {}) => {
          asked.push({ command, ...opts });
          return Promise.resolve(command.includes('exit-info') ? exits : dropbox);
        },
      }) as unknown as Adb;
    const q = { app: 'dev.appdyno.fixture', limit: 5 };
    await expect(androidCrashes(adb('', `Drop box contents${cut}`), 'R1', q)).rejects.toMatchObject(
      {
        code: 'TIMEOUT',
        message: expect.stringContaining('dropbox') as string,
      },
    );
    // what came before the cut is told, and that more may be missing
    const some = await androidCrashes(adb('', DROPBOX + cut), 'R1', q);
    expect(some.reports.length).toBeGreaterThan(0);
    expect(some.note).toContain('cut short');
    // more than the 10 s a device gives a dump unasked
    for (const { command, timeoutMs } of asked) {
      const dumps = [...command.matchAll(/dumpsys -t (\d\d) /g)].map((m) => Number(m[1]) * 1000);
      expect(dumps.length).toBeGreaterThan(0);
      // the call outlasts all its dumps, or its own end would come before the line that tells of the cut
      expect(timeoutMs).toBeGreaterThan(dumps.reduce((a, b) => a + b));
    }
  });

  it('says of a Java crash with no stack that the system kept no report of it, and nothing where it kept one', async () => {
    const adb = (dropbox: string) =>
      ({
        exec: (_serial: string, command: string) =>
          Promise.resolve(command.includes('exit-info') ? EXIT_INFO : dropbox),
      }) as unknown as Adb;
    const q = { app: 'dev.appdyno.fixture', limit: 5 };
    const bare = await androidCrashes(adb(''), 'R1', q);
    expect(bare.reports).toEqual([
      expect.objectContaining({ reason: 'APP CRASH(EXCEPTION)', detail: 'crash' }),
    ]);
    expect(bare.note).toBe(
      'a crash here has no stack: the system kept no report of it, as it keeps few of an app, 6 in 10 minutes and then one in 20',
    );
    expect((await androidCrashes(adb(DROPBOX), 'R1', q)).note).toBeUndefined();
    // with symbols asked for, both are said
    const both = await androidCrashes(adb(''), 'R1', { ...q, symbols: '/nowhere' });
    expect(both.note?.split('\n')).toHaveLength(2);
  });
});
