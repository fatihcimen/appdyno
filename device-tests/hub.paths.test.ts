import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterAll, assert, beforeAll, describe, expect, it } from 'vitest';
import {
  viewerBinary,
  ViewerProcess,
  type PathTold,
  type ViewerMessage,
} from '../packages/core/src/index.js';
import { Adb, androidProvider } from '../packages/driver-android/src/index.js';
import { simulatorProvider } from '../packages/driver-apple/src/index.js';
import { parseFlow, RunRecord } from '../packages/flows/src/index.js';
import { DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import { pathState, ticks } from '../packages/hub/src/path-state.js';
import { pathOf } from '../packages/hub/src/paths.js';
import { runHub } from '../packages/hub/src/index.js';
import { untilWithin } from './until.js';

/**
 * Catch a Bug on the fixture's crash button, on the simulator or the emulator APPDYNO_HUB_PATHS names (never a
 * default), with the fixture installed: first as a person catches it in the hub's real window kept behind, by Start
 * Recording and It Happened there; then by an agent through the real `appdyno mcp`, with nothing but the calls its
 * prompt gives, while the hub's window shows the same goal tick. What does the bug's tapping is an agent's call both
 * times, as a person's hands would be. Last, two builds are compared from the page Did the App Get Slower? by two
 * presses, on the app the page's own list has, the new one being the fixture as it is on the device, installed over
 * itself. The goals' folders are made in a project folder of the test's own, with its state.
 */
const serial = process.env.APPDYNO_HUB_PATHS ?? '';
const APP = 'dev.appdyno.fixture';
const MAIN = join(import.meta.dirname, '../packages/appdyno/dist/main.js');
const simulator = /^[0-9A-F]{8}-[0-9A-F]{4}-/i.test(serial);
const IDS = pathOf('reproduce_bug').steps.map((st) => st.id);
const CALL_MS = 300_000;

describe.runIf(serial)('a goal on a device, followed in the hub and by an agent', () => {
  const heard: ViewerMessage[] = [];
  const sent: Record<string, unknown>[] = [];
  const cwd = process.cwd();
  let home: string;
  let project: string;
  let link: ViewerProcess;
  let done: Promise<number>;
  let agent: Client;
  /** A tool's call as the agent makes it: a replay on a simulator runs past the client's minute. */
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await agent.callTool({ name, arguments: args }, { timeout: CALL_MS });
    const text = r.content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
    return { error: r.isError === true, text };
  };
  // what the hub said last, where a wait ends without what it waited for
  const until = untilWithin(90_000, () =>
    Promise.resolve(
      JSON.stringify([
        sent.filter((m) => m.op === 'note').slice(-3),
        view()?.doing,
        view()?.failed,
        view()?.steps.map((st) => `${st.id} ${String(st.done)}`),
      ]),
    ),
  );

  const view = () =>
    (sent.filter((m) => m.op === 'path' && m.serial === serial).at(-1) as PathTold | undefined)
      ?.view;
  const step = (id: string) => view()?.steps.find((st) => st.id === id);
  /** A step ticked, and the hub's window done with it: a button waits for the one under way. */
  const ticked = (id: string, ms?: number) =>
    until(`${id} ticked in the hub`, () => step(id)?.done === true && !view()?.doing, ms);
  /** A real click on a control by its name, once the window shows it: a place stands up a moment after its row. */
  const click = async (name: string) => {
    let said: { found?: boolean; isIt?: unknown } | undefined;
    await until(`a click on ${name}`, async () => {
      heard.length = 0;
      link.send({ op: 'poke', clickOn: name });
      const mine = () => heard.find((m) => m.op === 'clicked' && m.name === name);
      await untilWithin(10_000)('its answer', () => mine() !== undefined);
      said = mine() as typeof said;
      // what took the click is the control, and no view over it: a pane may still be coming up
      return said?.found === true && Boolean(said.isIt);
    });
  };
  const called = async (tool: string, args: Record<string, unknown>) => {
    const r = await call(tool, args);
    expect(r.error, `${tool} ${JSON.stringify(args)}: ${r.text}`).toBe(false);
    return r;
  };
  /** The bug, as a person's hands would do it: the crash screen, and its button, which the app dies under. */
  const crash = async () => {
    await called('open_link', { url: 'appdyno-fixture://open/crash' });
    await called('check_element', { selector: { id: 'crash' }, timeoutMs: 8_000 });
    const r = await call('tap_screen', { selector: { id: 'crash' } });
    if (r.error) expect(r.text).toContain('the app died');
  };

  /** What the goal's folder holds once it is bundled: the steps, the moment, the replay and its record, the page. */
  const holds = (dir: string) => {
    const files = readdirSync(dir);
    const flow = parseFlow(readFileSync(join(dir, 'repro.flow'), 'utf8'));
    expect(flow.steps.some((st) => st.selector?.id === 'crash')).toBe(true);
    expect(files.some((f) => f.includes('-flight-'))).toBe(true);
    const record = RunRecord.parse(JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8')));
    expect(record.cases).toHaveLength(1);
    const page = readFileSync(join(dir, 'index.html'), 'utf8');
    expect(page).toContain('The app crashed: ');
    expect(page).toContain('Reproduced on replay');
    return { files, record };
  };

  beforeAll(async () => {
    home = mkdtempSync(join(tmpdir(), 'appdyno-hub-paths-'));
    process.env.APPDYNO_STATE_DIR = join(home, 'state');
    project = join(home, 'project');
    mkdirSync(project);
    // a goal's folder is made in the project the hub runs in: this test's own
    process.chdir(project);
    if (simulator) execFileSync('xcrun', ['simctl', 'launch', serial, APP]);
    else
      execFileSync('adb', [
        '-s',
        serial,
        'shell',
        'am',
        'start',
        '-W',
        '-n',
        `${APP}/.MainActivity`,
      ]);
    const binary = await viewerBinary();
    const policy = { ...DEFAULT_POLICY, devices: new RegExp(`^${serial}$`) };
    const provider = simulator ? simulatorProvider() : androidProvider(new Adb());
    done = runHub(new ServerContext(policy, [provider]), {
      focus: false,
      behind: true,
      log: () => undefined,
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
    await until('the app in front named', () => sent.some((m) => m.op === 'results' && m.app));
    agent = new Client({ name: 'hub-paths-test', version: '1' });
    await agent.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [MAIN, 'mcp', '--device', serial, '--app', APP, '--allow-devices', `^${serial}$`],
        env: process.env as Record<string, string>,
        cwd: project,
      }),
    );
  }, 300_000);

  afterAll(async () => {
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
    await agent?.close();
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
    link?.send({ op: 'quit' });
    await done;
    process.chdir(cwd);
    // an emulator's crash dialog holds the crashed process, and the next suite would read the dialog for the app
    if (!simulator) execFileSync('adb', ['-s', serial, 'shell', 'am', 'force-stop', APP]);
    // the server and the hub write their last state as they go
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }, 90_000);

  it('catches the crash by two presses, and the folder holds what happened', async () => {
    link.send({ op: 'poke', place: 'Tests' });
    await click('goal:reproduce_bug');
    await until('the goal open', () => view()?.path === 'reproduce_bug');
    const dir = String(view()?.dir);
    expect(dir.startsWith(join(realpathSync(project), 'appdyno-repro')), dir).toBe(true);
    // the press alone started the app again, turned the flight recorder on and began to record
    for (const id of ['start', 'keep', 'record']) await ticked(id);
    expect(view()?.recording?.last).toBe(30);
    await crash();
    await ticked('do');
    // a crash keeps its page by itself
    await ticked('happened', 60_000);
    // saved, and replayed once
    await click('step:happened');
    await ticked('replay', 300_000);
    expect(step('save')?.done).toBe(true);
    expect(view()?.recording).toBeUndefined();
    // a crash after the step that caused it leaves the run passed, and the flight recorder's page says so
    await until('what the replay showed', () =>
      /^(reproduced on replay|the replay passed, and the flight recorder kept a page)/.test(
        step('replay')?.said ?? '',
      ),
    );
    await click('step:bundle');
    await ticked('bundle', 120_000);
    holds(dir);
    await click('closeGoal');
    await until('the goal closed', () => view() === undefined);
  }, 900_000);

  it('reproduces it again by an agent with only the calls its prompt gives, and the hub sees each tick', async () => {
    const prompt = async (again = false) => {
      const r = await agent.getPrompt({
        name: 'reproduce_bug',
        arguments: { app: APP, ...(again && { new: 'yes' }) },
      });
      const [m] = r.messages;
      assert(m?.content.type === 'text');
      return m.content.text;
    };
    // a goal the hub left open keeps its flight recorder on in the window, and the device runs one at a time
    if (view()) {
      await click('closeGoal');
      await until('the goal closed', () => view() === undefined);
    }
    let text = await prompt(true);
    const dir = /Folder: (.*)\.$/m.exec(text)?.[1] ?? '';
    for (let round = 0; round < 24; round++) {
      const next = text.split('\n').find((l) => /^\d+\. (?!\[done\])/.test(l));
      if (!next) break;
      const id = IDS[Number(next.split('.')[0]) - 1];
      if (id === 'do') await crash();
      // what keeps its page by itself is given its time first
      else if (
        id !== 'happened' ||
        !(await ticked('happened', 60_000).then(
          () => true,
          () => false,
        ))
      )
        for (const [, tool, args] of next.matchAll(/([a-z_]+) (\{[^{}]*\})(?=; then |\. )/g))
          await called(String(tool), JSON.parse(String(args)) as Record<string, unknown>);
      text = await prompt();
    }
    expect(text.split('\n').filter((l) => /^\d+\. \[done\]/.test(l))).toHaveLength(IDS.length);
    const s = await pathState(serial);
    assert(s);
    expect(ticks(s).filter((t) => !t.done)).toEqual([]);
    await until(
      'every step ticked in the hub',
      () => view()?.steps.every((st) => st.done) === true,
    );
    expect(existsSync(dir)).toBe(true);
    holds(dir);
  }, 900_000);

  /** The fixture as the device has it, installed over itself: the same version, as a build made while working on it is. */
  const installAgain = () => {
    const file = join(home, simulator ? 'fixture.app' : 'fixture.apk');
    if (simulator) {
      const at = execFileSync('xcrun', ['simctl', 'get_app_container', serial, APP, 'app']);
      execFileSync('cp', ['-R', at.toString().trim(), file]);
      execFileSync('xcrun', ['simctl', 'install', serial, file]);
      return;
    }
    const at = execFileSync('adb', ['-s', serial, 'shell', 'pm', 'path', APP]).toString();
    execFileSync('adb', ['-s', serial, 'pull', at.trim().replace('package:', ''), file]);
    execFileSync('adb', ['-s', serial, 'install', '-r', file]);
  };

  it('compares two builds by two presses on their own page, and notices the new one by itself', async () => {
    if (view()) {
      await click('closeGoal');
      await until('the goal closed', () => view() === undefined);
    }
    link.send({ op: 'poke', place: 'Tests' });
    // the page's list of apps is the device's own, the fixture among the person's
    await until('the apps of the device', () =>
      sent.some((m) => {
        const { apps } = m as { apps?: { of?: string; own?: { id: string }[] } };
        return apps?.of === serial && apps.own?.some((one) => one.id === APP) === true;
      }),
    );
    link.send({ op: 'poke', fill: APP });
    // an agent that has the device is said as a person reads it, and nothing is measured under it
    await called('open_link', { url: 'appdyno-fixture://open/form' });
    await click('testsSlower');
    await click('testsByHand');
    await click('goal:check_slowdown');
    await until(
      'what holds the device',
      () => view()?.failed?.said.startsWith('An agent or') === true,
    );
    expect(step('measure-before')?.done).toBe(false);
    await agent.close();
    const from = sent.length;
    await click('goal:check_slowdown');
    await until('the step under way', () => view()?.doing === 'measure-before');
    const measured = async (id: string) => {
      await until(
        `${id} over`,
        () => !view()?.doing && Boolean(step(id)?.done || view()?.failed),
        600_000,
      );
      expect(view()?.failed).toBeUndefined();
    };
    await measured('measure-before');
    const runs = sent.slice(from).flatMap((m) => (m as PathTold).view?.run ?? []);
    expect(runs.at(-1)).toEqual({ at: 3, of: 3 });
    expect(step('install')?.done).toBe(false);
    installAgain();
    await ticked('install');
    await click('goal:check_slowdown');
    await measured('verdict');
    expect(step('measure-after')?.done).toBe(true);
    // the same build twice: what it says is the gate's, and it says something
    expect(step('verdict')?.said).toBeTruthy();
    console.log(`two builds: ${String(step('verdict')?.said)}`);
    // the page is still the one pressed on
    await click('testsBack');
  }, 1_800_000);
});
