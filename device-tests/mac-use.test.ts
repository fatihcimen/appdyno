import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';
import {
  MirrorSession,
  must,
  viewerTestBinary,
  ViewerProcess,
} from '../packages/core/src/index.js';
import { Adb, androidProvider } from '../packages/driver-android/src/index.js';
import { IosSimulatorDevice, simulatorProvider } from '../packages/driver-apple/src/index.js';
import { runHub } from '../packages/hub/src/index.js';
import { DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import {
  dropped,
  frames,
  nowMs,
  readProbe,
  stalls,
} from '../packages/appdyno/scripts/mirror-bench-probe.mjs';
import { untilWithin } from './until.js';

/**
 * The Mac app used as a person uses it, on our own simulator (APPDYNO_IOS_UDID), with every core but two kept busy by
 * loops this test starts and ends: a developer's Mac builds while its app is watched, and a busy Mac is no excuse here,
 * as the load is the test's own. A device's own window is opened, scrolled and closed, then the hub: Settings scrolled
 * and tapped, the fixture's form typed into and its list scrolled, every pane shown, a Network pane of thousands of
 * requests, the Log and Activity panes left to fill, a condition changed and put back, another device chosen and the
 * first again (APPDYNO_MAC_USE_OTHER, else the Tools place), the hub left at rest, and quit. Each pass of the main
 * thread is timed by the test build's probe; what is left running after a close and a quit is counted.
 *   APPDYNO_MAC_USE_LOAD   busy loops, cores less two unless given; 0 for none
 *   APPDYNO_MAC_USE_SHOW   1: windows on the screen, only after ten minutes with no person's input on this Mac
 *   APPDYNO_MAC_USE_SAMPLE a folder: each step's stacks of the window's process, by `sample`
 *   APPDYNO_MAC_USE_OUT    a file: every number, as JSON
 *   APPDYNO_MAC_USE_LOG    a file: the hub's lines and its window's messages
 *   APPDYNO_MAC_USE_MINUTES a soak: after the rest, rounds of the same use for so long, each process's memory read after
 *                          each; its last round holds no more than a tenth over its second
 */
const UDID = process.env.APPDYNO_IOS_UDID ?? '';
const OTHER = process.env.APPDYNO_MAC_USE_OTHER ?? '';
const LOAD = Number(process.env.APPDYNO_MAC_USE_LOAD ?? Math.max(0, cpus().length - 2));
const SAMPLES = process.env.APPDYNO_MAC_USE_SAMPLE ?? '';
const OUT = process.env.APPDYNO_MAC_USE_OUT ?? '';
const LOG = process.env.APPDYNO_MAC_USE_LOG ?? '';
const MINUTES = Number(process.env.APPDYNO_MAC_USE_MINUTES ?? 0);
/** Another app put in front where the fixture's screens would be: a big one of the person's, its own screens as they come. */
const APP = process.env.APPDYNO_MAC_USE_APP ?? '';
const logged = (line: string) => {
  if (LOG) appendFileSync(LOG, `${new Date().toISOString().slice(11, 23)} ${line}\n`);
};
/** From a choice of this device to its first picture: 1.4.2 took 428 to 456 ms from a place, 842 to 925 after another. */
const SWITCH_MS = 250;
/** A still screen: the viewer's share of a core, and of the whole tree's, the hub's own process among it. */
const STILL_VIEWER = 2;
const STILL_ALL = 10;
/** A person's input this recent ends a run on the screen at once. */
const AWAY_S = 600;

const run = promisify(execFile);
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = untilWithin(90_000);
const dir = mkdtempSync(join(tmpdir(), 'appdyno-use-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Seconds since a person last touched this Mac's keyboard, mouse or trackpad. */
async function idleSeconds() {
  const { stdout } = await run('ioreg', ['-c', 'IOHIDSystem']);
  const m = /"HIDIdleTime" = (\d+)/.exec(stdout);
  return m ? Number(m[1]) / 1e9 : 0;
}
const SHOW = process.env.APPDYNO_MAC_USE_SHOW === '1' && (await idleSeconds()) >= AWAY_S;

type Row = { pid: number; ppid: number; rss: number; cpu: number; comm: string };
async function table(): Promise<Row[]> {
  const clock = (t: string) => t.split(':').reduce((a, v) => a * 60 + Number(v), 0);
  const { stdout } = await run('ps', ['-A', '-o', 'pid=,ppid=,rss=,time=,comm=']);
  return stdout
    .trim()
    .split('\n')
    .map((r) => r.trim().split(/\s+/))
    .map(([pid = '', ppid = '', rss = '', time = '0', ...comm]) => ({
      pid: Number(pid),
      ppid: Number(ppid),
      rss: Number(rss) / 1024,
      cpu: clock(time),
      // a copy of its own: a slice of ps's words held all of them, 0.27 MB each 2 s, 120 MB of this process in 15 minutes
      comm: Buffer.from(comm.join(' ').split('/').at(-1) ?? '').toString(),
    }));
}
/** This process and every one under it, the count's own `ps`, `sample` and busy loops left out. */
const treeOf = (rows: Row[], skip: Set<number>) => {
  const tree = new Set([process.pid]);
  for (let grew = true; grew;) {
    grew = false;
    for (const r of rows) if (tree.has(r.ppid) && !tree.has(r.pid)) grew = !!tree.add(r.pid);
  }
  return rows.filter(
    // a process in brackets has ended, and waits only for its parent to hear of it
    (r) =>
      tree.has(r.pid) &&
      !skip.has(r.pid) &&
      !r.comm.startsWith('(') &&
      !['ps', 'sample'].includes(r.comm),
  );
};

/**
 * The simulator's runner, which a session leaves on purpose: it ends with its simulator, by the watch runner-watch.ts
 * starts beside it. Its xcodebuild, what that started and the watch, found by a watch that names this simulator; a
 * runner with no watch is left running all the same. The first run on a simulator with no runner up started it, and
 * failed on it.
 */
async function runnerKept() {
  const { stdout } = await run('ps', ['-axww', '-o', 'pid=,ppid=,command=']);
  const rows = stdout
    .trim()
    .split('\n')
    .map((l) => {
      const [pid = '', ppid = '', ...command] = l.trim().split(/\s+/);
      return { pid: Number(pid), ppid: Number(ppid), command: command.join(' ') };
    });
  const kept = new Set<number>();
  for (const r of rows) {
    const m = / appdyno-runner-watch (\d+) \d+ (\S+)/.exec(r.command);
    if (m?.[2] === UDID) kept.add(r.pid).add(Number(m[1]));
  }
  for (let grew = true; grew;) {
    grew = false;
    for (const r of rows) if (kept.has(r.ppid) && !kept.has(r.pid)) grew = !!kept.add(r.pid);
  }
  return kept;
}

/**
 * The windows of this build running, by their program's whole path: a hub of another checkout on this Mac runs a build
 * of its own, and one started while this test ran is not this test's.
 */
async function ownViewers(binary: string) {
  const { stdout } = await run('ps', ['-axo', 'pid=,comm=']);
  const own = new Set<number>();
  for (const line of stdout.trim().split('\n')) {
    const [, pid = '', comm = ''] = /^\s*(\d+)\s+(.*)$/.exec(line) ?? [];
    if (comm === binary) own.add(Number(pid));
  }
  return own;
}

/**
 * Each process of the tree's CPU, % of a core, and memory every 2 s while `steps` run: what a step burned, what grew.
 */
function watchTree(skip: Set<number>) {
  const seen: { at: number; rows: Row[] }[] = [];
  const watching = { on: true };
  const done = (async () => {
    while (watching.on) {
      // stamped once ps has read: one stamped before it, as a step ended and the hub closed, was the step's and
      // missed the window that closed after it
      const rows = treeOf(await table(), skip);
      seen.push({ at: Date.now(), rows });
      await pause(2_000);
    }
  })();
  /** % of a core and memory by process name between two times; the node of this process is `hub`. */
  const between = (from: number, to: number) => {
    const inside = seen.filter((s) => s.at >= from && s.at <= to);
    const first = inside[0];
    const last = inside.at(-1);
    if (!first || !last || last.at === first.at) return {};
    const by: Record<string, { cpu: number; mb: number }> = {};
    for (const r of last.rows) {
      const before = first.rows.find((b) => b.pid === r.pid)?.cpu ?? 0;
      const name = r.pid === process.pid ? 'hub' : r.comm;
      const was = by[name] ?? { cpu: 0, mb: 0 };
      by[name] = {
        cpu: Math.round((was.cpu + ((r.cpu - before) / (last.at - first.at)) * 1e5) * 10) / 10,
        mb: Math.round(was.mb + r.rss),
      };
    }
    return by;
  };
  return {
    between,
    stop: async () => {
      watching.on = false;
      await done;
    },
  };
}

/** Thousands of requests, as a session of an app that talks a lot comes to. */
function bigHar(n: number) {
  const file = join(dir, 'many.har');
  const entries = Array.from({ length: n }, (_, i) => ({
    startedDateTime: new Date(Date.UTC(2026, 10, 20, 10, 0, 0, i * 37)).toISOString(),
    time: 40 + (i % 200),
    request: {
      method: i % 5 ? 'GET' : 'POST',
      url: `https://api.test/items/${String(i)}?page=${String(i % 40)}`,
      httpVersion: 'HTTP/2',
      headers: [],
    },
    response: {
      status: i % 50 ? 200 : 500,
      headers: [{ name: 'Content-Type', value: 'application/json' }],
      content: {
        mimeType: 'application/json',
        size: 64,
        text: JSON.stringify({ id: i, ok: true }),
      },
    },
    timings: { dns: 1, connect: 5, ssl: 5, send: 0, wait: 30, receive: 2 },
  }));
  writeFileSync(file, JSON.stringify({ log: { version: '1.2', entries } }));
  return file;
}

type Step = { name: string; from: number; to: number; wall: [number, number]; probe: string };
type Steps = ReturnType<typeof stepper>;
type Hub = {
  probe: string;
  poke: (m: Record<string, unknown>) => void;
  onSim: (m: Record<string, unknown>) => void;
};

/** Steps a person takes, each timed, its stacks sampled where asked, stopped at once where a person came back. */
function stepper() {
  const steps: Step[] = [];
  const sampling: Promise<unknown>[] = [];
  const samplers = new Map<string, ChildProcess>();
  let away = false;
  const viewerPid = async () =>
    (await table()).find((r) => r.ppid === process.pid && r.comm.startsWith('appdyno-viewer'))?.pid;
  /** The stacks of a process while a step runs, by `sample`, once it has begun: a stop before it samples is not heard. */
  const sampleOf = async (pid: number, name: string) => {
    const sampler = spawn(
      'sample',
      [String(pid), '30', '2', '-mayDie', '-file', join(SAMPLES, `${name}.txt`)],
      {
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    );
    samplers.set(name, sampler);
    await new Promise((r) => {
      must(sampler.stdout, 'its words').on('data', (d: Buffer) => {
        if (d.toString().includes('Sampling process')) r(undefined);
      });
      setTimeout(r, 10_000);
    });
  };
  const step = async (probe: string, name: string, act: () => Promise<unknown>) => {
    logged(`step: ${name}`);
    if (SHOW && (await idleSeconds()) < 60) away = true;
    if (away) throw new Error('a person came back to this Mac: stopped');
    const pid = SAMPLES ? await viewerPid() : undefined;
    if (pid) await sampleOf(pid, name);
    const wall: [number, number] = [Date.now(), 0];
    const from = nowMs();
    await act();
    steps.push({ name, from, to: nowMs(), wall: [wall[0], Date.now()], probe });
    const sampler = samplers.get(name);
    // one whose 30 s ran out before the step ended has gone already, and is waited for no more
    if (sampler?.exitCode === null && sampler.signalCode === null) {
      sampler.kill('SIGINT');
      sampling.push(new Promise((r) => sampler.once('exit', r)));
    }
  };
  return { steps, sampling, sampleOf, step };
}

/** Swipes up and down the middle of the screen, `n` of them `gap` ms apart. */
const scroll =
  (tell: (m: Record<string, unknown>) => void, n: number, gap = 700) =>
  async () => {
    for (let i = 0; i < n; i++) {
      const [from, to] = i % 2 ? [0.25, 0.75] : [0.75, 0.25];
      tell({ x: 0.5, y: from, x2: 0.5, y2: to, seconds: 0.35 });
      await pause(gap);
    }
  };

/** A device's own window, as `appdyno mirror` opens it: open, scrolled, closed. What it left running. */
async function ownWindow(binary: string, use: Steps, skip: Set<number>) {
  const own = join(dir, 'own.jsonl');
  const device = new IosSimulatorDevice(UDID);
  const session = new MirrorSession({
    mirror: device.mirror,
    // a window's first passes come before a step could find its process: sampled from its start
    viewer: async () => {
      const viewer = new ViewerProcess(binary, SHOW ? [] : ['--behind'], {
        ...process.env,
        APPDYNO_VIEWER_PROBE: own,
      });
      if (SAMPLES && viewer.pid) await use.sampleOf(viewer.pid, 'window: open');
      return viewer;
    },
    options: { quality: 'auto' },
    title: 'use',
    onChange: () => undefined,
  });
  await run('xcrun', ['simctl', 'launch', UDID, 'com.apple.Preferences']);
  await use.step(own, 'window: open', async () => {
    await session.start();
    await until('a picture', () => session.status.state === 'live');
    await pause(2_000);
  });
  await use.step(
    own,
    'window: scroll',
    scroll((m) => session.tell({ op: 'poke', ...m }), 8),
  );
  await use.step(own, 'window: close', async () => {
    await session.stop('done');
    device.close();
    await pause(3_000);
  });
  return treeOf(await table(), skip).filter((r) => r.pid !== process.pid);
}

/** The hub on the same simulator, and the other device where given, driven by `drive`, then quit. */
async function withHub(binary: string, drive: (hub: Hub) => Promise<void>) {
  const probe = join(dir, 'hub.jsonl');
  let link: ViewerProcess | undefined;
  const ctx = new ServerContext(
    { ...DEFAULT_POLICY, devices: new RegExp(`^(${UDID}${OTHER ? `|${OTHER}` : ''})$`) },
    // the last provider that handles a serial drives it, and Android's handles any
    [...(OTHER ? [androidProvider(new Adb(), {})] : []), simulatorProvider()],
  );
  const done = runHub(ctx, {
    focus: SHOW,
    behind: !SHOW,
    log: logged,
    viewer: () => {
      link = new ViewerProcess(binary, ['--hub', ...(SHOW ? ['--focus'] : ['--behind'])], {
        ...process.env,
        APPDYNO_VIEWER_PROBE: probe,
      });
      link.onMessage((m) => {
        if (m.op !== 'stats') logged(`viewer: ${JSON.stringify(m).slice(0, 300)}`);
      });
      return link;
    },
  });
  const poke = (m: Record<string, unknown>) => must(link, 'the hub').send({ op: 'poke', ...m });
  try {
    await until('the hub', () => link !== undefined);
    await drive({ probe, poke, onSim: (m) => poke({ stage: UDID, ...m }) });
  } finally {
    link?.send({ op: 'quit' });
    await done.catch(() => undefined);
  }
}

/**
 * A screen of the fixture by its link, the fixture in front first: a link from another app, Settings here, asks "Open in
 * …?" and waits, and the walk went on under the question, through a form, a list and a log the fixture never showed.
 */
const openUrl = async (url: string) => {
  if (APP) {
    await run('xcrun', ['simctl', 'launch', UDID, APP]);
    await pause(3_000);
    return;
  }
  await run('xcrun', ['simctl', 'launch', UDID, 'dev.appdyno.fixture']);
  await pause(1_000);
  await run('xcrun', ['simctl', 'openurl', UDID, url]);
  // the fixture writes down a link it took: one left under a question is never written, and the walk stops there; the
  // fixture's own lines only, as the system writes the link down too, and `log` writes down what it was asked
  const id = `walk${String(Date.now())}`;
  await run('xcrun', ['simctl', 'openurl', UDID, `appdyno-fixture://log/${id}`]);
  const said = `appdyno-fixture log ${id}`;
  const where = `subsystem == "dev.appdyno.fixture" AND eventMessage CONTAINS "${said}"`;
  await untilWithin(15_000)(`the fixture taking ${url}`, async () => {
    const { stdout } = await run('xcrun', [
      'simctl',
      'spawn',
      UDID,
      'log',
      'show',
      '--last',
      '1m',
      '--predicate',
      where,
    ]);
    return stdout.includes(said);
  });
};

/** The hub as a person uses it: Settings, the fixture, every pane, a HAR of thousands, a condition, another device. */
async function hubUsed({ probe, poke, onSim }: Hub, use: Steps) {
  await use.step(probe, 'hub: open', async () => {
    // the hub opens on the first device that runs, which may be the other: this one is chosen once it is listed
    let asked = 0;
    await untilWithin(120_000)('its first picture', () => {
      if (asked++ % 20 === 0) poke({ id: UDID });
      return readProbeSafe(probe).some((l) => l.e === 'f' && l.st === UDID);
    });
    await pause(3_000);
  });
  await run('xcrun', ['simctl', 'launch', UDID, 'com.apple.Preferences']);
  await use.step(probe, 'hub: Settings scrolled', scroll(onSim, 10));
  await use.step(probe, 'hub: Settings tapped and back', async () => {
    for (let i = 0; i < 3; i++) {
      onSim({ x: 0.5, y: 0.45 });
      await pause(1_500);
      onSim({ x: 0.01, y: 0.5, x2: 0.7, y2: 0.5, seconds: 0.3 });
      await pause(1_500);
    }
  });
  await openUrl('appdyno-fixture://open/form');
  await use.step(probe, 'hub: form typed', async () => {
    await pause(1_500);
    onSim({ x: 0.5, y: 0.2 });
    await pause(1_000);
    for (const words of ['Ada Lovelace ', 'types into ', 'the fixture']) {
      onSim({ text: words });
      await pause(600);
    }
  });
  await openUrl('appdyno-fixture://open/list');
  await use.step(probe, 'hub: list scrolled', scroll(onSim, 10, 500));
  for (let pane = 0; pane < 12; pane++)
    await use.step(probe, `hub: pane ${String(pane)}`, async () => {
      onSim({ pane });
      await pause(1_500);
    });
  await use.step(probe, 'hub: Network, 3000 requests', async () => {
    onSim({ pane: 5 });
    onSim({ har: bigHar(3_000) });
    await pause(3_000);
    for (const request of [0, 1500, 2999]) {
      onSim({ request });
      await pause(800);
    }
  });
  await openUrl('appdyno-fixture://open/ticker');
  await use.step(probe, 'hub: Log filling', async () => {
    onSim({ pane: 4 });
    await pause(20_000);
  });
  await use.step(probe, 'hub: Activity filling', async () => {
    onSim({ pane: 3 });
    await pause(10_000);
  });
  await use.step(probe, 'hub: Accessibility', async () => {
    onSim({ pane: 6 });
    await pause(8_000);
  });
  await use.step(probe, 'hub: Device, dark and back', async () => {
    onSim({ pane: 7 });
    await pause(2_000);
    // the simulator itself takes each, in seconds on a Mac this busy: dark mode set from the pane once stood minutes
    // unchanged, the pane's switch flipped back by a read the change overtook
    const appearance = async () =>
      (await run('xcrun', ['simctl', 'ui', UDID, 'appearance'])).stdout.trim();
    onSim({ condition: 'dark_mode', value: 'on' });
    await untilWithin(10_000)(
      'dark mode on the simulator',
      async () => (await appearance()) === 'dark',
    );
    await pause(2_000);
    onSim({ condition: 'dark_mode', value: 'off' });
    await untilWithin(10_000)(
      'light mode on the simulator',
      async () => (await appearance()) === 'light',
    );
    await pause(2_000);
  });
  await use.step(probe, 'hub: another device and back', async () => {
    for (let i = 0; i < 2; i++) {
      poke(OTHER ? { id: OTHER } : { place: 'AI Clients' });
      await pause(6_000);
      poke({ id: UDID });
      await pause(6_000);
    }
  });
}

/**
 * Back to this device from a place and at once after another, timed to its picture; the hub at rest; a soak where
 * asked. From a choice of this device to its first picture, ms, and each process's memory after each round, MB.
 */
async function hubSwitched({ probe, poke, onSim }: Hub, use: Steps, skip: Set<number>) {
  const switched: Record<string, number | number[]> = {};
  const rounds: Record<string, number>[] = [];
  // a person who chose another device and, at once, this one again: its picture waits on nothing of the other's
  const backIn = async (first: Record<string, unknown>, ms: number) => {
    poke(first);
    await pause(ms);
    const at = nowMs();
    poke({ id: UDID });
    const shown = () => readProbeSafe(probe).find((l) => l.e === 'f' && l.st === UDID && l.h > at);
    await untilWithin(60_000)('its picture again', () => shown() !== undefined);
    return Math.round(must(shown(), 'a picture').h - at);
  };
  await use.step(probe, 'hub: this device again, from a place', async () => {
    switched.fromPlace = await backIn({ place: 'AI Clients' }, 3_000);
    await pause(2_000);
  });
  // the other device and this one a key's repeat apart, as a person goes down the sidebar by its arrow: each time the
  // other's open is still under way, and this one's picture waits on none of it
  if (OTHER)
    await use.step(probe, 'hub: this device again, at once after another', async () => {
      const each: number[] = [];
      for (let i = 0; i < 5; i++) {
        each.push(await backIn({ id: OTHER }, 80));
        await pause(3_000);
      }
      switched.atOnceEach = each;
      switched.atOnce = [...each].sort((a, b) => a - b)[2] ?? -1;
    });
  // a still screen: the home screen, where the ticker's words changed ten times a second
  onSim({ button: 'home' });
  await pause(3_000);
  await use.step(probe, 'hub: at rest', async () => {
    onSim({ pane: 0 });
    await pause(30_000);
  });
  // a soak, where asked: Settings, the panes a person reads most, another device and back, and the home screen
  for (const end = Date.now() + MINUTES * 60_000; Date.now() < end;) {
    await use.step(probe, `round ${String(rounds.length + 1)}`, async () => {
      await run('xcrun', ['simctl', 'launch', UDID, 'com.apple.Preferences']);
      await scroll(onSim, 4)();
      for (const pane of [5, 4, 3, 6, 7, 0]) {
        onSim({ pane });
        await pause(1_000);
      }
      poke(OTHER ? { id: OTHER } : { place: 'AI Clients' });
      await pause(4_000);
      poke({ id: UDID });
      await pause(6_000);
      onSim({ button: 'home' });
      await pause(10_000);
    });
    const tree = treeOf(await table(), skip);
    rounds.push(
      Object.fromEntries(
        tree.map((r) => [r.pid === process.pid ? 'hub' : r.comm, Math.round(r.rss)]),
      ),
    );
  }
  return { switched, rounds };
}

/** Each step's passes, frames and processes, from its probe and the tree's watch. */
function stepsRead(use: Steps, watch: ReturnType<typeof watchTree>) {
  return use.steps.map((s) => {
    const lines = readProbeSafe(s.probe);
    const passes = lines
      .filter((l) => l.e === 'busy' && l.at >= s.from && l.at < s.to)
      .map((l) => ({
        ms: Math.round(l.ms),
        cpu: Math.round(l.cpu ?? l.ms),
        at: Math.round(l.at - s.from),
      }))
      .sort((a, b) => b.ms - a.ms);
    const f = frames(lines, s.from, s.to);
    const glass = {
      perSecond: f.perSecond,
      gapP95: f.glassGaps.p95,
      gapMax: f.glassGaps.max,
      late: f.late,
      toTickP95: f.toTick.p95,
      ...dropped(lines, s.from, s.to),
    };
    return {
      step: s.name,
      ...stalls(lines, s.from, s.to),
      top: passes.slice(0, 3),
      glass,
      by: watch.between(s.wall[0], s.wall[1]),
    };
  });
}

/** What is judged of a run: no hitch, a switch within its budget, a still hub, nothing left running, nothing grown. */
function judge(said: {
  steps: ReturnType<typeof stepsRead>;
  switched: Record<string, number | number[]>;
  rounds: Record<string, number>[];
  afterClose: Row[];
  afterQuit: Row[];
  viewersLeft: Row[];
}) {
  const { steps, switched, rounds } = said;
  expect(
    said.afterClose.map((r) => r.comm),
    'what a closed window left running',
  ).toEqual([]);
  expect(
    [...said.afterQuit, ...said.viewersLeft].map((r) => r.comm),
    'what a quit hub left running',
  ).toEqual([]);
  // no pass a person sees as a hitch, past Apple's 100 ms: on the screen by its length, as a person waits it out;
  // behind, a window runs at priority 31 and its passes wait for a core, so by the main thread's CPU time in each,
  // as mac-speed judges a real hub behind
  for (const r of steps)
    expect({ step: r.step, over: SHOW ? r.over100 : r.cpu.over100 }, JSON.stringify(r)).toEqual({
      step: r.step,
      over: 0,
    });
  expect(switched.fromPlace, 'back to this device from a place, ms').toBeLessThan(SWITCH_MS);
  if (OTHER)
    expect(switched.atOnce, 'back to this device at once after another, ms').toBeLessThan(
      SWITCH_MS,
    );
  const rest = steps.find((r) => r.step === 'hub: at rest')?.by ?? {};
  const viewer =
    Object.entries(rest).find(([name]) => name.startsWith('appdyno-viewer'))?.[1].cpu ?? Infinity;
  const all = Object.values(rest).reduce((sum, p) => sum + p.cpu, 0);
  expect({ viewer: viewer < STILL_VIEWER, all: all < STILL_ALL }, JSON.stringify(rest)).toEqual({
    viewer: true,
    all: true,
  });
  // the second round, as the first makes what is made once; the hub's process is this test's too, which keeps little
  const [second, last] = [rounds[1], rounds.at(-1)];
  if (second && last && rounds.length > 3)
    for (const [name, mb] of Object.entries(second))
      expect({ name, grew: (last[name] ?? 0) <= mb * 1.1 }, JSON.stringify(rounds)).toEqual({
        name,
        grew: true,
      });
}

describe.runIf(UDID)('the Mac app used as a person uses it, on a busy Mac', () => {
  it(
    'opens a window and the hub, is driven through each pane and back, and never holds its main thread',
    async () => {
      const binary = await viewerTestBinary();
      // each ends with this process, however it ends: a test that ran out of time left eight going for twenty minutes
      const loops: ChildProcess[] = Array.from({ length: LOAD }, () =>
        spawn('/bin/sh', ['-c', `while kill -0 ${String(process.pid)} 2>/dev/null; do :; done`], {
          stdio: 'ignore',
        }),
      );
      const skip = new Set(loops.map((l) => must(l.pid, 'a loop')));
      const viewersBefore = await ownViewers(binary);
      const watch = watchTree(skip);
      const use = stepper();
      try {
        const afterClose = await ownWindow(binary, use, skip);
        let after = {
          switched: {} as Record<string, number | number[]>,
          rounds: [] as Record<string, number>[],
        };
        await withHub(binary, async (hub) => {
          await hubUsed(hub, use);
          after = await hubSwitched(hub, use, skip);
        });
        await pause(3_000);
        const kept = await runnerKept();
        const rows = await table();
        // the watch's sleep of a second begun after the walk above, which reported one left running, is the watch's too
        for (let grew = true; grew;) {
          grew = false;
          for (const r of rows) if (kept.has(r.ppid) && !kept.has(r.pid)) grew = !!kept.add(r.pid);
        }
        const afterQuit = treeOf(rows, skip).filter(
          (r) => r.pid !== process.pid && !kept.has(r.pid),
        );
        const left = await ownViewers(binary);
        const viewersLeft = (await table()).filter(
          (r) => left.has(r.pid) && !viewersBefore.has(r.pid),
        );
        await Promise.all(use.sampling);
        const steps = stepsRead(use, watch);
        // from the window asked for to its first picture on the glass, what a person waits out as it opens
        const opened = use.steps.find((s) => s.name === 'window: open');
        const firstPicture = readProbeSafe(join(dir, 'own.jsonl')).find((l) => l.e === 'f');
        const toPicture = opened && firstPicture ? Math.round(firstPicture.h - opened.from) : -1;
        const said = {
          load: LOAD,
          show: SHOW,
          toPicture,
          ...after,
          steps,
          afterClose,
          afterQuit,
          viewersLeft,
        };
        console.log(JSON.stringify(said));
        if (OUT) writeFileSync(OUT, JSON.stringify(said, null, 1));
        judge(said);
      } finally {
        for (const l of loops) l.kill();
        await watch.stop();
      }
    },
    (SAMPLES ? 1_800_000 : 900_000) + MINUTES * 60_000,
  );
});

/** The probe's lines, none before its file is there. */
function readProbeSafe(file: string) {
  try {
    return readProbe(file);
  } catch {
    return [];
  }
}
