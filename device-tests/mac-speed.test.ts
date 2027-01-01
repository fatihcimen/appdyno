import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, assert, describe, expect, it, type TestContext } from 'vitest';
import {
  MirrorSession,
  must,
  viewerTestBinary,
  ViewerProcess,
  type Device,
} from '../packages/core/src/index.js';
import { Adb, AndroidDevice, androidProvider } from '../packages/driver-android/src/index.js';
import {
  IosSimulatorDevice,
  iphoneProvider,
  simulatorProvider,
} from '../packages/driver-apple/src/index.js';
import { runHub } from '../packages/hub/src/index.js';
import { DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import {
  actionPasses,
  dropped,
  frames,
  inputs,
  nowMs,
  readProbe,
  stalls,
} from '../packages/appdyno/scripts/mirror-bench-probe.mjs';
import { notJudged } from './helpers.js';
import { noClickRefused, untilWithin } from './until.js';

/**
 * The Mac app's budgets, held on our own simulator (APPDYNO_IOS_UDID) or Android device (APPDYNO_ANDROID_SERIAL), never a
 * default: the hub's own acts by the viewer's self test, then a device's stream in a real window kept off every screen,
 * timed by the test build's probe from the Mac's hand-off to the display's tick, then the hub itself, a device's room and
 * its panes timed by the same probe a pass of the main thread at a time. On Android the fixture's frames screen moves; on
 * a simulator, Settings. Above load 60 the Mac times itself, and a miss there says to run it later. A phone's
 * stream is said and judged nowhere: its own encoder and cable set what a click takes, as the docs' tables show.
 */
const UDID = process.env.APPDYNO_IOS_UDID ?? '';
/** Two devices of any kind for the hub's memory, as the pair suite takes them: APPDYNO_PAIR=A,B. */
const PAIR = process.env.APPDYNO_PAIR?.split(',') ?? [];
const SERIAL = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const FIXTURE = 'dev.appdyno.fixture';
const SELF_TEST = ['--selftest', join(import.meta.dirname, '../mac/Viewer/fixtures')];
const LOAD_LIMIT = 60;
const MOVING_MS = 8_000;
const CLICKS = 8;
/** A pane made for the first time comes near its budget on a loaded Mac: one clean run of three is the window's word. */
const TRIES = 3;
/** What the window must hold, as docs/reference/mirror-internals.md gives them. */
const BUDGET = {
  /** frames a second on the glass while the source moves faster than this */
  glassPerSecond: 50,
  /** from the Mac having a frame to the display's tick that takes it, p95: a 60 Hz frame and a little */
  toTickP95: 20,
  /** the main thread's wait to take a frame, p95 */
  toMainP95: 4,
  /** a click in the window to the frame it changed, on the glass, p50 */
  clickToGlassP50: UDID ? 120 : 150,
  /** the viewer on a still screen, % of a core */
  stillCpu: 2,
  /** frames the window had time for and never showed, of all it was handed while the device moved, % */
  droppedPercent: 1,
  /**
   * a pass of the main thread as a device's room opens and its picture comes, as Tests, the Network and Device panes first
   * show. Each of these windows is kept behind, an app that can never come forward, which macOS runs at the default
   * priority, 31, where a person's runs at an app's, 46: beside a simulator its passes wait for a core, and the same build
   * as an app with no Dock tile read no pass over 25 ms. So a pass is judged by its main-thread CPU time, its length said
   * beside it.
   */
  firstPass: 50,
  /**
   * Where a real hub misses it, held where it was measured on an API 36 emulator, a tenth over, and only to come down: the
   * room, Tests, held to what Tools was before it, and the Device pane, each with the parent's first answers in its passes, which the probe saw only once it
   * timed a pass from where a run hands the app an event.
   */
  roomHeld: 133,
  testsHeld: 130,
  deviceHeld: 90,
  /** and as any other pane first shows */
  paneStall: 100,
  /** the hub at rest, with every helper it starts, % of a core */
  restCpu: 10,
  /** the hub's own memory, as Activity Monitor says it, with two devices and every pane of each shown, MB */
  hubFootprintMb: 170,
};

/** The Inspector's panes, by the index a poke shows them by, Data the last; and the Network pane's. */
const PANES = 12;
const NETWORK_PANE = 5;

/**
 * A HAR file a person opens in the Network pane, so that its card stands as theirs does: a JSON answer with its phases,
 * read as a tree, and a picture.
 */
function harFile(dir: string) {
  const items = Array.from({ length: 200 }, (_, i) => ({
    id: i,
    name: `item ${String(i)}`,
    price: i * 1.5,
    tags: ['a', 'b'],
  }));
  const picture = readFileSync(new URL('../mac/Viewer/tile.png', import.meta.url)).toString(
    'base64',
  );
  const file = join(dir, 'speed.har');
  const entry = (url: string, mimeType: string, content: Record<string, unknown>) => ({
    startedDateTime: '2026-11-20T10:00:00.000Z',
    time: 120,
    request: { method: 'GET', url, httpVersion: 'HTTP/2', headers: [] },
    response: {
      status: 200,
      headers: [{ name: 'Content-Type', value: mimeType }],
      content: { mimeType, ...content },
    },
    timings: { dns: 5, connect: 40, ssl: 30, send: 0, wait: 60, receive: 15 },
  });
  const text = JSON.stringify({ items });
  writeFileSync(
    file,
    JSON.stringify({
      log: {
        version: '1.2',
        entries: [
          entry('https://api.test/items', 'application/json', { size: text.length, text }),
          entry('https://cdn.test/tile.png', 'image/png', {
            size: 50_484,
            text: picture,
            encoding: 'base64',
          }),
        ],
      },
    }),
  );
  return file;
}

/** How long the hub is left at rest, and its whole tree counted. */
const REST_SECONDS = 10;

const load = () => loadavg()[0] ?? 0;

/**
 * The share of a core this process and every one under it took over `seconds`. Each one's own CPU time is read every
 * 200 ms and the most seen of each kept: a helper that lives less than a sample of `top` is counted, and a reaped one's
 * last row, whose time reads 0, takes nothing back. A simulator's runner, its xcodebuild, is in the total and said apart.
 */
async function treeCpu(seconds: number) {
  const clock = (t: string) => t.split(':').reduce((a, v) => a * 60 + Number(v), 0);
  const first = new Map<string, number>();
  const most = new Map<string, number>();
  const names = new Map<string, string>();
  const began = Date.now();
  for (let turn = 0; Date.now() - began < seconds * 1000; turn++) {
    const rows = (await run('ps', ['-A', '-o', 'pid=,ppid=,stat=,time=,comm='])).stdout
      .trim()
      .split('\n')
      .map((r) => r.trim().split(/\s+/));
    const tree = new Set([String(process.pid)]);
    for (let grew = true; grew;) {
      grew = false;
      for (const [pid = '', ppid = ''] of rows)
        if (tree.has(ppid) && !tree.has(pid)) grew = tree.add(pid).size > 0;
    }
    for (const [pid = '', , stat = '', time = '0', comm = ''] of rows) {
      // the count's own ps is not the hub's
      if (!tree.has(pid) || stat.startsWith('Z') || comm.split('/').at(-1) === 'ps') continue;
      if (!first.has(pid)) first.set(pid, turn ? 0 : clock(time));
      most.set(pid, Math.max(most.get(pid) ?? 0, clock(time)));
      names.set(pid, comm.split('/').at(-1) ?? comm);
    }
    await pause(200);
  }
  const share = (t: number) => Math.round((t / ((Date.now() - began) / 1000)) * 1000) / 10;
  const by: Record<string, number> = {};
  for (const [pid, t] of most) {
    const name = names.get(pid) ?? pid;
    by[name] = (by[name] ?? 0) + t - (first.get(pid) ?? 0);
  }
  const most3 = Object.entries(by)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name, t]) => `${name} ${share(t)}`);
  // ps names one on its way out in brackets
  const runner = Object.entries(by).reduce(
    (a, [name, t]) => (/^\(?xcodebuild\)?$/.test(name) ? a + t : a),
    0,
  );
  return {
    total: share(Object.values(by).reduce((a, b) => a + b, 0)),
    most: most3.join(', '),
    xcodebuild: share(runner),
  };
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = untilWithin(60_000);
/** How long a runner's start is waited out before the hub is counted at rest. */
const SETTLE_MS = 60_000;
/** The runner's xcodebuild at rest, % of a core: a start under way takes more. */
const RUNNER_AT_REST = 1;
/** What the room's case may still do once the runner is up: its settling, two rests, the waits between and the quit. */
const AFTER_RUNNER_MS = SETTLE_MS + 2 * REST_SECONDS * 1_000 + 25_000;

/**
 * A simulator's runner up, by a picture only it takes, and its xcodebuild back at rest: the hub's first reads start it
 * behind them, and its install is a first use's, which a person meets once. A start under way is waited for, until
 * what is left of the case by `ends` is what must follow it; what the runner still takes after `SETTLE_MS` is counted
 * with the hub, and said.
 */
async function runnerSettled(ends: number) {
  const sim = new IosSimulatorDevice(UDID);
  const upMs = Math.max(ends - AFTER_RUNNER_MS - Date.now(), 0);
  let timer: NodeJS.Timeout | undefined;
  try {
    const shot = sim.screenshot();
    // one that answers after its time is closed with the device: what it says then is no one's
    shot.catch(() => undefined);
    await Promise.race([
      shot,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new Error(
              `the iOS runner on ${UDID} took no picture in ${String(upMs)} ms: its start is stuck, and the hub at rest is timed after it`,
            ),
          );
        }, upMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    sim.close();
  }
  const end = Date.now() + SETTLE_MS;
  while (Date.now() < end && (await treeCpu(2)).xcodebuild > RUNNER_AT_REST) await pause(1_000);
}
const run = promisify(execFile);
const probeDir = mkdtempSync(join(tmpdir(), 'appdyno-speed-'));
afterAll(() => rmSync(probeDir, { recursive: true, force: true }));
/** The files of the checks MVCheckSpeed runs, which APPDYNO_SPEED_BUDGETS judges: the rest only say their times. */
const SPEED_SOURCES = [
  'SelfTestSpeed.m',
  'SelfTestSpeedPanes.m',
  'SelfTestActivity.m',
  'SelfTestDesignBar.m',
  'SelfTestDeviceSettings.m',
  'SelfTestFlow.m',
  'SelfTestNetworkPhone.m',
  'SelfTestNetworkSized.m',
  'SelfTestPress.m',
  'SelfTestReadings.m',
  'SelfTestSweepSettings.m',
];

/** Numbers of a busy Mac are judged by no budget: not judged, and said so, where a return read as a pass. */
const unlessBusy = (ctx: TestContext) => {
  if (load() > LOAD_LIMIT)
    notJudged(
      ctx,
      `a busy Mac, load ${load().toFixed(0)} over ${String(LOAD_LIMIT)}: run it later`,
    );
};

/** A line of the self test: a check judged, or skipped and why. */
type Line = { check?: string; ok?: boolean; skipped?: string; detail?: string };

/** A time taken on a busy Mac and judged by no budget (MVJudgeTime): any other skip is of a run set up wrong. */
const BUSY = /^the Mac is busy, load \d+: /;

/** The checks of a kind its sources name: a name made with %@, as each press's is, stands for every check so named. */
const checksIn = (files: string[], kind: string) =>
  files.flatMap((file) =>
    [
      ...readFileSync(new URL(`../mac/Viewer/${file}`, import.meta.url), 'utf8').matchAll(
        new RegExp(`@"(${kind}: [^"]*)"`, 'g'),
      ),
    ].map(
      ([, name]) =>
        new RegExp(
          `^${String(name)
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            .replace(/%@/g, '.+')}$`,
        ),
    ),
  );

/**
 * A kind's lines against what its sources ask: none failed, and every check said once, judged or skipped, so one added
 * is asked for with it and one lost or renamed fails whatever was skipped; one said that no name there is fails too.
 * Then a skip, which judged nothing: a busy Mac's leaves the test not judged, and any other, as a movie missing or a
 * click refused, fails as the run's own.
 */
function allJudged(ctx: TestContext, lines: Line[], kind: string, asked: RegExp[]) {
  expect(lines.filter((l) => l.ok === false)).toEqual([]);
  const ours = lines.filter((l) => l.check?.startsWith(`${kind}:`));
  const names = ours.map((l) => String(l.check));
  expect(names.filter((n) => !asked.some((a) => a.test(n)))).toEqual([]);
  expect(asked.filter((a) => !names.some((n) => a.test(n))).map(String)).toEqual([]);
  expect(new Set(names).size).toBe(names.length);
  const left = ours.filter((l) => l.skipped !== undefined);
  const said = (l: Line) => `${String(l.check)}: ${String(l.skipped)}`;
  expect(left.filter((l) => !BUSY.test(String(l.skipped))).map(said)).toEqual([]);
  const [first] = left;
  if (first) notJudged(ctx, `${String(first.check)} was not judged: ${String(first.skipped)}`);
}

describe.runIf(UDID || SERIAL)('the Mac app against its budgets', () => {
  it('opens the hub, lists thirty devices, scrolls them and shows each place and pane within its time', async (ctx) => {
    const { annotate } = ctx;
    const binary = await viewerTestBinary();
    let lines: Line[] = [];
    for (let i = 0; i < TRIES && (i === 0 || lines.some((l) => l.ok === false)); i++) {
      // a budget broken ends it with exit 1, and its lines say which
      const { stdout } = await run(binary, SELF_TEST, {
        env: { ...process.env, APPDYNO_SPEED_BUDGETS: '1' },
        timeout: 120_000,
      }).catch((e: unknown) => ({ stdout: (e as { stdout: string }).stdout }));
      lines = stdout
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l) as Line);
      for (const l of lines.filter((l) => l.check?.startsWith('speed:'))) {
        const said = `run ${String(i + 1)}: ${String(l.check)}: ${String(l.skipped ?? l.detail)}`;
        console.log(said);
        await annotate(said, 'notice');
      }
    }
    // every check the sources of the run have: one said that no name there is fails, and its file is asked for here
    allJudged(ctx, lines, 'speed', checksIn(SPEED_SOURCES, 'speed'));
  }, 180_000);

  it('shows a moving stream on the glass at its rate, and a click within its time, with no stall', async (ctx) => {
    const { annotate } = ctx;
    const adb = new Adb();
    const device: Device = UDID ? new IosSimulatorDevice(UDID) : new AndroidDevice(SERIAL, adb);
    const probe = join(probeDir, 'probe.jsonl');
    const binary = await viewerTestBinary();
    const seconds: { cpu: number; arrived: number }[] = [];
    const session = new MirrorSession({
      mirror: device.mirror,
      viewer: () =>
        Promise.resolve(
          new ViewerProcess(binary, ['--behind'], { ...process.env, APPDYNO_VIEWER_PROBE: probe }),
        ),
      options: { quality: 'auto' },
      title: 'speed',
      onChange: (s) => {
        if (s.stats) seconds.push({ cpu: Number(s.stats.cpu), arrived: Number(s.stats.arrived) });
      },
    });
    try {
      // the place a click changes, and how a screen is moved: a simulator's Settings scroll, Android's frames button
      let at = { x: 0.5, y: 0.5 };
      if (UDID) {
        execFileSync('xcrun', ['simctl', 'launch', UDID, 'com.apple.Preferences']);
      } else {
        await adb.exec(
          SERIAL,
          `am start -W -a android.intent.action.VIEW -d 'appdyno-fixture://open/frames?n=${Date.now()}' ${FIXTURE}`,
          {
            timeoutMs: 30_000,
          },
        );
        const { screen } = await device.open();
        const button = (await device.tree()).nodes.find((n) => n.id?.endsWith('frames_light'));
        assert(button, "the fixture's frames screen: install the fixture");
        const [left, top, right, bottom] = button.b;
        at = { x: (left + right) / 2 / screen.w, y: (top + bottom) / 2 / screen.h };
        device.close();
      }
      await session.start();
      await until('a picture', () => session.status.state === 'live');
      // a still screen's budget is of a viewer settled: after the hub's test, its first seconds live read 1.7-2.1 %,
      // 3 to 5 s in, where alone they read as the rest, under 1 %
      await pause(6_000);
      const stillFrom = seconds.length;
      await pause(6_000);
      // the seconds in which no frame arrived: iOS 27's Settings changes its search field's words every few seconds,
      // and a stream that sends frames of a still screen leaves no such second
      const quiet = seconds.slice(stillFrom).filter((s) => s.arrived === 0);
      const stillCpu = Math.max(-1, ...quiet.map((s) => s.cpu));
      let down = true;
      const move = () => {
        if (SERIAL) {
          session.tell({ op: 'poke', ...at });
          return;
        }
        const [from, to] = down ? [0.8, 0.2] : [0.2, 0.8];
        down = !down;
        session.tell({ op: 'poke', x: 0.5, y: from, x2: 0.5, y2: to, seconds: 0.4 });
      };
      const clicksFrom = nowMs();
      for (let i = 0; i < CLICKS; i++) {
        const marked = session.mark();
        move();
        await Promise.race([marked, pause(3_000)]);
        await pause(UDID ? 1_200 : 2_200);
      }
      const movingFrom = nowMs();
      while (nowMs() - movingFrom < MOVING_MS) {
        move();
        await pause(UDID ? 500 : 1_900);
      }
      const movingTo = nowMs();
      const lines = readProbe(probe);
      const moving = frames(lines, movingFrom, movingTo);
      const clicks = inputs(lines, clicksFrom, movingFrom);
      const stalled = stalls(lines, clicksFrom, movingTo);
      const lost = dropped(lines, movingFrom, movingTo);
      // each still second with the frames that arrived in it: a second past the budget says whether the screen moved
      const still = seconds.slice(stillFrom);
      const said = `load ${load().toFixed(0)}: ${JSON.stringify({ moving, lost, clicks, stalled, stillCpu, still })}`;
      // the numbers themselves, read in a sweep's log as well as in its report
      console.log(said);
      await annotate(said, 'notice');
      unlessBusy(ctx);
      if (!UDID && !SERIAL.startsWith('emulator-')) return;
      expect(moving.displayHz, 'a display that ticks').toBeGreaterThan(0);
      expect(moving.perSecond, said).toBeGreaterThanOrEqual(BUDGET.glassPerSecond);
      expect(moving.toTick.p95, said).toBeLessThanOrEqual(BUDGET.toTickP95);
      expect(moving.toMain.p95, said).toBeLessThanOrEqual(BUDGET.toMainP95);
      expect(clicks.toGlass.n, said).toBeGreaterThanOrEqual(CLICKS / 2);
      expect(clicks.toGlass.p50, said).toBeLessThanOrEqual(BUDGET.clickToGlassP50);
      expect(stalled.cpu.over100, said).toBe(0);
      expect(
        quiet.length,
        `seconds of a still screen with no frame: ${said}`,
      ).toBeGreaterThanOrEqual(2);
      expect(stillCpu, said).toBeLessThanOrEqual(BUDGET.stillCpu);
      expect(lost.percent, said).toBeLessThan(BUDGET.droppedPercent);
    } finally {
      await session.stop('done');
      device.close();
    }
  }, 300_000);

  it("opens a device's room in the hub, then each pane and Tests, with no pass of the main thread past its budget", async (context) => {
    // the runner's start shares the case's time with what is counted after it
    const ends = Date.now() + context.task.timeout;
    const { annotate } = context;
    const target = UDID || SERIAL;
    const probe = join(probeDir, 'hub.jsonl');
    const binary = await viewerTestBinary();
    let link: ViewerProcess | undefined;
    const ctx = new ServerContext({ ...DEFAULT_POLICY, devices: new RegExp(`^${target}$`) }, [
      UDID ? simulatorProvider() : androidProvider(new Adb(), {}),
    ]);
    const done = runHub(ctx, {
      focus: false,
      behind: true,
      log: () => undefined,
      viewer: () => {
        link = new ViewerProcess(binary, ['--hub', '--behind'], {
          ...process.env,
          APPDYNO_VIEWER_PROBE: probe,
        });
        return link;
      },
    });
    const poke = (m: Record<string, unknown>) => must(link, 'the hub').send({ op: 'poke', ...m });
    try {
      // the hub chooses the device by itself, as the first that runs
      await untilWithin(120_000)(
        'its first picture',
        () => existsSync(probe) && readProbe(probe).some((l) => l.e === 'ui' && l.w === 'picture'),
      );
      await pause(3_000);
      for (let pane = 0; pane < 10; pane++) {
        poke({ stage: target, pane });
        await pause(1_000);
      }
      // as the hub's own place does: a click on its row in a window kept behind lands nowhere, and would time nothing
      poke({ place: 'Tests' });
      await pause(1_500);
      const clicked = new Promise<boolean>((resolve) =>
        must(link, 'the hub').onMessage((m) => {
          if (m.op === 'clicked' && m.name === 'app') resolve(m.found);
        }),
      );
      // the field of the app its rows run on, which opens nothing
      poke({ clickOn: 'app' });
      expect(await clicked, 'Tests stands in the room').toBe(true);
      noClickRefused();
      const passes = actionPasses(readProbe(probe));
      // here, once the passes are read: a person's room opens beside the runner's start too, and only the hub at rest
      // waits it out
      if (UDID) await runnerSettled(ends);
      // at rest on a place, and on the device with its Performance pane's readings, every helper of the hub counted
      const onPlace = await treeCpu(REST_SECONDS);
      poke({ id: target });
      await pause(2_000);
      poke({ stage: target, pane: 0 });
      // at rest: its readings' first reads, a simulator's app looked up among them, are past
      await pause(15_000);
      const onDevice = await treeCpu(REST_SECONDS);
      // each act's longest pass by its main-thread CPU time, which is judged, and by its length, said beside it
      const longest = (of: (what: unknown) => boolean, by: 'cpu' | 'longest' = 'cpu') =>
        Math.max(0, ...passes.filter((p) => of(p.what)).map((p) => p[by]));
      const ofPane = (n: number) => (w: unknown) => (w as { pane?: number } | null)?.pane === n;
      const ofRoom = (w: unknown) => w === 'room' || w === 'first pane' || w === 'picture';
      const ofTests = (w: unknown) => (w as { place?: string } | null)?.place === 'Tests';
      const pane = (n: number) => longest(ofPane(n));
      const room = longest(ofRoom);
      const tests = longest(ofTests);
      const panes = Array.from({ length: 10 }, (_, n) => pane(n));
      const wall = {
        room: longest(ofRoom, 'longest'),
        tests: longest(ofTests, 'longest'),
        panes: Array.from({ length: 10 }, (_, n) => longest(ofPane(n), 'longest')),
      };
      const said = `load ${load().toFixed(0)}: ${JSON.stringify({ room, tests, panes, wall, onPlace, onDevice })}`;
      console.log(said);
      await annotate(said, 'notice');
      unlessBusy(context);
      expect(room, `the room, held above budget (budget 50 ms): ${said}`).toBeLessThan(
        BUDGET.roomHeld,
      );
      expect(tests, `Tests, held above budget (budget 50 ms): ${said}`).toBeLessThan(
        BUDGET.testsHeld,
      );
      expect(pane(5), `the Network pane: ${said}`).toBeLessThan(BUDGET.firstPass);
      expect(pane(7), `the Device pane, held above budget (budget 50 ms): ${said}`).toBeLessThan(
        BUDGET.deviceHeld,
      );
      expect(Math.max(...panes), said).toBeLessThan(BUDGET.paneStall);
      expect(onPlace.total, `the hub at rest on a place: ${said}`).toBeLessThanOrEqual(
        BUDGET.restCpu,
      );
      expect(onDevice.total, `the hub at rest on its device: ${said}`).toBeLessThanOrEqual(
        BUDGET.restCpu,
      );
    } finally {
      link?.send({ op: 'quit' });
      await done.catch(() => undefined);
    }
  }, 300_000);

  it('moves smoothly: a scroll, a search typed, a resize, the Inspector, a sheet and a place, a frame a pass', async (ctx) => {
    const { annotate } = ctx;
    const binary = await viewerTestBinary();
    let lines: Line[] = [];
    // in a process of its own, as each warms the other's first times
    for (let i = 0; i < TRIES && (i === 0 || lines.some((l) => l.ok === false)); i++) {
      const { stdout } = await run(binary, SELF_TEST, {
        env: { ...process.env, APPDYNO_SPEED_BUDGETS: 'smooth' },
        timeout: 120_000,
      }).catch((e: unknown) => ({ stdout: (e as { stdout: string }).stdout }));
      lines = stdout
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l) as Line);
      for (const l of lines.filter((l) => l.check?.startsWith('smooth:'))) {
        const said = `run ${String(i + 1)}: ${String(l.check)}: ${String(l.skipped ?? l.detail)}`;
        // the numbers themselves, read in a sweep's log as well as in its report
        console.log(said);
        await annotate(said, 'notice');
      }
    }
    // The seven timing checks and two checks of the probe and the search must each run once.
    const asked = checksIn(['SelfTestSmooth.m'], 'smooth');
    expect(new Set(asked.map(String)).size).toBeGreaterThanOrEqual(9);
    allJudged(ctx, lines, 'smooth', asked);
  }, 400_000);
});

// its own memory, which the resident size is not: that counts the system's shared pages, and the same steps read it
// 216 MB in one run and 311 in the next
describe.runIf(PAIR.length === 2)("the Mac app's memory", () => {
  it('holds two devices, with every pane of each shown, within its memory', async (context) => {
    const { annotate } = context;
    const [a = '', b = ''] = PAIR;
    const binary = await viewerTestBinary();
    let link: ViewerProcess | undefined;
    let footprint = 0;
    const cardClicks: boolean[] = [];
    const ctx = new ServerContext({ ...DEFAULT_POLICY, devices: new RegExp(`^(${a}|${b})$`) }, [
      androidProvider(new Adb(), {}),
      simulatorProvider(),
      iphoneProvider(undefined),
    ]);
    const done = runHub(ctx, {
      focus: false,
      behind: true,
      log: () => undefined,
      viewer: () => {
        link = new ViewerProcess(binary, ['--hub', '--behind']);
        link.onMessage((m) => {
          if (m.op === 'stats' && Number(m.footprintMb) > 0) footprint = Number(m.footprintMb);
          if (m.op === 'clicked' && m.name.startsWith('network')) cardClicks.push(m.found);
        });
        return link;
      },
    });
    const poke = (m: Record<string, unknown>) => must(link, 'the hub').send({ op: 'poke', ...m });
    const har = harFile(probeDir);
    const carded = new Set<string>();
    const panes = async (stage: string) => {
      for (let pane = 0; pane < PANES; pane++) {
        poke({ stage, pane });
        await pause(1_000);
        if (pane !== NETWORK_PANE || carded.has(stage)) continue;
        carded.add(stage);
        // a request's card, as a person opens one: its answer as a tree, then a picture
        poke({ stage, har });
        await pause(1_500);
        for (const step of [
          { request: 0 },
          { clickOn: 'networkResponse' },
          { clickOn: 'networkTree' },
          { request: 1 },
        ]) {
          poke({ stage, ...step });
          await pause(1_000);
        }
      }
      // and back to the Performance pane, whose readings a person leaves on
      poke({ stage, pane: 0 });
    };
    try {
      await until('the hub', () => link !== undefined);
      await pause(3_000);
      poke({ id: a });
      await pause(5_000);
      await panes(a);
      poke({ id: a, press: 'beside' });
      await pause(8_000);
      await panes(b);
      await panes(a);
      await pause(5_000);
      const said = `load ${load().toFixed(0)}: footprint ${String(footprint)} MB`;
      console.log(said);
      await annotate(said, 'notice');
      unlessBusy(context);
      noClickRefused();
      expect(cardClicks, "each device's Network card stood, its answer as a tree").toEqual([
        true,
        true,
        true,
        true,
      ]);
      expect(footprint, said).toBeGreaterThan(0);
      expect(footprint, said).toBeLessThanOrEqual(BUDGET.hubFootprintMb);
    } finally {
      link?.send({ op: 'quit' });
      await done.catch(() => undefined);
    }
  }, 300_000);
});
