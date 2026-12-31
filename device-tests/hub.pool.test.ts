import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hubServices } from '../packages/appdyno/src/hub-services.js';
import {
  changePool,
  poolDevices,
  viewerBinary,
  ViewerProcess,
  type ViewerMessage,
} from '../packages/core/src/index.js';
import { simulatorProvider } from '../packages/driver-apple/src/index.js';
import { DEFAULT_POLICY, holder, ServerContext } from '../packages/ops/src/index.js';
import { hubPool, runHub } from '../packages/hub/src/index.js';
import { untilWithin } from './until.js';

/**
 * The pool in the hub's real window, kept off every screen: Boot from APPDYNO_POOL_BASE (the id of a simulator shut down
 * with the fixture installed), two of the fixture's flows run in lanes from the run sheet, the run's page opened at its
 * end, the pool shut down and a file of the run run again, which boots its device, a second run stopped in its middle,
 * then Remove by its sheet. Each control is pressed by a real click through the window's hit testing. It has one
 * simulator up at a time, and refuses to start where the pool has a device already, as Remove deletes all it has.
 */
const base = process.env.APPDYNO_POOL_BASE ?? '';
const main = join(import.meta.dirname, '../packages/appdyno/dist/main.js');
const RUN_MS = 400_000;
const until = untilWithin(60_000);

const APP = 'dev.appdyno.fixture';
const FLOWS = {
  'a-home.flow': `app ${APP}\nstop\nlaunch\nwait_for text="appdyno fixture"\n`,
  'b-list.flow': `app ${APP}\nlaunch\nopen_link "appdyno-fixture://open/list"\nwait_for id=add_button\n`,
};

type Run = { name?: string; code?: number; text?: string; line?: string; file?: string };

/** The base and the pool's own: the hub here lists, streams and runs nothing else of this Mac's. */
class Ours extends RegExp {
  override test(serial: string) {
    return serial === base || poolDevices().some((d) => d.serial === serial);
  }
}

describe.runIf(base)('the pool in the hub', () => {
  const told: ViewerMessage[] = [];
  const sent: Record<string, unknown>[] = [];
  let root: string;
  let link: ViewerProcess;
  let done: Promise<number>;

  /** A real click on a control by its name, once the window shows it: a place makes its controls a moment after its row. */
  const click = async (name: string) => {
    await until(`a click on ${name}`, async () => {
      told.length = 0;
      link.send({ op: 'poke', clickOn: name });
      const of = () => told.find((m) => m.op === 'clicked' && m.name === name);
      await untilWithin(10_000)('its answer', () => of() !== undefined);
      return (of() as { found?: boolean } | undefined)?.found === true;
    });
  };
  const runsOf = (name: string, from: number) =>
    sent
      .slice(from)
      .map((m) => (m.run ?? {}) as Run)
      .filter((r) => r.name === name);
  const ended = async (name: string, from: number, ms = RUN_MS) => {
    const end = () => runsOf(name, from).find((r) => typeof r.code === 'number');
    await until(`the end of ${name}`, () => end() !== undefined, ms).catch((e: unknown) => {
      const said = runsOf(name, from)
        .map((r) => r.text ?? r.line ?? '')
        .join('');
      throw new Error(`${(e as Error).message}; ${name} said: ${said.slice(-1_500)}`);
    });
    return end() ?? {};
  };
  /** The pool as the window was last told it, after `from`. */
  const pool = async (from: number, test: (p: { devices: unknown[] }) => boolean) => {
    const of = () =>
      sent
        .slice(from)
        .map((m) => m.pool as { devices: unknown[] } | undefined)
        .findLast((p) => p !== undefined && test(p));
    await until('the pool told', () => of() !== undefined).catch((e: unknown) => {
      // what the window said and asked meanwhile says where it stopped
      const said = JSON.stringify(told.filter((m) => m.op !== 'stats').slice(-8));
      throw new Error(`${(e as Error).message}; the window said ${said.slice(-1_500)}`);
    });
    return of();
  };

  beforeAll(async () => {
    // Remove deletes every device the pool lists: one it has already may be another run's
    if (poolDevices().length > 0)
      throw new Error('the pool has devices already: remove them first');
    root = mkdtempSync(join(tmpdir(), 'appdyno-hub-pool-'));
    const binary = await viewerBinary();
    const policy = { ...DEFAULT_POLICY, devices: new Ours('') };
    const ctx = new ServerContext(policy, [simulatorProvider()]);
    const services = hubServices({
      home: root,
      env: process.env,
      mcpCommand: [process.execPath, main, 'mcp'],
      policy,
      doctor: () => Promise.resolve([]),
      pool: () => hubPool(ctx),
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
    // what this run made and a failure left: the pool was empty before it, and only these go
    const made = poolDevices().map((d) => d.serial);
    for (const serial of made)
      for (const step of ['shutdown', 'delete'])
        // in its time: a sync wait holds the event loop, and the hook's timeout with it
        spawnSync('xcrun', ['simctl', step, serial], { stdio: 'ignore', timeout: 50_000 });
    changePool((ds) => ds.filter((d) => !made.includes(d.serial)));
    rmSync(root, { recursive: true, force: true });
  }, 120_000);

  it(
    'boots the pool, runs a folder in its lanes from the sheet, runs a file again on its device shut down, and removes it',
    async () => {
      const flows = join(root, 'My Flows');
      mkdirSync(flows);
      for (const [file, text] of Object.entries(FLOWS)) writeFileSync(join(flows, file), text);
      // a place a person chose stays, and no device comes to stand in the room by itself; the place by its title, as
      // a suite's window is never key, and the sidebar's table chooses no row on a click posted to a window that is not
      link.send({ op: 'poke', place: 'Tests' });
      await click('testsRun');
      let from = sent.length;
      // the pool is told once its part of the page shows
      await click('on:several');
      await pool(from, () => true);
      await click('testsPool');
      await click('run:pool-up');
      expect(await ended('pool-up', from)).toMatchObject({ code: 0 });
      const [clone] = poolDevices();
      expect(clone).toMatchObject({ name: 'appdyno-pool-1', from: base });
      from = sent.length;
      await pool(from, (p) => p.devices.length === 1);
      link.send({ op: 'poke', fill: '', folder: flows });
      await click('run:lanes');
      await click('runSheetStart');
      const run = join(flows, 'appdyno-artifacts');
      const page = join(run, 'index.html');
      const lanes = await ended('lanes', from);
      const said = runsOf('lanes', from)
        .map((r) => r.text ?? '')
        .join('');
      expect(lanes, said).toMatchObject({ code: 0, file: page });
      expect(said).toMatch(/^lane 1: \S+, booted in \d+ s|^lane 1: \S+, 2 files/m);
      expect(said).toMatch(/free memory \d+\.\d GB at the lowest$/m);
      // the page opened at the end: the run page asks what its folder holds
      await until('the run page', () =>
        sent.some((m) => (m.runPage as { folder?: string } | undefined)?.folder === run),
      );
      from = sent.length;
      await click('run:pool-down');
      expect(await ended('pool-down', from)).toMatchObject({ code: 0 });
      from = sent.length;
      await click('pageAgain:0');
      expect(await ended('again', from)).toMatchObject({ code: 0 });
      // Stop in the middle of a run in lanes: Ctrl-C to all it started, and no lane is left holding the device
      from = sent.length;
      await click('run:lanes');
      await click('runSheetStart');
      await until(
        'a lane at work',
        () =>
          /\] {3}starting /.test(
            runsOf('lanes', from)
              .map((r) => r.text ?? '')
              .join(''),
          ),
        RUN_MS,
      );
      await click('run:lanes');
      expect(await ended('lanes', from, 60_000)).toMatchObject({ stopped: true });
      const lanesLeft = spawnSync('pgrep', ['-f', join(run, 'lane-')], { encoding: 'utf8' });
      expect([lanesLeft.stdout.trim(), holder(clone?.serial ?? '')]).toEqual(['', undefined]);
      from = sent.length;
      await click('run:pool-remove');
      await click('poolRemoveGo');
      expect(await ended('pool-remove', from)).toMatchObject({ code: 0 });
      expect(poolDevices()).toEqual([]);
      const listed = execFileSync('xcrun', ['simctl', 'list', 'devices'], { encoding: 'utf8' });
      expect(listed).not.toContain(clone?.serial);
    },
    RUN_MS * 3,
  );
});
