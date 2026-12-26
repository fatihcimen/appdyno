import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startOf } from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServerContext } from '../../src/context.js';
import {
  countedOf,
  laneDir,
  laneQueue,
  lanesOf,
  laneValues,
  openLane,
  queuesOf,
  takenDir,
} from '../../src/flow/lane.js';
import { planOf } from '../../src/flow/test-plan.js';
import { ANYWHERE } from './harness.js';

describe('lanes', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-lane-'));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
  });
  afterEach(() => vi.unstubAllEnvs());

  it('are a device each, a pool name with a count being that many of it', () => {
    expect(lanesOf(['pool:ios:3', 'emulator-5554', 'pool:2', '192.168.1.5:5555'])).toEqual([
      'pool:ios',
      'pool:ios',
      'pool:ios',
      'emulator-5554',
      'pool',
      'pool',
      '192.168.1.5:5555',
    ]);
    expect(countedOf('pool:android:2')).toEqual({ name: 'pool:android', n: 2 });
    for (const serial of ['pool:ios', 'pool:ios:0', 'emulator-5554', '192.168.1.5:5555'])
      expect(countedOf(serial), serial).toBeUndefined();
  });

  it("put a lane's number and device in a value", () => {
    expect(
      laneValues(
        { USER: 'qa+{lane}@x.dev', ON: '{serial}/{serial}', N: 'plain' },
        2,
        'emulator-5556',
      ),
    ).toEqual({
      USER: 'qa+2@x.dev',
      ON: 'emulator-5556/emulator-5556',
      N: 'plain',
    });
    expect(laneValues(undefined, 1, 'x')).toBeUndefined();
  });

  it('take each file once, whichever lane is first, and say which lane took it on which device', () => {
    const run = join(dir, 'run');
    const ios = (serial: string) => ({ platform: 'ios', serial });
    const [one, two] = [laneQueue(run, ios('A1'), 1, 'test'), laneQueue(run, ios('B2'), 2, 'test')];
    expect([one.take(0), two.take(0), two.take(1), one.take(1)]).toEqual([
      true,
      false,
      true,
      false,
    ]);
    // another platform's lanes have a queue of their own
    expect(laneQueue(run, { platform: 'android', serial: 'C3' }, 3, 'test').take(0)).toBe(true);
    const [android, apple] = queuesOf(run).sort((a, b) => a.platform.localeCompare(b.platform));
    expect(apple?.serials.sort()).toEqual(['A1', 'B2']);
    expect(
      [0, 1, 2].map((i) => apple?.takerOf(i) && [apple.takerOf(i)?.lane, apple.takerOf(i)?.serial]),
    ).toEqual([[1, 'A1'], [2, 'B2'], undefined]);
    expect(android?.serials).toEqual(['C3']);
  });

  it('take again, once, a file a dead lane took and left no case of, and not one a live lane runs', () => {
    const run = join(dir, 'run');
    const dead = spawnSync(process.execPath, ['-e', '0']).pid;
    const mark = (i: number, lane: number, pid: number) => {
      mkdirSync(join(takenDir(run), 'ios'), { recursive: true });
      writeFileSync(
        join(takenDir(run), 'ios', String(i)),
        JSON.stringify({
          pid,
          started: startOf(pid),
          tool: 'test',
          since: '10:00',
          lane,
          serial: 'A1',
        }),
      );
    };
    mark(0, 1, dead);
    mark(1, 1, dead);
    mark(2, 3, process.ppid);
    // what the dead lane finished is in its record
    mkdirSync(laneDir(run, 1), { recursive: true });
    writeFileSync(join(laneDir(run, 1), 'run.json'), JSON.stringify(recordWith('b.flow')));
    const ios = { platform: 'ios', serial: 'B2' };
    const [two, four] = [laneQueue(run, ios, 2, 'test'), laneQueue(run, ios, 4, 'test')];
    expect(two.again(0, 'a.flow')).toBe(true);
    expect(four.again(0, 'a.flow')).toBe(false);
    expect(two.again(1, 'b.flow')).toBe(false);
    expect(two.again(2, 'c.flow')).toBe(false);
    expect(two.again(3, 'd.flow')).toBe(false);
  });

  it("start a lane's device while no other lane on this Mac starts one, its pool device leased before its turn", async () => {
    const lock = join(dir, 'state', 'pool', 'starting.lock');
    mkdirSync(join(dir, 'state', 'pool'), { recursive: true });
    // another lane, alive, starting its device
    const other = process.ppid;
    writeFileSync(
      lock,
      JSON.stringify({ pid: other, started: startOf(other), tool: 'appdyno test', since: '10:00' }),
    );
    const did: string[] = [];
    const ctx = {
      options: { tool: 'appdyno test' },
      lease: (asked: string) => (did.push(`lease ${asked}`), Promise.resolve('A1')),
      use: (serial: string) => (
        did.push(`use ${serial}`, String(existsSync(lock))),
        Promise.resolve(serial)
      ),
    } as unknown as ServerContext;
    const opened = openLane(ctx, 'pool:ios');
    await new Promise((r) => setTimeout(r, 1_200));
    expect(did).toEqual(['lease pool:ios']);
    rmSync(lock);
    expect(await opened).toBe('A1');
    // used with the turn held, and the turn let go after
    expect(did).toEqual(['lease pool:ios', 'use A1', 'true']);
    expect(existsSync(lock)).toBe(false);
  });

  it('split a run that measures into the files the lanes run and those measured after, named over all of them', () => {
    const flows = join(dir, 'flows');
    mkdirSync(join(flows, 'perf'), { recursive: true });
    mkdirSync(join(flows, 'smoke'));
    writeFileSync(join(flows, 'perf', 'scroll.flow'), 'tag perf\napp dev.app\nlaunch\n');
    writeFileSync(join(flows, 'smoke', 'login.flow'), 'app dev.app\nlaunch\n');
    writeFileSync(join(flows, 'smoke', 'broken.flow'), 'not a step\n');
    const files = ['perf/scroll.flow', 'smoke/broken.flow', 'smoke/login.flow'].map((f) =>
      join(flows, f),
    );
    const lanes = planOf({ files, measureTag: 'perf' }, ANYWHERE);
    // one that cannot be read holds no tag: it fails among the lanes
    expect(lanes.files.map(lanes.labelOf)).toEqual(['smoke/broken.flow', 'smoke/login.flow']);
    const measured = planOf({ files, measureTag: 'perf', iterations: 5 }, ANYWHERE);
    expect(measured.files.map(measured.labelOf)).toEqual(['perf/scroll.flow']);
    expect(planOf({ files }, ANYWHERE).files).toEqual(files);
    // the split comes first, and is the run's whole
    const part = planOf({ files, shard: { i: 1, n: 2 }, measureTag: 'perf' }, ANYWHERE);
    expect(part.part.map(part.labelOf)).toEqual(['perf/scroll.flow', 'smoke/login.flow']);
    expect(part.files.map(part.labelOf)).toEqual(['smoke/login.flow']);
  });
});

/** A lane's record holding one case, passed. */
const recordWith = (label: string) => ({
  schema: 1,
  id: '20261118T100000Z-0001',
  began: '2026-11-18T10:00:00.000Z',
  ended: '2026-11-18T10:00:09.000Z',
  verdict: 'PASS',
  why: [],
  command: [],
  tool: { version: '1.4.0' },
  host: { os: 'darwin', arch: 'arm64', load1: 1 },
  devices: [],
  cases: [
    {
      device: 'A1',
      file: label,
      label,
      outcome: 'passed',
      ms: 1,
      start: { changed: {} },
      attempts: [{ n: 1, outcome: 'passed', ms: 1, evidence: {} }],
      rerun: `appdyno test ${label}`,
    },
  ],
  contents: {
    shots: 0,
    painted: 0,
    videos: 0,
    trees: 0,
    logs: 0,
    crashes: 0,
    hars: 0,
    bytes: 0,
    secretsListed: 0,
  },
});
