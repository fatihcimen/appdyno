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
 * Settings as the app: Run Flows on a folder whose name has a space, a file that passes and one that fails; the run's page
 * opened in the app; Share packing a copy by `test share`; Run Again running the failed file by the line its page shows;
 * a run on video shared without its video and with it; and Stop, which leaves dark mode as it was before the run.
 * Every control is pressed by a real click through the window's hit testing.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const main = join(import.meta.dirname, '../packages/appdyno/dist/main.js');
const sh = promisify(execFile);
/** A run's first file starts the device's agent, which may install its runner. */
const RUN_MS = 420_000;
const until = untilWithin(60_000);

const PASSES = 'app com.apple.Preferences\nlaunch\nassert text="General"\n';
const FAILS =
  'app com.apple.Preferences\nlaunch\nassert text="No Such Row Anywhere" timeoutMs=2000\n';
/** Dark mode on, then a wait long enough to be stopped in. */
const WAITS =
  'app com.apple.Preferences\nsetting dark_mode on\nlaunch\nwait_for text="No Such Row Anywhere" timeoutMs=120000\n';

describe.runIf(udid)('the run page', () => {
  const told: ViewerMessage[] = [];
  const sent: Record<string, unknown>[] = [];
  let root: string;
  let link: ViewerProcess;
  let done: Promise<number>;

  const folderOf = (name: string, files: Record<string, string>) => {
    const folder = join(root, name);
    mkdirSync(folder, { recursive: true });
    for (const [file, text] of Object.entries(files)) writeFileSync(join(folder, file), text);
    return folder;
  };
  const click = async (name: string) => {
    told.length = 0;
    link.send({ op: 'poke', clickOn: name });
    await until(`a click on ${name}`, () => told.some((m) => m.op === 'clicked'));
    expect(
      told.find((m) => m.op === 'clicked'),
      name,
    ).toMatchObject({ found: true });
  };
  /** How a command the window ran ended, said after `from`. */
  const ended = async (name: string, from: number, ms = RUN_MS) => {
    const end = () =>
      sent
        .slice(from)
        .map((m) => m.run as Record<string, unknown> | undefined)
        .find((r) => r?.name === name && typeof r.code === 'number');
    await until(`the end of ${name}`, () => end() !== undefined, ms);
    return end() ?? {};
  };
  /** What the hub said a folder holds, after `from`. */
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
    const policy = { ...DEFAULT_POLICY, devices: new RegExp(`^${udid}$`) };
    const ctx = new ServerContext(policy, [simulatorProvider()]);
    done = runHub(ctx, {
      focus: false,
      behind: true,
      log: () => undefined,
      services: hubServices({
        home: root,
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
    link.send({ op: 'poke', id: udid });
    link.send({ op: 'poke', clickRow: 'Tools' });
  }, 120_000);

  afterAll(async () => {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- unset where beforeAll failed
    link?.send({ op: 'quit' });
    await done;
    rmSync(root, { recursive: true, force: true });
  }, 60_000);

  it(
    "opens a run's page from a folder whose name has a space, packs it, and runs its failed file again",
    async () => {
      const flows = folderOf('My Flows', { 'a-pass.flow': PASSES, 'b-fail.flow': FAILS });
      const run = join(flows, 'appdyno-artifacts');
      link.send({ op: 'poke', fill: 'com.apple.Preferences', folder: flows });
      let from = sent.length;
      await click('run:flows');
      expect(await ended('flows', from)).toMatchObject({
        code: 1,
        file: join(run, 'index.html'),
        count: { passed: 1, failed: 1, all: 2 },
      });
      from = sent.length;
      await click('open:flows');
      const page = await facts(run, from);
      expect(page).toMatchObject({ verdict: 'FAIL', passed: 1, all: 2 });
      const failed = (page.cases as { n: number; label: string; look: boolean }[])[0];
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
      await sh(process.execPath, [
        main,
        'test',
        flows,
        '--device',
        udid,
        '--video',
        'on-failure',
        '--artifacts',
        run,
      ]).catch((e: unknown) => e);
      expect(existsSync(join(run, 'run.json'))).toBe(true);
      // the page as Run Flows names one, opened by its Open
      link.send({ op: 'clients', run: { name: 'flows', started: true, command: 'appdyno test' } });
      link.send({ op: 'clients', run: { name: 'flows', code: 1, file: join(run, 'index.html') } });
      let from = sent.length;
      await click('open:flows');
      expect(await facts(run, from)).toMatchObject({ kinds: { video: 1 } });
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
      const flows = folderOf('Stop Run', { 'c-waits.flow': WAITS });
      link.send({ op: 'poke', fill: 'com.apple.Preferences', folder: flows });
      const from = sent.length;
      await click('run:flows');
      await until('dark mode', async () => (await appearance()) === 'dark', RUN_MS);
      await click('run:flows');
      const stopped = await ended('flows', from, 60_000);
      expect(stopped).toMatchObject({ code: 130, stopped: true });
      // a stopped run wrote no page of its own to open
      expect(stopped).not.toHaveProperty('file');
      expect(await appearance()).toBe(was);
    },
    RUN_MS * 2,
  );
});
