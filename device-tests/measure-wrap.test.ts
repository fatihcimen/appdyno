import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, beforeAll, describe, expect, it } from 'vitest';
import {
  androidProvider,
  Adb,
  IosSimulatorDevice,
  Simctl,
  simulatorProvider,
  sleep,
} from './workspace.js';
import { opsOn, SIM_FIXTURE } from './helpers.js';

/**
 * `appdyno measure` around a runner that is not appdyno, by the built command line: the fixtures' three cases, run by
 * `am instrument -r` on Android and by `xcodebuild test` on a simulator. Each case is a span by its name, the crash is in
 * its span with its report, the second the app marks in its log is a second to within what its span says of itself, and
 * nothing of appdyno's is on the device meanwhile: the runner has the device to itself, on Android its UiAutomation,
 * which the scroll case takes. That case's frames are read again afterwards by `measure_performance` scroll, on the same
 * list with the same swipes. APPDYNO_ANDROID_SERIAL (the fixture installed and its test APK built, as CONTRIBUTING
 * says) or APPDYNO_IOS_UDID.
 */
const APP = 'dev.appdyno.fixture';
const CLI = fileURLToPath(new URL('../packages/appdyno/dist/main.js', import.meta.url));
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ADB = new Adb().bin;
const TEST_APK = join(
  ROOT,
  'android/fixture/build/outputs/apk/androidTest/debug/fixture-debug-androidTest.apk',
);
const LONG_MS = 600_000;
/** A sleep ends when the device's scheduler wakes it, never early: what a span of one may hold past its second. */
const WOKEN_LATE_MS = 50;

type Span = {
  id: string;
  ms: number;
  withinMs: number;
  by: string;
  activeMs?: number;
  framesP95Ms?: number;
};
type Measured = {
  exit: number;
  spans: (Span & { crashes: { file?: string; reason: string }[] })[];
};

type Target = {
  name: string;
  serial: string;
  /** What runs the three cases, and whatever that needs first. */
  runner: () => Promise<string[]>;
  /** The span id of a case, by its method. */
  caseId: (method: string) => string;
  /** What the runner prints of a case that passed. */
  passed: (method: string) => RegExp;
  /** What of appdyno's is on the device now, a line each. */
  ours: () => Promise<string[]>;
  provider: () => ReturnType<typeof androidProvider>;
  /** The list on the screen, for measure_performance. */
  openList: (call: ReturnType<typeof opsOn>['call']) => Promise<void>;
  /** What the wrapped scroll's frames p95 may read, by measure_performance's of the same list. */
  framesWithin: (agent: number) => [number, number];
};

/** Frames counted while this Mac is loaded are its own, not the app's: a measure waits for it to quiet, up to 5 min. */
const quiet = async () => {
  const end = Date.now() + 5 * 60_000;
  while ((loadavg()[0] ?? 0) > cpus().length * 0.7 && Date.now() < end) await sleep(15_000);
};

const run = (file: string, args: string[]) =>
  new Promise<{ code: number; out: string }>((done) => {
    execFile(file, args, { timeout: LONG_MS, maxBuffer: 1 << 26 }, (e, out, err) =>
      done({ code: e ? ((e as { code?: number }).code ?? 1) : 0, out: `${out}${err}` }),
    );
  });

const serialA = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const udid = process.env.APPDYNO_IOS_UDID ?? '';

/** adb's words for the fixture's cases of `cls`, or one as `cls#method`, by the platform's runner, case by case. */
const instrument = (cls: string) => [
  ...['-s', serialA, 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class', cls],
  `${APP}.test/android.test.InstrumentationTestRunner`,
];
/** appdyno's Android agent on the device, its pid first. */
const agentsOn = async () =>
  (await new Adb().exec(serialA, 'ps -A -o PID,ARGS'))
    .split('\n')
    .filter((l) => l.includes('dev.appdyno.agent.Main'));

const targets: Target[] = [
  {
    name: 'android',
    serial: serialA,
    runner: async () => {
      expect(
        existsSync(TEST_APK),
        `${TEST_APK}: (cd android && ./gradlew :fixture:assembleDebugAndroidTest)`,
      ).toBe(true);
      await run(ADB, ['-s', serialA, 'install', '-r', '-g', TEST_APK]);
      // an agent an earlier suite left idles with no UI automation open, but it is appdyno's: none is on the device
      for (const line of await agentsOn())
        await new Adb().exec(serialA, `kill ${line.trim().split(/\s+/, 1)[0] ?? ''}`);
      return [ADB, ...instrument(`${APP}.WrappedCases`)];
    },
    caseId: (m) => `${APP}.wrappedcases.${m.toLowerCase()}`,
    passed: (m) => new RegExp(`test=${m}\\r?\\nINSTRUMENTATION_STATUS_CODE: 0\\r?\\n`),
    ours: agentsOn,
    provider: () => androidProvider(new Adb(), {}),
    // both read the frames the app drew
    framesWithin: (agent) => [agent * 0.8, agent * 1.2],
    openList: async () => {
      await new Adb().exec(
        serialA,
        `am start -W -a android.intent.action.VIEW -d appdyno-fixture://open/list ${APP}`,
      );
      await sleep(1_500);
    },
  },
  {
    name: 'ios simulator',
    serial: udid,
    runner: async () => {
      // a runner an earlier suite left, or this suite's last case, is appdyno's: none is on the device
      await new IosSimulatorDevice(udid).stopAgent();
      await new Simctl().install(udid, SIM_FIXTURE);
      const derived = mkdtempSync(join(tmpdir(), 'appdyno-fixture-tests-'));
      const built = await run('xcodebuild', [
        'build-for-testing',
        ...[
          '-project',
          join(ROOT, 'ios/FixtureTests/FixtureTests.xcodeproj'),
          '-scheme',
          'FixtureTests',
        ],
        ...['-destination', `id=${udid}`, '-derivedDataPath', derived],
      ]);
      expect(built.code, built.out.slice(-2_000)).toBe(0);
      const products = join(derived, 'Build/Products');
      const xctestrun = readdirSync(products).find((f) => f.endsWith('.xctestrun'));
      assert(xctestrun, `no xctestrun in ${products}`);
      return [
        'xcodebuild',
        'test-without-building',
        '-xctestrun',
        join(products, xctestrun),
        '-destination',
        `id=${udid}`,
        '-parallel-testing-enabled',
        'NO',
      ];
    },
    caseId: (m) => `fixturetests.wrappedcases.${m.toLowerCase()}`,
    passed: (m) => new RegExp(`Test Case '-\\[FixtureTests\\.WrappedCases ${m}\\]' passed`),
    // the runner a session starts, and the read helper inside the simulator, by its parent there
    ours: () => {
      const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8' })
        .split('\n')
        .map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l))
        .flatMap((m) => (m ? [{ pid: m[1], ppid: m[2], command: m[3] ?? '' }] : []));
      const here = new Set(rows.filter((r) => r.command.includes(udid)).map((r) => r.pid));
      return Promise.resolve(
        rows
          .filter(
            (r) =>
              (r.command.includes(udid) && r.command.includes('Runner-Runner')) ||
              (r.command.includes('SimAX') && here.has(r.ppid)),
          )
          .map((r) => r.command),
      );
    },
    provider: () => simulatorProvider(),
    // a wrap reads the simulator's screen as the Mac is told it presented, measure_performance the app's own pacing by
    // its probe: over a scroll the probe read at 16.7 ms the presents read 33 ms in stretches, and late, two at once.
    // A scroll whose every frame the app drew in time reads no sooner than that, and no slower than every one doubled.
    framesWithin: (agent) => [agent * 0.8, agent * 2],
    openList: async (call) => {
      // the frame probe goes in by a launch of its own, which shows the first screen and measures nothing
      await call('measure_performance', { metric: 'scroll', repeats: 1 });
      await call('open_link', { url: 'appdyno-fixture://open/list' });
      await sleep(1_500);
    },
  },
];

for (const t of targets)
  describe.skipIf(!t.serial)(`a measure around another runner on ${t.name}`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-measure-wrap-'));
    let measured: Measured;
    let said = '';
    const span = (id: string) => {
      const s = measured.spans.find((x) => x.id === id);
      assert(s, `${id} among ${measured.spans.map((x) => x.id).join(', ')}`);
      return s;
    };
    const load = () => `host load ${(loadavg()[0] ?? 0).toFixed(1)} on ${cpus().length} cores`;

    beforeAll(async () => {
      const runner = await t.runner();
      const seen = new Set<string>();
      const watch = { on: true };
      const looking = (async () => {
        while (watch.on) {
          for (const line of await t.ours().catch(() => [])) seen.add(line);
          await sleep(1_000);
        }
      })();
      await quiet();
      const at = load();
      const r = await run(process.execPath, [
        CLI,
        'measure',
        '--app',
        APP,
        '--device',
        t.serial,
        '--dir',
        dir,
        '--',
        ...runner,
      ]);
      watch.on = false;
      await looking;
      said = r.out;
      console.log(
        `${r.out.slice(-6_000)}\nexit ${r.code}; ${at} at the start, ${load()} at the end`,
      );
      expect([...seen], "appdyno's on the device while another runner ran").toEqual([]);
      measured = JSON.parse(readFileSync(join(dir, 'measure.json'), 'utf8')) as Measured;
      expect(measured.exit).toBe(r.code);
    }, LONG_MS);

    it("lets the runner's own scroll case pass: on Android it took the UiAutomation an agent of appdyno's would hold", () => {
      expect(said).toMatch(t.passed('test1Scroll'));
      expect(said).toMatch(t.passed('test2Second'));
    });

    it.runIf(t.name === 'android')(
      "has that case refused its UiAutomation while appdyno's agent holds it: what its pass proves",
      async () => {
        const ops = opsOn(t.provider(), t.serial, APP);
        try {
          // a session's agent holds the device's one UI automation while its host is connected
          await ops.call('read_screen');
          const r = await run(ADB, instrument(`${APP}.WrappedCases#test1Scroll`));
          console.log(r.out.slice(-1_500));
          expect(r.out).not.toMatch(t.passed('test1Scroll'));
        } finally {
          await ops.ctx.end().catch(() => []);
          ops.ctx.close();
        }
      },
      LONG_MS,
    );

    it('names a span for each case the runner printed', () => {
      for (const m of ['test1Scroll', 'test2Second', 'test3Crash'])
        expect(span(t.caseId(m)).by).toMatch(/^(instrumentation|xctest)$/);
      // the swipes landed: the app worked through the scroll, and not through the case that slept
      const scroll = span(t.caseId('test1Scroll'));
      expect(scroll.activeMs ?? 0).toBeGreaterThan(
        (span(t.caseId('test2Second')).activeMs ?? 0) + 1_000,
      );
    });

    it('puts the crash in its case, with its report in the folder', () => {
      const [crash] = span(t.caseId('test3Crash')).crashes;
      assert(crash, 'a crash in the crash case');
      assert(crash.file);
      expect(crash.file.startsWith(join(dir, 'crashes'))).toBe(true);
      expect(existsSync(crash.file)).toBe(true);
      for (const m of ['test1Scroll', 'test2Second']) expect(span(t.caseId(m)).crashes).toEqual([]);
    });

    it("reads the second the app marks in its log on the device's clock", () => {
      const second = span('fixture.second');
      console.log('fixture.second', second);
      expect(second.by).toBe('log');
      expect(second.ms).toBeGreaterThanOrEqual(1_000 - second.withinMs);
      expect(second.ms).toBeLessThanOrEqual(1_000 + second.withinMs + WOKEN_LATE_MS);
    });

    it(
      "reads the scroll's frames as measure_performance reads the same list",
      async () => {
        const ops = opsOn(t.provider(), t.serial, APP);
        try {
          await t.openList(ops.call);
          // a scroll measured on a loaded Mac says so, and its frames are not the app's: measured again once it quiets
          await quiet();
          let r = await ops.call('measure_performance', {
            metric: 'scroll',
            swipes: 5,
            repeats: 3,
          });
          for (let tries = 1; tries < 3 && r.data.noise.includes('high-host-load'); tries++) {
            console.log(`measured again: ${load()}\n${r.text}`);
            await quiet();
            r = await ops.call('measure_performance', { metric: 'scroll', swipes: 5, repeats: 3 });
          }
          const rounds = (r.data.rounds as { p95Ms?: number }[]).flatMap((x) =>
            x.p95Ms === undefined ? [] : [x.p95Ms],
          );
          const agent = rounds.toSorted((a, b) => a - b)[Math.floor(rounds.length / 2)];
          const passive = span(t.caseId('test1Scroll')).framesP95Ms;
          console.log(
            `frames p95: wrapped ${String(passive)} ms, measure_performance ${String(agent)} ms (${rounds.join(', ')}); ${load()}`,
          );
          assert(agent !== undefined && passive !== undefined);
          const [least, most] = t.framesWithin(agent);
          expect(passive).toBeGreaterThanOrEqual(least);
          expect(passive).toBeLessThanOrEqual(most);
        } finally {
          await ops.ctx.end().catch(() => []);
          ops.ctx.close();
        }
      },
      3 * LONG_MS,
    );
  });
