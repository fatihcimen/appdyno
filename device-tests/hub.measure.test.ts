import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hubServices } from '../packages/appdyno/src/hub-services.js';
import { viewerBinary, ViewerProcess, type ViewerMessage } from '../packages/core/src/index.js';
import { Adb, androidProvider } from '../packages/driver-android/src/index.js';
import { DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import { runHub } from '../packages/hub/src/index.js';
import { untilWithin } from './until.js';

/**
 * Tests' Measure While I Test in the hub's real window, kept off every screen, on the emulator APPDYNO_ANDROID_SERIAL names
 * with the fixture installed and its test APK built: the device chosen in the sidebar, Start pressed by a real click,
 * the fixture's own cases run by `am instrument` as a person runs their tests elsewhere, then Stop. The run's page is
 * Open's, the app's log marks a span, and the cases had the device's UI automation: the one that takes it passed, and the
 * row started no agent of appdyno's. The window's own agent, started for the device shown, idles with none open. Before
 * it, Run My Tests on a folder with a test that fails: the row names it, and Show the Step has the step in the Flow pane.
 */
const serial = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const APP = 'dev.appdyno.fixture';
const ADB = new Adb().bin;
const main = join(import.meta.dirname, '../packages/appdyno/dist/main.js');
const RUN_MS = 300_000;
/** The fixture's cases, put on the device here: no suite before this one need have. */
const TEST_APK = join(
  import.meta.dirname,
  '../android/fixture/build/outputs/apk/androidTest/debug/fixture-debug-androidTest.apk',
);
const until = untilWithin(60_000);

type Run = {
  name?: string;
  code?: number;
  text?: string;
  stopped?: boolean;
  file?: string;
  count?: unknown;
  failures?: unknown[];
};

describe.runIf(serial)("the hub's Measure While I Test", () => {
  const told: ViewerMessage[] = [];
  const sent: Record<string, unknown>[] = [];
  let link: ViewerProcess;
  let done: Promise<number>;
  let page = '';
  const home = mkdtempSync(join(tmpdir(), 'appdyno-hub-measure-'));

  /** A real click on a control by its name, once the window shows it: one not there yet took no click, and is sent again. */
  const click = async (name: string) => {
    const of = () => told.find((m) => m.op === 'clicked' && m.name === name);
    await until(`a click on ${name}`, async () => {
      told.length = 0;
      link.send({ op: 'poke', clickOn: name });
      await untilWithin(10_000)('its answer', () => of() !== undefined);
      return (of() as { found?: boolean } | undefined)?.found === true;
    });
  };
  /**
   * The device chosen in the sidebar, and its picture come. One that stands already, as the case before left it, says no
   * picture of its own again: it is left first, for a place that has no device, as Tests keeps the one it works on.
   */
  const live = async () => {
    link.send({ op: 'poke', place: 'AI Clients' });
    told.length = 0;
    link.send({ op: 'poke', id: serial });
    await until(
      'the device live',
      () => told.some((m) => m.op === 'first' && m.stage === serial),
      120_000,
    );
  };
  /** Tests' front again, from the page behind it that a case ends on: a place comes back as it was left. */
  const front = async () => {
    link.send({ op: 'poke', place: 'Tests' });
    await click('testsBack');
  };
  const runs = (from: number, name = 'measure') =>
    sent
      .slice(from)
      .map((m) => (m.run ?? {}) as Run)
      .filter((r) => r.name === name);
  const agents = async () =>
    (await new Adb().exec(serial, 'ps -A -o PID,ARGS'))
      .split('\n')
      .filter((l) => l.includes('dev.appdyno.agent.Main'));
  /** Whether a UI automation is connected: an agent's, or a test's own. */
  const automated = async () =>
    (await new Adb().exec(serial, 'dumpsys accessibility')).includes('Ui Automation[');

  beforeAll(async () => {
    expect(
      existsSync(TEST_APK),
      `${TEST_APK}: (cd android && ./gradlew :fixture:assembleDebugAndroidTest)`,
    ).toBe(true);
    await new Adb().run(['-s', serial, 'install', '-r', '-g', TEST_APK]);
    // an agent an earlier suite left idles with no UI automation open, but it is appdyno's: none is on the device
    for (const line of await agents())
      await new Adb().exec(serial, `kill ${line.trim().split(/\s+/, 1)[0] ?? ''}`);
    const binary = await viewerBinary();
    const policy = { ...DEFAULT_POLICY, devices: new RegExp(`^${serial}$`) };
    const ctx = new ServerContext(policy, [androidProvider(new Adb(), {})]);
    done = runHub(ctx, {
      focus: false,
      behind: true,
      log: () => undefined,
      services: hubServices({
        home,
        env: process.env,
        mcpCommand: [process.execPath, main, 'mcp'],
        policy,
        doctor: () => Promise.resolve([]),
      }),
      viewer: () => {
        link = new ViewerProcess(binary, ['--hub', '--behind', '--not-key']);
        link.onMessage((m) => told.push(m));
        const send = link.send.bind(link);
        link.send = (m) => {
          sent.push(m);
          send(m);
        };
        return link;
      },
    });
    await until('the hub', () => sent.some((m) => m.op === 'hub'));
  }, 120_000);

  afterAll(async () => {
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
    link?.send({ op: 'quit' });
    await done;
    if (page) rmSync(dirname(page), { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }, 120_000);

  it(
    'has the UI automation to itself where a goal is open there, begun with no app chosen',
    async () => {
      // with the home screen in front Tests takes no app, and the goal asks the device which one is there: the first
      // case, as an app once chosen stays
      await new Adb().exec(serial, 'input keyevent 3');
      await live();
      link.send({ op: 'poke', place: 'Tests' });
      const goal = () => sent.filter((m) => m.op === 'path' && m.serial === serial).at(-1);
      await click('goal:reproduce_bug');
      await until('the goal open', () => goal()?.view !== undefined);
      expect(goal()?.view).not.toHaveProperty('app');
      link.send({ op: 'poke', place: 'Tests' });
      link.send({ op: 'poke', fill: APP });
      await click('testsSlower');
      await click('testsMeasures');
      const from = sent.length;
      await click('run:measure');
      await until('the UI automation free', async () => !(await automated()), 60_000);
      await until(
        'the measure under way',
        () => runs(from).some((r) => r.text?.includes('measuring ')),
        RUN_MS,
      );
      // the goal is still open, and its device is read no more by what would take it back
      expect(goal()?.view).toBeDefined();
      expect(await automated()).toBe(false);
      await click('run:measure');
      await until(
        'the measure ended',
        () => runs(from).some((r) => typeof r.code === 'number'),
        RUN_MS,
      );
      const { file } = runs(from).find((r) => typeof r.code === 'number') ?? {};
      if (file) rmSync(dirname(file), { recursive: true, force: true });
      // the fold stays as it is left too, and a press on it again would shut it
      await click('testsMeasures');
      await front();
      await live();
      await click('closeGoal');
      await until('the goal closed', () => goal()?.view === undefined);
    },
    RUN_MS * 2,
  );

  it(
    'names the test that failed in a run of Run My Tests, and shows its step on the device',
    async () => {
      const folder = join(home, 'my tests');
      mkdirSync(folder);
      const opens = `app ${APP}\nstop\nlaunch\nassert text="appdyno fixture"\n`;
      writeFileSync(join(folder, 'opens.flow'), opens);
      writeFileSync(join(folder, 'pays.flow'), `${opens}assert text="Paid" timeoutMs=2000\n`);
      await live();
      link.send({ op: 'poke', place: 'Tests' });
      link.send({ op: 'poke', fill: APP, folder });
      await click('testsRun');
      const from = sent.length;
      await click('run:flows');
      const end = () => runs(from, 'flows').find((r) => typeof r.code === 'number');
      await until('the run ended', () => end() !== undefined, RUN_MS);
      const said = runs(from, 'flows')
        .map((r) => r.text ?? '')
        .join('');
      console.log(said.slice(-1_500), JSON.stringify(end()));
      expect(end(), said).toMatchObject({
        code: 1,
        count: { passed: 1, failed: 1, all: 2 },
        failures: [{ name: 'pays', step: 4 }],
      });
      const asked = sent.length;
      await click('step:flows:0');
      type Shown = { run?: { state?: string }; file?: string; steps?: { ran?: string }[] };
      const shown = () =>
        sent
          .slice(asked)
          .map((m) => m as Shown)
          .find((m) => m.run?.state === 'failed' && m.steps);
      await until('the step in the Flow pane', () => shown() !== undefined, 120_000);
      expect(shown()?.file).toBe(join(folder, 'pays.flow'));
      expect(shown()?.steps?.map((st) => st.ran)).toEqual(['passed', 'passed', 'passed', 'failed']);
      const file = end()?.file;
      if (file) rmSync(dirname(file), { recursive: true, force: true });
      await front();
    },
    RUN_MS * 2,
  );

  it(
    'measures around tests run elsewhere until Stop, adds nothing to the device, and opens the page',
    async () => {
      // the device a person last showed is the one Tests works on, and it stays live behind the page until the measure
      await live();
      link.send({ op: 'poke', place: 'Tests' });
      link.send({ op: 'poke', fill: APP });
      await click('testsSlower');
      await click('testsMeasures');
      const from = sent.length;
      const before = await agents();
      const left = Date.now();
      await click('run:measure');
      // it ends the device's stream first, and its agent lets go of the device's one UI automation
      await until('the UI automation free', async () => !(await automated()), 60_000);
      console.log(`the UI automation free ${Date.now() - left} ms after the measure was started`);
      await until(
        'the measure under way',
        () => runs(from).some((r) => r.text?.includes('measuring ')),
        RUN_MS,
      );
      const during = await agents();
      const tests = await new Promise<string>((resolve) => {
        execFile(
          ADB,
          [
            '-s',
            serial,
            'shell',
            'am',
            'instrument',
            '-w',
            '-r',
            '-e',
            'class',
            `${APP}.WrappedCases`,
            `${APP}.test/android.test.InstrumentationTestRunner`,
          ],
          { timeout: RUN_MS },
          (_, out) => resolve(out),
        );
      });
      const after = await agents();
      await click('run:measure');
      await until(
        'the measure ended',
        () => runs(from).some((r) => typeof r.code === 'number'),
        RUN_MS,
      );
      const end = runs(from).find((r) => typeof r.code === 'number') ?? {};
      const said = runs(from)
        .map((r) => r.text ?? '')
        .join('');
      console.log(
        `${said.slice(-3_000)}\n${tests.slice(-2_000)}\nagents before ${before.length}, during ${during.length}, after ${after.length}`,
      );
      expect(end, said).toMatchObject({
        code: 0,
        stopped: true,
        file: expect.stringMatching(/\/measures\/.+\/index\.html$/) as unknown,
      });
      page = end.file ?? '';
      expect(existsSync(page)).toBe(true);
      // the window's own agent may be up, idle: the row starts none, and the case that takes UiAutomation had it
      expect(
        [...during, ...after].filter((a) => !before.includes(a)),
        'an agent the row started',
      ).toEqual([]);
      expect(tests).toMatch(/test=test1Scroll\r?\nINSTRUMENTATION_STATUS_CODE: 0\r?\n/);
      const measured = JSON.parse(readFileSync(join(dirname(page), 'measure.json'), 'utf8')) as {
        spans: { id: string }[];
        crashes: unknown[];
      };
      // no command of its own to read: the app's log marks it, and the crash is the run's
      expect(measured.spans.map((s) => s.id)).toEqual(['fixture.second']);
      expect(measured.crashes.length).toBe(1);
    },
    RUN_MS * 3,
  );
});
