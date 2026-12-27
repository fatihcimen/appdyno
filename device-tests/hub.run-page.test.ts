import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hubServices } from '../packages/appdyno/src/hub-services.js';
import { viewerBinary, ViewerProcess, type ViewerMessage } from '../packages/core/src/index.js';
import { simulatorProvider } from '../packages/driver-apple/src/index.js';
import { DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import { runHub } from '../packages/hub/src/index.js';
import { untilWithin } from './until.js';

/**
 * The run page in the hub's real window, kept off every screen, on our own running simulator (APPDYNO_IOS_UDID), with
 * Settings as the app: Run Flows on a folder whose name has a space, a file that passes and one that fails, asked of the
 * hub's services as the Tools row asks; the run's page opened in the app by the poke that stands for the row's Open (the
 * viewer's self test holds the row to that ask, and its Open to that page); Share packing a copy by `test share`; Run Again running the failed file by the line its page shows; a run on video
 * shared without its video and with it; and Stop, after which dark mode is as it was before the run. Each control of the
 * run page is pressed by a real click through the window's hit testing.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const main = join(import.meta.dirname, '../packages/appdyno/dist/main.js');
const sh = promisify(execFile);
/** A run's first file starts the device's agent, which may install its runner. */
const RUN_MS = 300_000;
const until = untilWithin(60_000);

// stopped first: Settings comes to the front on the page a suite before left it on
const PASSES = 'app com.apple.Preferences\nstop\nlaunch\nassert text="General"\n';
const FAILS =
  'app com.apple.Preferences\nlaunch\nassert text="No Such Row Anywhere" timeoutMs=2000\n';
/** Dark mode on, then a wait long enough to be stopped in, of waits of the most a step takes. */
const WAITS = `app com.apple.Preferences\nsetting dark_mode on\nlaunch\n${'wait_for text="No Such Row Anywhere" timeoutMs=15000\n'.repeat(6)}`;

/** What the hub tells a window of a command it runs. */
type Run = { name?: string; code?: number; text?: string; line?: string; file?: string };

describe.runIf(udid)('the run page', () => {
  const told: ViewerMessage[] = [];
  const sent: Record<string, unknown>[] = [];
  let root: string;
  let link: ViewerProcess;
  let done: Promise<number>;
  let services: ReturnType<typeof hubServices>;

  const folderOf = (name: string, files: Record<string, string>) => {
    const folder = join(root, name);
    mkdirSync(folder, { recursive: true });
    for (const [file, text] of Object.entries(files)) writeFileSync(join(folder, file), text);
    return folder;
  };
  /** What a Tools row asks of the hub, and the window told what comes of it, as the hub tells it. */
  const ask = (m: Record<string, unknown>) =>
    services.act({ do: 'run', ...m }, (said) => {
      link.send({ op: 'clients', ...said });
    });
  /**
   * A control of the run page by a real click, once the page shows it, and what the window said of that click, by its
   * name: one not there yet took no click, and is sent again.
   */
  const click = async (name: string) => {
    const of = () => told.find((m) => m.op === 'clicked' && m.name === name);
    await until(`a click on ${name}`, async () => {
      told.length = 0;
      link.send({ op: 'poke', clickOn: name });
      await untilWithin(10_000)('its answer', () => of() !== undefined);
      return (of() as { found?: boolean } | undefined)?.found === true;
    });
    const clicked = of();
    // the click landed on the control, which a hidden one is not; a file of Run Again's list is chosen as its menu would
    expect(clicked && 'isIt' in clicked ? clicked.isIt : true, name).toBeTruthy();
  };
  /** What the hub told the window of a command since `from`. */
  const runsOf = (name: string, from: number) =>
    sent
      .slice(from)
      .map((m) => (m.run ?? {}) as Run)
      .filter((r) => r.name === name);
  /** A wait that says, when it runs out, what the command said. */
  const watching = async (
    name: string,
    from: number,
    what: string,
    test: () => boolean | Promise<boolean>,
    ms = RUN_MS,
  ) =>
    until(what, test, ms).catch((e: unknown) => {
      const said = runsOf(name, from)
        .map((r) => r.text ?? r.line ?? '')
        .join('');
      throw new Error(`${(e as Error).message}; ${name} said: ${said.slice(-1_500)}`);
    });
  /** How a command ended, said after `from`. */
  const ended = async (name: string, from: number, ms = RUN_MS) => {
    const end = () => runsOf(name, from).find((r) => typeof r.code === 'number');
    await watching(name, from, `the end of ${name}`, () => end() !== undefined, ms);
    return end() ?? {};
  };
  /** What the hub told the run page a folder holds, after `from`. */
  const facts = async (folder: string, from: number) => {
    const of = () =>
      sent
        .slice(from)
        .map((m) => m.runPage as Record<string, unknown> | undefined)
        .find((p) => p?.folder === folder);
    await until(`the facts of ${folder}`, () => of() !== undefined);
    return of() ?? {};
  };
  const entries = async (zip: string) => (await sh('/usr/bin/unzip', ['-Z1', zip])).stdout;
  const appearance = async () =>
    (await sh('xcrun', ['simctl', 'ui', udid, 'appearance'])).stdout.trim();

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'appdyno-run-page-'));
    const binary = await viewerBinary();
    // the hub lists the simulator alone, and shows it live as a person's hub does
    const policy = { ...DEFAULT_POLICY, devices: new RegExp(`^${udid}$`) };
    const ctx = new ServerContext(policy, [simulatorProvider()]);
    services = hubServices({
      home: root,
      env: process.env,
      mcpCommand: [process.execPath, main, 'mcp'],
      policy,
      doctor: () => Promise.resolve([]),
    });
    done = runHub(ctx, {
      focus: false,
      behind: true,
      log: () => undefined,
      services,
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
    rmSync(root, { recursive: true, force: true });
  }, 60_000);

  it(
    "opens a run's page from a folder whose name has a space, packs it, and runs its failed file again",
    async () => {
      const flows = folderOf('My Flows', { 'a-pass.flow': PASSES, 'b-fail.flow': FAILS });
      const run = join(flows, 'appdyno-artifacts');
      let from = sent.length;
      await ask({ name: 'flows', folder: flows, device: udid });
      const page = join(run, 'index.html');
      expect(await ended('flows', from)).toMatchObject({
        code: 1,
        file: page,
        count: { passed: 1, failed: 1, all: 2 },
      });
      from = sent.length;
      link.send({ op: 'poke', page });
      const shown = await facts(run, from);
      expect(shown).toMatchObject({ verdict: 'FAIL', passed: 1, all: 2 });
      const failed = (shown.cases as { n: number; label: string; look: boolean }[])[0];
      expect(failed).toMatchObject({ label: 'b-fail.flow', look: true });
      from = sent.length;
      await click('pageShare');
      await click('pageShareGo');
      const packed = await ended('share', from, 60_000);
      expect(packed).toMatchObject({ code: 0, file: join(tmpdir(), 'appdyno-artifacts.zip') });
      expect(await entries(String(packed.file))).toMatch(/^index\.html$/m);
      from = sent.length;
      await click(`pageAgain:${String(failed?.n)}`);
      const again = join(flows, 'appdyno-again');
      expect(await ended('again', from)).toMatchObject({
        code: 1,
        file: join(again, 'index.html'),
      });
      // its page takes the window, and is of the failed file alone
      expect(await facts(again, from)).toMatchObject({ verdict: 'FAIL', passed: 0, all: 1 });
    },
    RUN_MS * 3,
  );

  it(
    'shares a run on video without its video unless it is ticked, and runs its file again on video',
    async () => {
      const flows = folderOf('Video Run', { 'b-fail.flow': FAILS });
      const run = join(flows, 'appdyno-artifacts');
      // as a terminal runs it: the hub's Run Flows takes no --video
      const words = ['test', flows, '--device', udid, '--video', 'on-failure', '--artifacts', run];
      const said = await sh(process.execPath, [main, ...words]).then(
        (r) => r.stdout,
        (e: unknown) => String((e as { stdout?: string }).stdout),
      );
      expect(existsSync(join(run, 'run.json')), said).toBe(true);
      let from = sent.length;
      link.send({ op: 'poke', page: join(run, 'index.html') });
      expect(await facts(run, from), said).toMatchObject({ kinds: { video: 1 } });
      const pack = async (tick: boolean) => {
        const at = sent.length;
        await click('pageShare');
        if (tick) await click('pageKind:video');
        await click('pageShareGo');
        const packed = await ended('share', at, 60_000);
        expect(packed).toMatchObject({ code: 0 });
        return entries(String(packed.file));
      };
      expect(await pack(false)).not.toMatch(/video\.mov$/m);
      expect(await pack(true)).toMatch(/video\.mov$/m);
      from = sent.length;
      await click('pageAgain:0');
      const again = join(flows, 'appdyno-again');
      expect(await ended('again', from)).toMatchObject({ code: 1 });
      expect(await facts(again, from)).toMatchObject({ kinds: { video: 1 } });
    },
    RUN_MS * 2,
  );

  it(
    'stops a run in the middle of a file, and what it changed goes back',
    async () => {
      const was = await appearance();
      // from light: on a simulator dark already, the run's dark mode would show before it was set, and a run that put
      // nothing back would leave it as it found it
      await sh('xcrun', ['simctl', 'ui', udid, 'appearance', 'light']);
      try {
        expect(await appearance()).toBe('light');
        const flows = folderOf('Stop Run', { 'c-waits.flow': WAITS });
        const from = sent.length;
        await ask({ name: 'flows', folder: flows, device: udid });
        // asked every 2 s, as each ask starts simctl; a run that ended before it is said at once
        await watching('flows', from, 'dark mode', async () => {
          if (runsOf('flows', from).some((r) => r.code !== undefined))
            throw new Error('the run ended before its dark mode');
          await new Promise((r) => setTimeout(r, 2_000));
          return (await appearance()) === 'dark';
        });
        await ask({ name: 'flows', stop: true });
        const stopped = await ended('flows', from, 60_000);
        expect(stopped).toMatchObject({ code: 130, stopped: true });
        // a stopped run wrote no page of its own to open
        expect(stopped).not.toHaveProperty('file');
        expect(await appearance()).toBe('light');
      } finally {
        // the look the simulator had, for the suites after this one, whatever the run left
        if (was === 'light' || was === 'dark')
          await sh('xcrun', ['simctl', 'ui', udid, 'appearance', was]);
      }
    },
    RUN_MS * 2,
  );
});
