import { execFile, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, assert, describe, expect, it } from 'vitest';
import {
  MirrorSession,
  viewerTestBinary,
  ViewerProcess,
  type Device,
} from '../packages/core/src/index.js';
import { Adb, AndroidDevice } from '../packages/driver-android/src/index.js';
import { IosSimulatorDevice } from '../packages/driver-apple/src/index.js';
import {
  frames,
  inputs,
  nowMs,
  readProbe,
  stalls,
} from '../packages/appdyno/scripts/mirror-bench-probe.mjs';
import { untilWithin } from './until.js';

/**
 * The Mac app's budgets, held on our own simulator (APPDYNO_IOS_UDID) or Android device (APPDYNO_ANDROID_SERIAL), never a
 * default: the hub's own acts by the viewer's self test, then a device's stream in a real window kept off every screen,
 * timed by the test build's probe from the Mac's hand-off to the display's tick. On Android the fixture's frames screen
 * moves; on a simulator, Settings. Above load 60 the Mac times itself, and a miss there says to run it later. A phone's
 * stream is said and judged nowhere: its own encoder and cable set what a click takes, as the docs' tables show.
 */
const UDID = process.env.APPDYNO_IOS_UDID ?? '';
const SERIAL = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const FIXTURE = 'dev.appdyno.fixture';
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
};

const load = () => loadavg()[0] ?? 0;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = untilWithin(60_000);
const run = promisify(execFile);
const probeDir = mkdtempSync(join(tmpdir(), 'appdyno-speed-'));
afterAll(() => rmSync(probeDir, { recursive: true, force: true }));

describe.runIf(UDID || SERIAL)('the Mac app against its budgets', () => {
  it('opens the hub, lists thirty devices, scrolls them and shows each place and pane within its time', async ({
    annotate,
  }) => {
    const binary = await viewerTestBinary();
    let lines: { check?: string; ok?: boolean; skipped?: string; detail?: string }[] = [];
    for (let i = 0; i < TRIES && (i === 0 || lines.some((l) => l.ok === false)); i++) {
      // a budget broken ends it with exit 1, and its lines say which
      const { stdout } = await run(binary, ['--selftest'], {
        env: { ...process.env, APPDYNO_SPEED_BUDGETS: '1' },
        timeout: 120_000,
      }).catch((e: unknown) => ({ stdout: (e as { stdout: string }).stdout }));
      lines = stdout
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l) as (typeof lines)[number]);
      for (const l of lines.filter((l) => l.check?.startsWith('speed:'))) {
        const said = `run ${String(i + 1)}: ${String(l.check)}: ${String(l.skipped ?? l.detail)}`;
        console.log(said);
        await annotate(said, 'notice');
      }
    }
    expect(lines.filter((l) => l.ok === false)).toEqual([]);
    expect(lines.filter((l) => l.check?.startsWith('speed:')).length).toBe(4);
  }, 180_000);

  it('shows a moving stream on the glass at its rate, and a click within its time, with no stall', async ({
    annotate,
  }) => {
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
        await adb.exec(SERIAL, `am start -W -d appdyno-fixture://open/frames ${FIXTURE}`, {
          timeoutMs: 30_000,
        });
        const { screen } = await device.open();
        const button = (await device.tree()).nodes.find((n) => n.id?.endsWith('frames_light'));
        assert(button, "the fixture's frames screen: install the fixture");
        const [left, top, right, bottom] = button.b;
        at = { x: (left + right) / 2 / screen.w, y: (top + bottom) / 2 / screen.h };
        device.close();
      }
      await session.start();
      await until('a picture', () => session.status.state === 'live');
      await pause(3_000);
      const stillFrom = seconds.length;
      await pause(4_000);
      const stillCpu = Math.max(...seconds.slice(stillFrom).map((s) => s.cpu));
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
      const said = `load ${load().toFixed(0)}: ${JSON.stringify({ moving, clicks, stalled, stillCpu })}`;
      // the numbers themselves, read in a sweep's log as well as in its report
      console.log(said);
      await annotate(said, 'notice');
      if (load() > LOAD_LIMIT) {
        await annotate('a busy Mac: run it later', 'notice');
        return;
      }
      if (!UDID && !SERIAL.startsWith('emulator-')) return;
      expect(moving.displayHz, 'a display that ticks').toBeGreaterThan(0);
      expect(moving.perSecond, said).toBeGreaterThanOrEqual(BUDGET.glassPerSecond);
      expect(moving.toTick.p95, said).toBeLessThanOrEqual(BUDGET.toTickP95);
      expect(moving.toMain.p95, said).toBeLessThanOrEqual(BUDGET.toMainP95);
      expect(clicks.toGlass.n, said).toBeGreaterThanOrEqual(CLICKS / 2);
      expect(clicks.toGlass.p50, said).toBeLessThanOrEqual(BUDGET.clickToGlassP50);
      expect(stalled.over100, said).toBe(0);
      expect(stillCpu, said).toBeLessThanOrEqual(BUDGET.stillCpu);
    } finally {
      await session.stop('done');
      device.close();
    }
  }, 300_000);
});
