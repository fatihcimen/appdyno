import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  viewerBinary,
  ViewerProcess,
  type PathTold,
  type ViewerMessage,
} from '../packages/core/src/index.js';
import { simulatorProvider } from '../packages/driver-apple/src/index.js';
import { DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import { hubServices } from '../packages/appdyno/src/hub-services.js';
import { runHub } from '../packages/hub/src/index.js';
import { untilWithin } from './until.js';

/**
 * Two builds compared by one press of Compare on Did the App Get Slower?, in the hub's real window kept behind, on the
 * simulator APPDYNO_HUB_BUILDS names (never a default) with the fixture installed: made of the fixture the simulator
 * has, as versions 1.4 (3) and 1.5 (4). Each is installed from its file over what is there, and its data stays; a Stop
 * before that leaves the old one there. The fixture that was there is put back last. APPDYNO_SHOTS names a folder for
 * pictures of the page.
 */
const serial = process.env.APPDYNO_HUB_BUILDS ?? '';
const shots = process.env.APPDYNO_SHOTS;
const APP = 'dev.appdyno.fixture';
const MAIN = join(import.meta.dirname, '../packages/appdyno/dist/main.js');

describe.runIf(serial)('two builds compared by one press in the hub', () => {
  const heard: ViewerMessage[] = [];
  const sent: Record<string, unknown>[] = [];
  const cwd = process.cwd();
  let home: string;
  let link: ViewerProcess;
  let done: Promise<number>;

  const view = () =>
    (sent.filter((m) => m.op === 'path' && m.serial === serial).at(-1) as PathTold | undefined)
      ?.view;
  const until = untilWithin(90_000, () =>
    Promise.resolve(
      JSON.stringify([
        sent.filter((m) => m.op === 'note').slice(-3),
        view()?.doing,
        view()?.failed,
      ]),
    ),
  );
  const simctl = (...args: string[]) =>
    execFileSync('xcrun', ['simctl', ...args])
      .toString()
      .trim();
  const container = (kind: string) => simctl('get_app_container', serial, APP, kind);
  const installed = () =>
    execFileSync('plutil', [
      ...['-extract', 'CFBundleShortVersionString', 'raw'],
      join(container('app'), 'Info.plist'),
    ])
      .toString()
      .trim();
  const click = async (name: string) => {
    let said: { found?: boolean; isIt?: unknown } | undefined;
    await until(`a click on ${name}`, async () => {
      heard.length = 0;
      link.send({ op: 'poke', clickOn: name });
      const mine = () => heard.find((m) => m.op === 'clicked' && m.name === name);
      await untilWithin(10_000)('its answer', () => mine() !== undefined);
      said = mine() as typeof said;
      return said?.found === true && Boolean(said.isIt);
    });
  };
  /** The window's words, as a person reads them, and its picture where one is asked for. */
  const look = async (name?: string) => {
    heard.length = 0;
    link.send({
      op: 'snapshot',
      file: shots && name ? join(shots, `${name}.png`) : '',
    });
    await untilWithin(30_000)('a snapshot', () => heard.some((m) => m.op === 'snapped'));
    const { parts } = heard.find((m) => m.op === 'snapped') as {
      parts?: { text?: string }[];
    };
    return parts?.flatMap((part) => part.text ?? []).join(' | ') ?? '';
  };
  /** The fixture as the simulator has it, as another version of it. */
  const build = (version: string, number: string) => {
    const file = join(home, version, 'Fixture.app');
    mkdirSync(join(home, version));
    cpSync(join(home, 'was', 'Fixture.app'), file, { recursive: true });
    const plist = join(file, 'Info.plist');
    execFileSync('plutil', ['-replace', 'CFBundleShortVersionString', '-string', version, plist]);
    execFileSync('plutil', ['-replace', 'CFBundleVersion', '-string', number, plist]);
    execFileSync('codesign', [
      ...['--force', '--sign', '-', '--preserve-metadata=entitlements'],
      file,
    ]);
    return file;
  };

  beforeAll(async () => {
    home = mkdtempSync(join(tmpdir(), 'appdyno-hub-builds-'));
    process.env.APPDYNO_STATE_DIR = join(home, 'state');
    mkdirSync(join(home, 'project'));
    process.chdir(join(home, 'project'));
    mkdirSync(join(home, 'was'));
    cpSync(container('app'), join(home, 'was', 'Fixture.app'), {
      recursive: true,
    });
    const binary = await viewerBinary();
    const policy = { ...DEFAULT_POLICY, devices: new RegExp(`^${serial}$`) };
    const ctx = new ServerContext(policy, [simulatorProvider()]);
    done = runHub(ctx, {
      focus: false,
      behind: true,
      log: () => undefined,
      // what reads the answer for the page
      services: hubServices({
        home,
        env: process.env,
        mcpCommand: [process.execPath, MAIN, 'mcp'],
        policy,
        measurements: ctx.measurementsDir,
        perf: ctx.perfDir,
        doctor: () => Promise.resolve([]),
      }),
      viewer: () => {
        link = new ViewerProcess(binary, ['--hub', '--behind', '--not-key']);
        link.onMessage((m) => heard.push(m));
        const send = link.send.bind(link);
        link.send = (m) => {
          sent.push(m);
          send(m);
        };
        return link;
      },
    });
    await until('the device live', () => heard.some((m) => m.op === 'first'), 180_000);
  }, 300_000);

  afterAll(async () => {
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
    link?.send({ op: 'quit' });
    await done;
    process.chdir(cwd);
    simctl('install', serial, join(home, 'was', 'Fixture.app'));
    rmSync(home, { recursive: true, force: true });
  });

  /** The two builds the page's answer is of, once it was read; the Performance pane's `results` are a list. */
  const compared = () =>
    sent
      .flatMap((m) => (m.op === 'results' ? [] : [m.results as { compared?: object } | undefined]))
      .findLast((r) => r !== undefined)?.compared;

  /** A wait for the comparison, ended at once by what the page says it stopped for, as a Mac too busy to measure on. */
  const going = (what: string, test: () => boolean, ms: number) =>
    until(
      what,
      () => {
        const why = view()?.failed;
        if (why) throw new Error(`${why.step}: ${why.said}`);
        return test();
      },
      ms,
    );

  it('installs and measures each, and says what they came to by their versions', async () => {
    const [old, next] = [build('1.4', '3'), build('1.5', '4')];
    const kept = () => join(container('data'), 'Documents', 'hub-builds.txt');
    mkdirSync(join(container('data'), 'Documents'), { recursive: true });
    writeFileSync(kept(), 'kept');
    link.send({ op: 'poke', place: 'Tests' });
    // the tests' rows come anew as what the hub reads for them comes, and a click just then opens nothing
    await until('the page open', async () => {
      link.send({ op: 'poke', clickOn: 'testsSlower' });
      return (await look()).includes('Two Builds');
    });
    link.send({ op: 'poke', fill: APP });
    link.send({ op: 'poke', build: 'old', file: old });
    link.send({ op: 'poke', build: 'new', file: next });
    // by what the page says, in any language: each row is filled as its file is read
    await until('both builds named on the page', async () => {
      const words = await look();
      return words.includes('1.4 (3)') && words.includes('1.5 (4)');
    });
    console.log(`chosen: ${await look('chosen')}`);

    // ended as the old one is measured, it stays there, and nothing more is done
    await click('testsCompare');
    await until('the old build measured', () => view()?.doing === 'measure-before', 300_000);
    expect(installed()).toBe('1.4');
    await click('testsCompareStop');
    await until('its end', () => view()?.failed?.stopped === true && !view()?.doing, 120_000);
    // what the device has now is read again, and offered again once it is known
    await until('the one on the device offered', async () =>
      (await look()).includes('Use the One on the Device'),
    );
    console.log(`stopped: ${await look('stopped')}`);
    expect(view()?.failed?.said).toBe('Stopped. The old build stays on the device.');
    expect(installed()).toBe('1.4');

    const from = sent.length;
    await click('testsCompare');
    await until('it begun again', () => view()?.doing !== undefined);
    await going('a second run', () => view()?.run?.at === 2, 600_000);
    console.log(`under way: ${await look('under-way')}`);
    await going('the answer', () => !view()?.doing && !!view()?.steps.at(-1), 900_000);
    expect(view()?.failed).toBeUndefined();
    const views = sent.slice(from).map((m) => (m as PathTold).view);
    const steps = views.flatMap((v) => v?.doing ?? []).filter((id, at, all) => id !== all[at - 1]);
    expect(steps).toEqual(['before', 'measure-before', 'install', 'measure-after', 'verdict']);
    expect(installed()).toBe('1.5');
    // each went over what was there: what the app had kept is still its own
    expect(readFileSync(kept(), 'utf8')).toBe('kept');
    rmSync(kept());
    await until('the answer read', () => compared() !== undefined);
    expect(compared()).toMatchObject({
      builds: {
        before: { version: '1.4 (3)', runs: 3 },
        now: { version: '1.5 (4)', runs: 3 },
      },
    });
    console.log(`answered: ${await look('answered')}`);
  }, 2_400_000);
});
