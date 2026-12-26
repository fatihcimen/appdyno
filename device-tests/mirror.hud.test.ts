import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, assert, beforeAll, describe, expect, it } from 'vitest';
import {
  LIVE_FIELDS,
  MirrorSession,
  startOf,
  viewerBinary,
  ViewerProcess,
  type Device,
  type LiveSample,
  type ViewerMessage,
} from '../packages/core/src/index.js';
import { Adb, AndroidDevice } from '../packages/driver-android/src/index.js';
import { IosSimulatorDevice } from '../packages/driver-apple/src/index.js';
import { DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import { windowControls, windowLook } from '../packages/hub/src/controls.js';
import { windowMeasures } from '../packages/hub/src/measures.js';
import { removeMirrorFile, writeMirrorFile } from '../packages/ops/src/mirror-state.js';
import { untilWithin } from './until.js';

/**
 * A window's live numbers on a device we hold (APPDYNO_IOS_UDID or APPDYNO_ANDROID_SERIAL; never a default): a real
 * window, kept off every screen, reading a real app. APPDYNO_SHOTS names a folder for a picture of it.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const serial = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const READING_MS = 200_000;
const OUT_OF_A_READING = 3_000;
/** A runner's first start and five launches, on a shared Mac. */
const MEASURE_MS = 400_000;
const FIXTURE = 'dev.appdyno.fixture';
const PERFORMANCE_PANE = 0;

const until = untilWithin(30_000);

/** A real app in front: on Android one that animates, so that its frames have something to count. */
const inFront = async () => {
  if (udid) execFileSync('xcrun', ['simctl', 'launch', udid, 'com.apple.Preferences']);
  else
    await new Adb().exec(
      serial,
      `am start -a android.intent.action.VIEW -d 'appdyno-fixture://open/ticker?n=${Date.now()}' dev.appdyno.fixture`,
    );
};

describe.runIf(udid || serial)("a window's live numbers", () => {
  const device: Device = udid ? new IosSimulatorDevice(udid) : new AndroidDevice(serial, new Adb());
  /** The fixture's list in front, which a scroll has rows to move: by its link, whose prompt a simulator's device answers. */
  const fixtureInFront = async () => {
    if (udid) await device.openUrl('appdyno-fixture://open/list', FIXTURE);
    else
      await new Adb().exec(
        serial,
        `am start -W -a android.intent.action.VIEW -d 'appdyno-fixture://open/list?n=${Date.now()}' ${FIXTURE}`,
      );
  };
  const told: Record<string, unknown>[] = [];
  /** What the window says back, as its answer to a click. */
  const heard: ViewerMessage[] = [];
  let session: MirrorSession;
  const runs = mkdtempSync(join(tmpdir(), 'appdyno-window-runs-'));
  const control = (name: string) => session.tell({ op: 'poke', control: name });
  const perf = () => told.filter((m) => m.op === 'perf');
  const answers = () => told.filter((m) => m.op === 'measured');
  const picture = async (name: string) => {
    const shots = process.env.APPDYNO_SHOTS;
    if (!shots) return;
    await new Promise((r) => setTimeout(r, 6_000));
    session.tell({ op: 'snapshot', file: join(shots, `${name}-${udid ? 'ios' : 'android'}.png`) });
    await new Promise((r) => setTimeout(r, 1_000));
  };

  beforeAll(async () => {
    const binary = await viewerBinary();
    const hardware = await device.hardware();
    const measures = windowMeasures(
      new ServerContext(DEFAULT_POLICY, [], {
        storage: { measurements: join(runs, 'measurements'), perf: join(runs, 'perf') },
      }),
      device,
    );
    const controls = windowControls(device, hardware, () => session, measures, DEFAULT_POLICY);
    session = new MirrorSession({
      mirror: device.mirror,
      viewer: () =>
        new Promise((resolve) => {
          const viewer = new ViewerProcess(binary, ['--behind']);
          viewer.onMessage((m) => heard.push(m));
          resolve(viewer);
        }),
      options: { quality: 'auto' },
      title: 'a window under test',
      look: windowLook(hardware),
      press: (name) => controls.press(name),
      onWindow: (m) => controls.onWindow(m),
    });
    const tell = session.tell.bind(session);
    session.tell = (m) => {
      told.push(m);
      tell(m);
    };
    await session.start();
    await until('picture', () => session.status.state === 'live', 120_000);
    // as a window's parent writes it: what is measured beside a stream is marked by this
    writeMirrorFile({
      pid: process.pid,
      started: startOf(process.pid),
      session: 'a window under test',
      serial: device.serial,
      status: session.status,
    });
    await inFront();
  }, 180_000);

  afterAll(async () => {
    removeMirrorFile(device.serial);
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
    await session?.stop('done');
    await device.stopAgent().catch(() => undefined);
    device.close();
    rmSync(runs, { recursive: true, force: true });
  });

  // a fact of the layout, not of the numbers: a phone's tall picture opens the window at its least width, 780 pt, where
  // an Android device's bar holds four device buttons, and what its capsule says of the picture's rate may fold none of
  // the rest into its » overflow, where no click on the bar reaches it. The capsule says a rate only once the picture has
  // moved three seconds running, as the window counts its seconds of stats: the ticker's does.
  it.runIf(!udid)(
    "keeps Show Performance on the bar beside the picture's rate, on an Android phone's shape",
    async (t) => {
      const first = heard.find((m) => m.op === 'first');
      // an open foldable's picture is near square: its window opens wider, and holds the whole bar
      if (first && first.h < first.w * 1.5) return t.skip();
      await until('a picture rate in the capsule', () => {
        const last = heard
          .filter((m): m is Extract<ViewerMessage, { op: 'stats' }> => m.op === 'stats')
          .slice(-3);
        return last.length === 3 && last.every((m) => Number(m.shown) > 0);
      });
      await new Promise((r) => setTimeout(r, 1_500));
      session.tell({ op: 'snapshot', file: '' });
      await until('the words of the bar', () => heard.some((m) => m.op === 'snapped'));
      const said = heard.findLast((m) => m.op === 'snapped') as unknown as {
        parts: { text: string }[];
      };
      session.tell({ op: 'poke', clickOn: 'hud' });
      await until('the answer to the click', () => heard.some((m) => m.op === 'clicked'));
      const clicked = heard.find((m) => m.op === 'clicked');
      // one that landed turned the numbers on, which the next case must find off
      if (clicked?.found && !clicked.refused) control('hud');
      expect(said.parts.map((p) => p.text).join(' | ')).toMatch(/Mirror \d+ fps/);
      expect(clicked).toMatchObject({ name: 'hud', found: true });
    },
  );

  it(
    "reads nothing until asked, then a real app's numbers, and nothing after",
    async () => {
      await new Promise((r) => setTimeout(r, OUT_OF_A_READING));
      expect(perf()).toEqual([]);
      // as the View menu's Show Performance and its ⌥⌘P run it, which reach it however narrow the bar is
      control('hud');
      const read = (m: Record<string, unknown>) =>
        m.op === 'perf' && (m.sample as LiveSample).memoryMb !== undefined;
      await until('a real reading', () => told.some(read), READING_MS).catch((e: unknown) => {
        throw new Error(
          `${e instanceof Error ? e.message : String(e)}; last sample: ${JSON.stringify(perf().at(-1)?.sample)}`,
        );
      });
      await until('a few more', () => perf().length >= 4, READING_MS);
      const { sample, noise } = perf().findLast(read) as unknown as {
        sample: LiveSample;
        noise: string[];
      };
      console.log(`live: ${JSON.stringify(sample)}`);
      expect(noise).toEqual(['mirrored']);
      // every measure is a reading or the reason it has none: nothing is left to look like a 0
      for (const field of LIVE_FIELDS)
        expect(sample[field] ?? sample.absent?.[field]).toBeDefined();
      await picture('hud');
      control('hud');
      await new Promise((r) => setTimeout(r, OUT_OF_A_READING));
      const after = perf().length;
      await new Promise((r) => setTimeout(r, OUT_OF_A_READING));
      expect(perf()).toHaveLength(after);
    },
    2 * READING_MS + 60_000,
  );

  it(
    'measures the app in front for real, by the tools an agent calls, and reads again after',
    async () => {
      await fixtureInFront();
      session.tell({ op: 'poke', pane: PERFORMANCE_PANE });
      // as a person does: a measure is of what the pane says is in front
      const fixtureRead = () => (perf().at(-1)?.sample as LiveSample | undefined)?.app === FIXTURE;
      await until('the fixture in the pane', fixtureRead, READING_MS);
      const measure = async (name: string) => {
        const before = answers().length;
        control(name);
        await until(name, () => answers().length > before, MEASURE_MS);
        const said = answers().at(-1);
        assert(said, name);
        console.log(`measured: ${JSON.stringify(said)}`);
        return said;
      };
      for (const [name, value] of [
        ['measureLaunch', /\d+ ms/],
        // a reading, not the "too few frames" of a scroll that measured nothing
        ['measureScroll', /^\d+% jank, \d+ frozen$/],
      ] as const) {
        let said = await measure(name);
        if (udid && name === 'measureScroll') {
          // the frame probe goes in by a relaunch, after the launches took it out: the app is on its first screen, so the
          // measure stops, and says what a person does next, as they then do
          expect(said).toMatchObject({ title: 'No measure' });
          expect(String(said.hint)).toContain('Go back to the screen to measure');
          await picture('refused');
          await fixtureInFront();
          said = await measure(name);
        }
        expect(said.ok).toBe(true);
        expect(String(said.value)).toMatch(value);
        expect(String(said.detail)).toContain('stream running');
        const read = perf().length;
        await until('readings again', () => perf().length > read, READING_MS);
        await fixtureInFront();
        await until('the fixture in the pane', fixtureRead, READING_MS);
      }
      await picture('performance');
    },
    2 * MEASURE_MS + 120_000,
  );
});
