import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { liveMirror } from '@appdyno/ops';
import {
  decodePng,
  must,
  viewerTestBinary,
  ViewerProcess,
  type ViewerMessage,
  type ViewerOrder,
} from '../packages/core/src/index.js';
import { Adb, androidProvider } from '../packages/driver-android/src/index.js';
import { simulatorProvider } from '../packages/driver-apple/src/index.js';
import { DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import { runHub, runMirrors } from '../packages/hub/src/index.js';
import { pushTypesOf } from './helpers.js';
import { untilWithin } from './until.js';

/**
 * The pictures of the Mac app at work that the README and the site show, taken again from the app as it is: the hub
 * and a device's own window, real and kept off every screen, on our own simulator (APPDYNO_PICTURES_SIM; never a
 * default) with the fixture and the shop example installed. Each goes into the folder APPDYNO_PICTURES names, with the
 * Mac's load as it was taken beside it; one taken over a load of 8 is taken again. APPDYNO_PICTURES_PART names what is
 * taken, comma between: `hub` (the shop's checkout crashed under an AI client, and the window shows the screen as it was
 * at the tap that did it, over the timeline's lanes), `checkout` (the frames of the same checkout, and its calls with
 * their times), `app` (the same film of a real app on an emulator of ours, APPDYNO_PICTURES_EMULATOR, with its debug
 * build installed anew) and `windows` (the window in its light look with the fixture's push on the home screen, then in its dark
 * look with the push filled in its Send panel).
 * APPDYNO_HUB_LANGUAGE says the language. scripts/readme-pictures.mjs runs it and cuts what it takes.
 */
const folder = process.env.APPDYNO_PICTURES ?? '';
const udid = process.env.APPDYNO_PICTURES_SIM ?? '';
const parts = new Set((process.env.APPDYNO_PICTURES_PART ?? '').split(','));
/** What the hub shows: our simulator, or our emulator for the film of a real app. */
const shown = parts.has('app') ? (process.env.APPDYNO_PICTURES_EMULATOR ?? '') : udid;
const language = process.env.APPDYNO_HUB_LANGUAGE ?? 'en';
const languageArgs = language === 'en' ? [] : ['-AppleLanguages', `(${language})`];
const main = join(import.meta.dirname, '../packages/appdyno/dist/main.js');
const FIXTURE = 'dev.appdyno.fixture';
const SHOP = 'dev.appdyno.shop';
const WIKIPEDIA = 'org.wikipedia';
/** The 1-minute load a picture may be taken under: over it, the Mac's work shows in the readings. */
const LOAD = 8;
/** The load the hub's checkout begins under: a calm Mac, whose own work is not in the timeline's readings. */
const CALM = 2;
/** What the toolbar says while a past screen shows. */
const PAST: Record<string, string> = { en: 'Past Screen', tr: 'Geçmiş Ekran' };
/** How long a client that calls no more still has the strip under the device. */
const LEFT_MS = 60_000;
const PUSH = { title: 'Order 42 shipped', body: 'Arriving today', data: 'order=42' };
const LIVE_MS = 180_000;
/** A server's first call may first build its runner. */
const FIRST_MS = 420_000;
const FPS = 8;
/** A banner's grey over the home screen's top, against the screen before it: far more than a picture's own noise. */
const BANNER = 12;

const until = untilWithin(60_000);
const quiet = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Waits until the Mac's load is at or under `limit`, and says what it is. */
async function underLoad(limit = LOAD, ms = 10 * 60_000) {
  await until(`a load under ${String(limit)}`, () => (loadavg()[0] ?? 0) <= limit, ms);
  return loadavg()[0] ?? 0;
}

/** A window opened this soon after a crash has it on its timeline. */
const CRASH_MS = 5 * 60_000 + 5_000;

/** Waits until the shop's last crash, of the run before this one, is too old for a window that opens now to show it. */
async function pastCrashes() {
  const reports = join(homedir(), 'Library/Logs/DiagnosticReports');
  const last = readdirSync(reports)
    .filter((f) => /^Shop-.*\.ips$/.test(f))
    .map((f) => statSync(join(reports, f)).mtimeMs);
  await quiet(Math.max(0, ...last.map((at) => at + CRASH_MS - Date.now())));
}

type Called = {
  name: string;
  args: Record<string, unknown>;
  at: number;
  ms: number;
  error: boolean;
  text: string;
};

/** An MCP client that gives no name, through a server of its own on our device alone, keeping state in `state`. */
async function agentIn(state: string, serial = udid) {
  const client = new Client({ name: '', version: '1' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [main, 'mcp', '--device', serial, '--allow-devices', `^${serial}$`],
      env: { ...(process.env as Record<string, string>), APPDYNO_STATE_DIR: state },
    }),
  );
  const calls: Called[] = [];
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const at = Date.now();
    const r = await client.callTool({ name, arguments: args });
    const content = r.content as { type: string; text?: string }[];
    const text = content.find((c) => c.type === 'text')?.text ?? '';
    const done = { name, args, at, ms: Date.now() - at, error: r.isError === true, text };
    calls.push(done);
    return done;
  };
  return { client, call, calls };
}
type Agent = Awaited<ReturnType<typeof agentIn>>;

/** An agent's steps that must come through, each followed by a moment to see it. */
function stepsOf(agent: Agent) {
  const go = async (name: string, args: Record<string, unknown> = {}) => {
    const said = await agent.call(name, args);
    expect(said.error, `${name}: ${said.text}`).toBe(false);
    await quiet(1_200);
  };
  return { go, tap: (selector: Record<string, unknown>) => go('tap_screen', { selector }) };
}

/**
 * What a fresh install of the real app shows once, gone through by a client of its own before the hub opens, whose
 * steps and log are not the film's: its first pages, the offer of its widget, and an article's first tip.
 */
async function pastFirstPages() {
  const agent = await agentIn(mkdtempSync(join(tmpdir(), 'appdyno-readme-first-')), shown);
  const { go, tap } = stepsOf(agent);
  await go('launch_app', { app: WIKIPEDIA, restart: true });
  for (let page = 0; page < 3; page++) await tap({ text: 'Forward' });
  await tap({ text: 'Skip' });
  await tap({ id: 'nav_tab_search' });
  await agent.call('tap_screen', { selector: { text: 'Close' } });
  await tap({ id: 'search_text_view' });
  await go('type_text', { text: 'Ankara', selector: { id: 'search_src_text' } });
  await tap({ id: 'search_list0' });
  // around the new year the first article comes under the app's look back on the old one
  await agent.call('tap_screen', { selector: { text: 'Close' } });
  await tap({ text: 'Got it' });
  await agent.client.close();
  execFileSync('adb', ['-s', shown, 'logcat', '-c']);
}

/** A viewer that keeps what it was told and what it said, for a test to wait on. */
function viewer(args: string[], binary: string) {
  const link = new ViewerProcess(binary, ['--behind', ...args, ...languageArgs]);
  const told: ViewerMessage[] = [];
  const sent: Record<string, unknown>[] = [];
  link.onMessage((m) => told.push(m));
  const tell = link.send.bind(link);
  link.send = (m) => {
    sent.push(m);
    tell(m);
  };
  return { link, told, sent };
}
type Viewer = ReturnType<typeof viewer>;

/**
 * A picture of a window to `name`.png, at a load under LOAD; the words it shows and the load beside it. `order` asks
 * for it, the window's snapshot by default.
 */
async function picture(
  v: Viewer,
  name: string,
  order = (file: string): ViewerOrder => ({ op: 'snapshot', file }),
) {
  for (;;) {
    const before = await underLoad();
    const file = join(folder, `${name}.png`);
    const from = v.told.length;
    v.link.send(order(file));
    await until('a picture', () => v.told.slice(from).some((m) => m.op === 'snapped'));
    const snapped = v.told.slice(from).find((m) => m.op === 'snapped') as unknown as {
      ok: boolean;
      parts?: { text: string }[];
    };
    expect(snapped.ok, name).toBe(true);
    const load = Math.max(before, loadavg()[0] ?? 0);
    if (load > LOAD) continue;
    writeFileSync(
      join(folder, `${name}.json`),
      JSON.stringify({ load, parts: snapped.parts }, null, 1),
    );
    return (snapped.parts ?? []).map((p) => p.text);
  }
}

describe.runIf(folder && shown && ['hub', 'checkout', 'app'].some((part) => parts.has(part)))(
  'the hub at work, as the README shows it',
  () => {
    let v: Viewer;
    let done: Promise<number>;
    let ctx: ServerContext;
    let agent: Agent;
    const poke = (m: Record<string, unknown>) => v.link.send({ op: 'poke', ...m });
    /** The Inspector on the stage, by the tab a person clicks. */
    const tab = async (clickOn: string) => {
      const from = v.told.length;
      poke({ stage: shown, clickOn });
      await until(`a click on ${clickOn}`, () =>
        v.told.slice(from).some((m) => m.op === 'clicked'),
      );
    };
    const driving = () => v.sent.findLast((m) => m.op === 'agent')?.driving === true;
    /** The timeline after an act on it, or as it stands. */
    const line = async (act = 'read') => {
      const from = v.told.length;
      poke({ stage: shown, timeline: act });
      const said = () =>
        v.told.slice(from).flatMap((m) => (m.op === 'clicked' && m.line ? [m.line] : []))[0];
      await until(`the timeline's ${act}`, () => said() !== undefined);
      return must(said(), 'what the timeline says');
    };
    /** The shop's checkout from its list to its last tap, which ends the app, as a person would pace it. */
    const checkout = async () => {
      await agent.call('read_screen');
      await quiet(1_200);
      await agent.call('tap_screen', { selector: { text: 'Coffee beans' } });
      await quiet(1_000);
      for (let i = 0; i < 3; i++) {
        await agent.call('tap_screen', { selector: { text: 'Add to cart' } });
        await quiet(500);
      }
      await agent.call('tap_screen', { selector: { text: 'Cart (3)' } });
      await quiet(1_000);
      await agent.call('tap_screen', { selector: { text: 'Checkout' } });
      await quiet(1_200);
      const order = await agent.call('tap_screen', { selector: { text: 'Place order' } });
      expect(order.text).toMatch(/^APP_NOT_RUNNING/);
      expect(order.text).toContain('Fatal error: Index out of range');
    };

    beforeAll(async () => {
      mkdirSync(folder, { recursive: true });
      if (parts.has('app')) await pastFirstPages();
      else await pastCrashes();
      // the hub and the client share a state folder of their own: the client's calls are what the hub shows it doing
      const state = mkdtempSync(join(tmpdir(), 'appdyno-readme-hub-'));
      process.env.APPDYNO_STATE_DIR = state;
      // the list names our device alone, and nothing of any other on this Mac
      const policy = { ...DEFAULT_POLICY, devices: new RegExp(`^${shown}$`) };
      const provider = parts.has('app') ? androidProvider(new Adb()) : simulatorProvider();
      ctx = new ServerContext(policy, [provider], {});
      const binary = await viewerTestBinary();
      done = runHub(ctx, {
        focus: false,
        behind: true,
        log: () => undefined,
        viewer: () => {
          v = viewer(['--hub', '--appearance', 'dark'], binary);
          return v.link;
        },
      });
      agent = await agentIn(state, shown);
      await until(
        'the list',
        () => (v as Viewer | undefined)?.sent.some((m) => Array.isArray(m.devices)) === true,
      );
      poke({ id: shown });
      await until('the device live', () => v.told.some((m) => m.op === 'first'), LIVE_MS);
      await tab('tabEvents');
    }, FIRST_MS + CRASH_MS);

    afterAll(async () => {
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
      await agent?.client.close();
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
      v?.link.send({ op: 'quit' });
      await done;
      ctx.close();
    }, 120_000);

    it.runIf(parts.has('hub'))(
      'is pictured at the tap that took the shop down, as the screen was, over what led to it',
      async () => {
        // the device's boot behind it and the Mac calm: the lanes' readings are of the shop alone
        const calm = await underLoad(CALM, 25 * 60_000);
        console.log(`hub-${language}: the checkout begins at a load of ${calm.toFixed(2)}`);
        if (!(await line('toggle')).open) await line('toggle');
        // an app of the person's own in front, whose numbers the lanes show: a system app's they do not
        await agent.call('launch_app', { app: SHOP, restart: true });
        await quiet(4_000);
        await checkout();
        await until('the client gone from the device', () => !driving(), LEFT_MS);
        // the crash first, and a step on from it the tap that made it
        let at = await line('previousProblem');
        for (let i = 0; i < 3 && !at.says.includes('Place order'); i++) at = await line('previous');
        expect(at.says).toContain('Place order');
        await tab('timelineAll');
        // past the card's own fade as it comes
        await quiet(1_000);
        const words = await picture(v, `hub-${language}`);
        expect(words).toContain(PAST[language]);
        expect(words.some((w) => w.includes('Place order'))).toBe(true);
      },
      FIRST_MS + 40 * 60_000,
    );

    /** The hub filmed into `name` while `act` goes on, each call with its time, from a moment before to one after. */
    const filmed = async (name: string, act: () => Promise<void>) => {
      const film = join(folder, name);
      mkdirSync(film, { recursive: true });
      await underLoad();
      agent.calls.length = 0;
      const frames: { file: string; at: number }[] = [];
      const filming = new AbortController();
      const camera = (async () => {
        for (let n = 0; !filming.signal.aborted; n++) {
          const at = Date.now();
          const file = join(film, `f${String(n).padStart(5, '0')}.png`);
          const from = v.told.length;
          v.link.send({ op: 'snapshot', file });
          await until('a frame', () => v.told.slice(from).some((m) => m.op === 'snapped'));
          frames.push({ file, at });
          await quiet(1000 / FPS - (Date.now() - at));
        }
      })();
      const started = Date.now();
      const loads = [loadavg()[0] ?? 0];
      await quiet(2_000);
      await act();
      await quiet(6_000);
      filming.abort();
      await camera;
      loads.push(loadavg()[0] ?? 0);
      const run = { started, ended: Date.now(), loads, frames, calls: agent.calls };
      writeFileSync(join(film, 'run.json'), JSON.stringify(run, null, 1));
      // the load the film was made under, the first and the last: over LOAD, it is made again
      expect(Math.max(...loads)).toBeLessThanOrEqual(LOAD);
    };

    it.runIf(parts.has('checkout'))(
      "is filmed as the client takes the shop's checkout to its crash, each call with its time",
      async () => {
        // a known start, before the film begins: the shop anew, its cart empty
        await agent.call('launch_app', { app: SHOP, restart: true });
        await quiet(4_000);
        await filmed('checkout', checkout);
      },
      FIRST_MS + 300_000,
    );

    it.runIf(parts.has('app'))(
      'is filmed as the client goes through a real app: a search, an article, a link in it, and what it cost',
      async () => {
        const { go, tap } = stepsOf(agent);
        await go('launch_app', { app: WIKIPEDIA, restart: true });
        if (!(await line()).open) await line('toggle');
        await quiet(6_000);
        await filmed('app', async () => {
          await go('read_screen');
          await tap({ id: 'nav_tab_search' });
          await tap({ id: 'search_text_view' });
          await go('type_text', { text: 'Istanbul', selector: { id: 'search_src_text' } });
          await tap({ id: 'search_list0' });
          await tap({ text: 'Constantinople' });
          await tap({ text: 'Read article' });
          await go('measure_performance', { metric: 'snapshot' });
        });
      },
      FIRST_MS + 600_000,
    );
  },
);

/** The device's screen alone, as the window shows it now. */
async function screenOf(v: Viewer, name: string) {
  const file = join(folder, `screen-${name}.png`);
  const from = v.told.length;
  v.link.send({ op: 'snapshot', file, screen: true });
  await until('a picture of the screen', () => v.told.slice(from).some((m) => m.op === 'snapped'));
  return readFileSync(file);
}

/** How far two pictures of a screen are apart where a banner comes down, its top fifth: in levels of 255. */
function topApart(a: Buffer, b: Buffer) {
  const [x, y] = [decodePng(a), decodePng(b)];
  if (!x || !y) return 0;
  if (x.width !== y.width || x.height !== y.height) return 0;
  let sum = 0;
  let seen = 0;
  for (let row = Math.round(x.height * 0.04); row < x.height * 0.2; row += 2)
    for (let col = 0; col < x.width; col += 2, seen++) {
      const i = (row * x.width + col) * x.channels;
      const j = (row * y.width + col) * y.channels;
      for (let c = 0; c < 3; c++) sum += Math.abs((x.data[i + c] ?? 0) - (y.data[j + c] ?? 0)) / 3;
    }
  return seen ? sum / seen : 0;
}

describe.runIf(folder && udid && parts.has('windows'))(
  "a device's own window, as the README shows it",
  () => {
    let agent: Agent;
    let binary: string;
    let ctx: ServerContext;

    /** A window of its own for our simulator, in `look`, as the hub opens one: its parent's every part, its viewer ours. */
    const windowIn = async (look: 'light' | 'dark') => {
      let v: Viewer | undefined;
      let end: (x?: unknown) => void = () => undefined;
      const ran = runMirrors(ctx, {
        serials: [udid],
        max: 1,
        options: { quality: 'auto' },
        headless: false,
        behind: true,
        noInput: false,
        focus: false,
        inputOnClick: false,
        log: () => undefined,
        ends: new Promise((r) => (end = r)),
        viewer: () => () => {
          v = viewer(['--appearance', look], binary);
          return Promise.resolve(v.link);
        },
      });
      await until('the window live', () => liveMirror(udid)?.status.state === 'live', LIVE_MS);
      if (!v) throw new Error('no viewer');
      const shown = v;
      // as a window opens the first time: the line alone under the device, which has the room
      const lanes = () =>
        shown.told
          .flatMap((m) => (m.op === 'paneWatch' && m.pane === 'timeline' ? [m.level] : []))
          .at(-1) === 'lanes';
      if (lanes()) shown.link.send({ op: 'poke', clickOn: 'timelineOpen' });
      await until('the line alone', () => !lanes());
      // its capsule says the picture's rate once the picture has moved a few seconds
      await quiet(6_000);
      return {
        v: shown,
        close: async () => {
          end();
          await ran;
        },
      };
    };
    /** The fixture's push, filled in the window's Send panel as a person fills it. */
    const fillPush = async (v: Viewer) => {
      const poke = (m: Record<string, unknown>) => v.link.send({ op: 'poke', ...m });
      poke({ control: 'push' });
      await until('the types', () => v.sent.some((m) => m.op === 'answer' && 'types' in m));
      poke({ push: { app: FIXTURE } });
      await until("the fixture's types", () => v.sent.some(pushTypesOf(FIXTURE)));
      poke({ push: { app: FIXTURE, type: 'alert', ...PUSH } });
      await quiet(1_000);
    };

    beforeAll(async () => {
      mkdirSync(folder, { recursive: true });
      const state = mkdtempSync(join(tmpdir(), 'appdyno-readme-window-'));
      process.env.APPDYNO_STATE_DIR = state;
      // the client readies the device and is gone before a window opens: what a window shows is no agent's doing
      agent = await agentIn(state);
      ctx = new ServerContext(
        { ...DEFAULT_POLICY, devices: new RegExp(`^${udid}$`) },
        [simulatorProvider()],
        {},
      );
      binary = await viewerTestBinary();
      // the fixture may show a push: asked once, and allowed as a person allows it
      execFileSync('xcrun', ['simctl', 'openurl', udid, 'appdyno-fixture://open/push']);
      await quiet(2_000);
      await agent.call('answer_alert', { answer: 'Open' });
      // the fixture comes up from the switcher's slide, slower on a device just booted
      const ask = { selector: { id: 'ask_notifications' } };
      await agent.call('check_element', { ...ask, timeoutMs: 15_000 });
      const asked = await agent.call('tap_screen', ask);
      expect(asked.error, asked.text).toBe(false);
      // the prompt comes seconds after the ask on a device just booted, and never again on one that answered it
      await until(
        'the notification prompt answered',
        async () => !(await agent.call('answer_alert', { answer: 'Allow' })).error,
        30_000,
      ).catch(() => undefined);
      await agent.client.close();
      // and its calls stand on the timeline of a window that shares its state
      process.env.APPDYNO_STATE_DIR = mkdtempSync(join(tmpdir(), 'appdyno-readme-window-'));
    }, FIRST_MS + 120_000);

    afterAll(async () => {
      // closed already where beforeAll ran to its end
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
      await agent?.client.close().catch(() => undefined);
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset where beforeAll failed
      ctx?.close();
    });

    it('is pictured in its light look, with the push it sent on the home screen', async () => {
      // the fixture's push screen goes, and the home screen stands
      execFileSync('xcrun', ['simctl', 'terminate', udid, FIXTURE]);
      const { v, close } = await windowIn('light');
      try {
        const before = await screenOf(v, 'before');
        await fillPush(v);
        // the load waited out before the push, not between its banner and its picture
        await underLoad();
        const from = v.sent.length;
        v.link.send({ op: 'poke', clickOn: 'pushGo' });
        // the banner, as the window shows the screen: down once the push is sent, a runner started first where none
        // was, and up again a few seconds on
        await until(
          'the banner',
          async () => topApart(before, await screenOf(v, 'now')) > BANNER,
          FIRST_MS,
        );
        await quiet(600);
        await picture(v, `window-${language}`);
        // the banner stands a few seconds: where it went up before its picture, the run fails, to be run again
        const after = await screenOf(v, 'after');
        expect(topApart(before, after), 'the banner, still down after its picture').toBeGreaterThan(
          BANNER,
        );
        // its last answer, after the lines that say how it goes
        const said = (m: Record<string, unknown>) =>
          m.op === 'answer' && m.name === 'push' && 'ok' in m;
        await until('the push sent', () => v.sent.slice(from).some(said));
        const sent = v.sent.slice(from).find(said);
        expect(sent, JSON.stringify(sent)).toMatchObject({ ok: true });
      } finally {
        await close();
      }
    }, 600_000);

    it('is pictured in its dark look, with the push filled in its Send panel beside it', async () => {
      execFileSync('xcrun', ['simctl', 'launch', udid, FIXTURE]);
      const { v, close } = await windowIn('dark');
      try {
        await fillPush(v);
        await picture(v, `window-push-${language}`);
        await picture(v, `window-push-${language}-send`, (file) => ({
          op: 'poke',
          sendPanel: file,
        }));
      } finally {
        await close();
      }
    }, 600_000);
  },
);
