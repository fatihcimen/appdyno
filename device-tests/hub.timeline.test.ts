import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  must,
  viewerTestBinary,
  ViewerProcess,
  type TimelineSays,
  type ViewerMessage,
} from '../packages/core/src/index.js';
import { DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import { runHub } from '../packages/hub/src/index.js';
import { pictureApart } from '@appdyno/testing/picture-apart.js';
import { SIM_FIXTURE } from './helpers.js';
import { REFUSED, talkServer } from './net-servers.js';
import { androidProvider, Simctl, simulatorProvider } from './workspace.js';
import { untilWithin } from './until.js';
import { expectSamePicture, shownByWindow } from './window-picture.js';

/**
 * The timeline under a device in the hub's real window, kept off every screen, on our own emulator
 * (APPDYNO_ANDROID_SERIAL) or simulator (APPDYNO_IOS_UDID): what an agent does through a server of its own, what a person
 * does in the window, a request that failed and a crash each stand on it, once and in the order they came. Chosen, the window
 * shows the screen as it was then, and a click there goes back to live and never reaches the device.
 * APPDYNO_TIMELINE_SHOTS names a folder for a picture of each state.
 */
const serial = process.env.APPDYNO_ANDROID_SERIAL ?? process.env.APPDYNO_IOS_UDID ?? '';
const android = !!process.env.APPDYNO_ANDROID_SERIAL;
const shots = process.env.APPDYNO_TIMELINE_SHOTS ?? '';
const main = join(import.meta.dirname, '../packages/appdyno/dist/main.js');
const APP = 'dev.appdyno.fixture';
const LIVE_MS = 180_000;
/** An act is told as it is heard, a request by the next read of the capture, every 3 s. */
const TOLD_MS = 6_000;
/** A crash once its report is written, which an emulator does only after its dialog is answered or goes. */
const CRASH_TOLD_MS = 60_000;
const CRASHED = 'appdyno fixture crashed';

const until = untilWithin(60_000);
const quiet = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.runIf(serial)("the timeline under a device's picture", () => {
  const told: ViewerMessage[] = [];
  const sent: Record<string, unknown>[] = [];
  let home: string;
  let link: ViewerProcess;
  let done: Promise<number>;
  let ctx: ServerContext;
  let agent: Client;
  let web: Awaited<ReturnType<typeof talkServer>>;

  const called = async (name: string, args: Record<string, unknown> = {}) => {
    const { content, isError } = await agent.callTool({ name, arguments: args });
    const text = content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
    expect(isError ? text : '').toBe('');
    return text;
  };
  const poke = (m: Record<string, unknown>) => link.send({ op: 'poke', stage: serial, ...m });
  /** The timeline after an act on it, or as it stands. */
  const line = async (act = 'read') => {
    const from = told.length;
    poke({ timeline: act });
    await until(`the timeline's ${act}`, () => told.slice(from).some((m) => m.op === 'clicked'));
    const said = told.slice(from).flatMap((m) => (m.op === 'clicked' && m.line ? [m.line] : []));
    return must(said[0], 'what the timeline says');
  };
  const lineOnce = async (what: string, test: (s: TimelineSays) => boolean, ms = TOLD_MS) => {
    const since = Date.now();
    let says = await line();
    while (!test(says) && Date.now() - since < ms) {
      await quiet(200);
      says = await line();
    }
    expect(test(says), `${what}: the timeline has ${JSON.stringify(says)}`).toBe(true);
    return says;
  };
  /** What a person sees of the device's screen in the window now. */
  const screen = () =>
    shownByWindow({
      tell: (m) => link.send({ ...(m as { op: 'snapshot'; file: string }), stage: serial }),
    });
  /** How many touches of a person's the window has sent its device. */
  const touches = () => told.filter((m) => m.op === 'touch' && m.stage === serial).length;
  const pictured = async (state: string) => {
    if (!shots) return;
    await quiet(600);
    const from = told.length;
    const file = join(shots, `${state}-${android ? 'android' : 'ios'}.png`);
    link.send({ op: 'snapshot', file });
    await until('a picture', () => told.slice(from).some((m) => m.op === 'snapped'));
  };

  beforeAll(async () => {
    if (shots) mkdirSync(shots, { recursive: true });
    home = mkdtempSync(join(tmpdir(), 'appdyno-hub-timeline-'));
    // a state of its own, which the server beside it shares: another hub on this Mac keeps its own
    process.env.APPDYNO_STATE_DIR = join(home, 'state');
    web = await talkServer();
    if (!android) await new Simctl().install(serial, SIM_FIXTURE);
    const binary = await viewerTestBinary();
    ctx = new ServerContext(
      { ...DEFAULT_POLICY, devices: new RegExp(`^${serial}$`) },
      [android ? androidProvider() : simulatorProvider()],
      { device: serial, app: APP },
    );
    done = runHub(ctx, {
      focus: false,
      behind: true,
      log: () => undefined,
      viewer: () => {
        link = new ViewerProcess(binary, ['--hub', '--behind']);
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
    const live = () => told.some((m) => m.op === 'first' && m.stage === serial);
    for (let tries = 0; !live() && tries < 18; tries++) {
      link.send({ op: 'poke', id: serial });
      await quiet(10_000);
    }
    await until('the device live in the hub', live, LIVE_MS);
    // as one line, however a person or a suite before left it on this Mac
    if ((await line()).open) await line('toggle');
    agent = new Client({ name: 'timeline-suite', version: '1' });
    await agent.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [main, 'mcp', '--device', serial, '--app', APP, '--allow-devices', `^${serial}$`],
        env: process.env as Record<string, string>,
      }),
    );
  }, LIVE_MS + 240_000);

  afterAll(async () => {
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
    await agent?.callTool({ name: 'capture_network', arguments: { action: 'stop' } });
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
    await agent?.close();
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
    link?.send({ op: 'quit' });
    await done;
    ctx.close();
    web.close();
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }, 120_000);

  it('has what an agent and a person did, each once and in the order they did it', async () => {
    await called('launch_app', { restart: true });
    await called('open_link', { url: 'appdyno-fixture://open/form' });
    const before = await lineOnce("the agent's two steps", (s) => s.events >= 2);
    poke({ x: 0.5, y: 0.5 });
    const after = await lineOnce("the person's tap", (s) => s.events === before.events + 1);
    expect(after.problems).toBe(0);
    expect((await line('previous')).says).toMatch(/ · You tapped$/);
    // told again by its next read, a step is still one mark
    await quiet(TOLD_MS);
    expect((await line()).events).toBe(after.events);
    await line('live');
  });

  it('shows the screen as it was at a step, and goes back to live by a click no app gets', async () => {
    await called('open_link', { url: 'appdyno-fixture://open/form' });
    await quiet(2_000);
    const then = await screen();
    await called('open_link', { url: 'appdyno-fixture://open/network' });
    await called('type_text', { selector: { id: 'url_input' }, text: 'abc', replace: true });
    await quiet(2_000);
    const now = await screen();
    await pictured('live');
    // what was typed, then the step that left the form, which began on it
    await line('previous');
    const at = await line('previous');
    expect(at.past).toMatch(/^Opened .*network · \d/);
    const past = await screen();
    expect(pictureApart(past, then).difference).toBeLessThan(pictureApart(past, now).difference);
    await pictured('past');
    // a click there is no touch of the device, and the next one is, as on any live screen
    const before = touches();
    poke({ x: 0.5, y: 0.6 });
    const live = await lineOnce('the device live again', (l) => l.past === '' && l.says === 'Live');
    expectSamePicture(await screen(), now);
    expect(touches()).toBe(before);
    poke({ x: 0.5, y: 0.6 });
    await lineOnce("the person's tap", (l) => l.events === live.events + 1);
    expect(touches()).toBeGreaterThan(before);
  });

  it('marks a request that failed as a problem, beside the steps, and opens it', async () => {
    await line('live');
    await called('capture_network', { action: 'start' });
    await called('open_link', { url: 'appdyno-fixture://open/network' });
    const host = android ? '10.0.2.2' : '127.0.0.1';
    const url = `http://${host}:${String(web.port)}${REFUSED.path}`;
    await called('type_text', { selector: { id: 'url_input' }, text: url, replace: true });
    const before = await line();
    await called('tap_screen', { selector: { id: 'fetch' } });
    await lineOnce('the request that failed', (s) => s.problems > before.problems);
    expect((await line('previousProblem')).says).toContain(
      `${REFUSED.path} · ${String(REFUSED.status)}`,
    );
    await pictured('problem');
    // one request is read as it comes, and then left alone: a read that began the next told the window 20 times a second
    const reads = () => sent.filter((m) => m.op === 'network' && m.stage === serial).length;
    const so = reads();
    await quiet(TOLD_MS);
    expect(reads() - so).toBeLessThan(6);
    await line('toggle');
    await line('live');
    await lineOnce("the app's readings", (s) => s.readings > 0);
    await pictured('lanes');
    await line('toggle');
    await line('live');
  });

  it('names an app that crashed, under an agent’s tap and under a person’s, each once', async () => {
    const crash = { selector: { id: 'crash' } };
    const opened = async () => {
      await called('launch_app', { restart: true });
      await called('open_link', { url: 'appdyno-fixture://open/crash' });
      await called('check_element', { ...crash, timeoutMs: 8_000 });
    };
    /** Its mark, once its report is written. A tap that ended it may stand just before, failed by its own answer. */
    const crashed = async (known: number) => {
      const since = Date.now();
      let says: string[] = [];
      while (!says.some((s) => s.includes(CRASHED)) && Date.now() - since < CRASH_TOLD_MS) {
        await quiet(500);
        if ((await line('live')).problems <= known) continue;
        says = [await line('previousProblem'), await line('previousProblem')].map((s) => s.says);
      }
      expect(says.join('\n')).toMatch(/appdyno fixture crashed · .*fixture crash(?: \(\S+\))?$/m);
      return line('live');
    };
    await line('live');
    await opened();
    const before = await line();
    const { content, isError } = await agent.callTool({ name: 'tap_screen', arguments: crash });
    const answer = content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
    // the call names what it did before the app ended, though the device's own answer went with the app
    if (isError) expect(answer).toMatch(/^APP_NOT_RUNNING: tapped .*"Crash"; the app died: /i);
    await crashed(before.problems);
    await pictured('crash');
    await opened();
    const { nodes } = await ctx.deviceFor(serial).tree();
    const [left, top, right, bottom] = must(
      nodes.find((n) => n.id?.endsWith('crash')),
      'the crash button',
    ).b;
    const { screen: size } = await ctx.deviceFor(serial).open();
    const then = await line();
    poke({ x: (left + right) / 2 / size.w, y: (top + bottom) / 2 / size.h });
    const second = await crashed(then.problems);
    expect(second.problems).toBe(then.problems + 1);
    // and it stands after the touch that made it
    expect((await line('previous')).says).toContain(CRASHED);
    expect((await line('previous')).says).toMatch(/ · You tapped$/);
    await line('live');
    // read again with the app's list of reports, each is one mark still
    await line('toggle');
    await quiet(TOLD_MS);
    expect((await line()).problems).toBe(second.problems);
    await pictured('crash-lanes');
    await line('toggle');
  });
});
