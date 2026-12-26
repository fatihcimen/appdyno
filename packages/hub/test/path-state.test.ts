import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { appendActivity, flightFolder, flowRecordings } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PathId, PathState } from '../src/path-checks.js';
import {
  closePath,
  notePath,
  openPath,
  pathState,
  ticks,
  viewOf,
  type AppLook,
} from '../src/path-state.js';

const SERIAL = 'emulator-5554';
let state: string;
let dir: string;

beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
  process.env.APPDYNO_STATE_DIR = state;
  dir = join(state, 'project/appdyno-repro/1');
  mkdirSync(dir, { recursive: true });
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(state, { recursive: true, force: true });
});

/** A device that says what the test sets: the app's process and its build. */
const lookAt = (now: { pid?: string; build?: string }): AppLook => ({
  pid: () => Promise.resolve(now.pid),
  build: () => Promise.resolve(now.build),
});

const open = (path: PathId, look?: AppLook, more = {}) =>
  openPath(SERIAL, { path, dir, app: 'com.example', ...more }, { look });

/** A file in the folder, changed `ago` ms before now. */
const file = (name: string, text: string, ago = 0) => {
  const path = join(dir, name);
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, text);
  const at = new Date(Date.now() - ago);
  utimesSync(path, at, at);
  return path;
};

const done = (s: PathState | undefined) =>
  Object.fromEntries((s ? ticks(s) : []).map((t) => [t.id, t.done]));

/** A run's record of one case, as `run_flow test` leaves it in its folder. */
const run = (folder: string, began: Date, failedAt?: number, code?: string) =>
  file(
    `${folder}/run.json`,
    JSON.stringify({
      schema: 1,
      id: folder,
      began: began.toISOString(),
      ended: began.toISOString(),
      verdict: failedAt ? 'FAIL' : 'PASS',
      why: [],
      command: ['run_flow', 'test'],
      tool: { version: '1.3.0' },
      host: { os: 'darwin', arch: 'arm64', load1: 1 },
      devices: [],
      cases: [
        {
          device: SERIAL,
          file: 'repro.flow',
          label: 'repro.flow',
          outcome: failedAt ? 'failed' : 'passed',
          ms: 1,
          start: { changed: {} },
          attempts: [
            {
              n: 1,
              outcome: failedAt ? 'failed' : 'passed',
              ms: 1,
              evidence: {},
              ...(failedAt && {
                failure: { message: 'no element', detail: '', n: failedAt, ...(code && { code }) },
              }),
            },
          ],
          rerun: 'appdyno test repro.flow',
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
    }),
  );

describe('a path on a device', () => {
  it('opens, goes on with the same one, and leaves another one open as it is', async () => {
    const first = await open('reproduce_bug');
    expect('open' in first && first.was).toBe('opened');
    const again = await open('reproduce_bug');
    expect('open' in again && again.was).toBe('continued');
    const other = await open('check_slowdown');
    expect('other' in other && other.other.path).toBe('reproduce_bug');
    closePath(SERIAL);
    expect(await pathState(SERIAL)).toBeUndefined();
  });

  it('keeps a note of a step only where a path is open', async () => {
    expect(notePath(SERIAL, 'ci')).toBeUndefined();
    await open('make_regression_test');
    expect(notePath(SERIAL, 'ci')?.steps.ci?.at).toBeGreaterThan(0);
  });
});

describe('reproducing a bug, step by step from what is there', () => {
  it('starts when the app runs as another process than the path found, or was restarted by a call', async () => {
    await open('reproduce_bug', lookAt({ pid: '100' }));
    expect(done(await pathState(SERIAL, { look: lookAt({ pid: '100' }) })).start).toBe(false);
    expect(done(await pathState(SERIAL, { look: lookAt({ pid: '200' }) })).start).toBe(true);
    // seen once, it stays: the device need not be asked again
    expect(done(await pathState(SERIAL)).start).toBe(true);
  });

  it('starts by a restart an agent called after the path began, not by one before', async () => {
    const call = (at: number) =>
      appendActivity(SERIAL, {
        at,
        tool: 'launch_app',
        ms: 1,
        ok: true,
        args: { restart: true },
      });
    call(Date.now() - 60_000);
    await open('reproduce_bug');
    expect(done(await pathState(SERIAL)).start).toBe(false);
    call(Date.now() + 1);
    expect(done(await pathState(SERIAL)).start).toBe(true);
  });

  it('keeps the last seconds once a flight recorder began on the device after the path', async () => {
    await open('reproduce_bug');
    expect(done(await pathState(SERIAL)).keep).toBe(false);
    mkdirSync(flightFolder(SERIAL), { recursive: true });
    const later = new Date(Date.now() + 1_000);
    utimesSync(flightFolder(SERIAL), later, later);
    expect(done(await pathState(SERIAL)).keep).toBe(true);
  });

  it('does not take a flight page older than the recording for the moment it happened', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const began = Date.now();
    await open('reproduce_bug');
    // saved after the path began, before the recording did
    vi.setSystemTime(began + 10_000);
    file('com.example-flight-before.timeline.html', '<html>');
    vi.setSystemTime(began + 20_000);
    flowRecordings.write(SERIAL, { serial: SERIAL, running: true, steps: [], known: [] });
    const recording = await pathState(SERIAL);
    expect(done(recording)).toMatchObject({ record: true, do: false, happened: false });
    vi.setSystemTime(began + 30_000);
    file('com.example-flight-after.timeline.html', '<html>');
    expect(done(await pathState(SERIAL)).happened).toBe(true);
  });

  it("takes the recording's start from the call that began it, where nothing saw it open", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const began = Date.now();
    await open('reproduce_bug');
    vi.setSystemTime(began + 10_000);
    file('com.example-flight-before.timeline.html', '<html>');
    appendActivity(SERIAL, {
      at: began + 20_000,
      tool: 'run_flow',
      ms: 1,
      ok: true,
      args: { action: 'record' },
    });
    vi.setSystemTime(began + 30_000);
    expect(done(await pathState(SERIAL)).happened).toBe(false);
    file('com.example-flight-after.timeline.html', '<html>');
    expect(done(await pathState(SERIAL)).happened).toBe(true);
  });

  it('saves a flow that reads, and says what its replay showed', async () => {
    await open('reproduce_bug');
    file('repro.flow', 'app com.example\nnot a step\n', 10_000);
    expect(done(await pathState(SERIAL)).save).toBe(false);
    file('repro.flow', 'app com.example\nlaunch\ntap text=Add\n', 10_000);
    expect(done(await pathState(SERIAL))).toMatchObject({ save: true, do: true, replay: false });
    run('replay', new Date());
    const passed = await pathState(SERIAL);
    expect(done(passed).replay).toBe(true);
    expect(passed && ticks(passed).find((t) => t.id === 'replay')?.said).toBe(
      'did not reproduce on replay',
    );
    run('replay', new Date(Date.now() + 1_000), 2);
    const failed = await pathState(SERIAL);
    expect(failed && ticks(failed).find((t) => t.id === 'replay')?.said).toBe(
      'reproduced on replay: it failed, at step 2',
    );
  });

  it('takes a run the person said no to for no replay, which reproduced nothing', async () => {
    await open('reproduce_bug');
    file('repro.flow', 'app com.example\nfresh clear\nlaunch\n', 10_000);
    run('replay', new Date(), 1, 'PERMISSION_REQUIRED');
    const s = must(await pathState(SERIAL), 'the goal');
    expect(done(s).replay).toBe(false);
    expect(ticks(s).find((t) => t.id === 'replay')?.said).toBeUndefined();
  });

  it('says a replay that passed while the flight recorder kept a page, as an app that died after its last step', async () => {
    // a crash after the tap that caused it left the run passed, and the replay read as one that did not reproduce
    await open('reproduce_bug');
    file('repro.flow', 'app com.example\nlaunch\ntap id=crash\n', 10_000);
    file('com.example-flight-first.timeline.html', '<html>', 5_000);
    run('replay', new Date(Date.now() - 2_000));
    const said = async () =>
      ticks(must(await pathState(SERIAL), 'the goal')).find((t) => t.id === 'replay')?.said;
    expect(await said()).toBe('did not reproduce on replay');
    file('com.example-flight-again.timeline.html', '<html>');
    expect(await said()).toBe(
      'the replay passed, and the flight recorder kept a page while it ran',
    );
  });
});

describe('a slowdown, step by step from what is there', () => {
  it('takes a compare an agent called after the new build for the verdict, and none before it', async () => {
    const compare = (at: number) =>
      appendActivity(SERIAL, {
        at,
        tool: 'compare_performance',
        ms: 1,
        ok: true,
        args: { action: 'compare' },
      });
    await open('check_slowdown', lookAt({ build: '1.0 (1)' }), { measure: 'launch' });
    compare(Date.now());
    expect(done(await pathState(SERIAL)).verdict).toBe(false);
    expect(done(await pathState(SERIAL, { look: lookAt({ build: '1.1 (2)' }) }))).toMatchObject({
      install: true,
      verdict: false,
    });
    compare(Date.now() + 1_000);
    expect(done(await pathState(SERIAL)).verdict).toBe(true);
  });

  it('does not take an unchanged build for the new one, and does take a changed one', async () => {
    await open('check_slowdown', lookAt({ build: '5.2.0 (812)' }), { measure: 'launch' });
    const same = await pathState(SERIAL, { look: lookAt({ build: '5.2.0 (812)' }) });
    expect(done(same)).toMatchObject({ what: true, before: true, install: false });
    const changed = await pathState(SERIAL, { look: lookAt({ build: '5.2.1 (813)' }) });
    expect(done(changed).install).toBe(true);
    expect(changed?.open.steps.install?.at).toBeGreaterThan(0);
  });
});

describe('a regression test, step by step from what is there', () => {
  const flowFile = () => join(dir, 'flows/checkout.flow');

  it('reads a pass then a fail since the last change as flaky, and two passes as stable', async () => {
    await open('make_regression_test', undefined, { flow: flowFile() });
    file(
      'flows/checkout.flow',
      'app com.example\nlaunch\ntap text=Pay\nassert text=Paid\n',
      10_000,
    );
    run('run-1', new Date());
    run('run-2', new Date(Date.now() + 1_000), 3);
    const flaky = await pathState(SERIAL);
    expect(done(flaky)).toMatchObject({ check: true, fragile: true, twice: false });
    expect(flaky && ticks(flaky).find((t) => t.id === 'twice')?.said).toBe('flaky, at step 3');
    run('run-2', new Date(Date.now() + 1_000));
    expect(done(await pathState(SERIAL)).twice).toBe(true);
  });

  it('takes a flagged step kept only when it was kept after the flow last changed', async () => {
    await open('make_regression_test', undefined, { flow: flowFile() });
    file('flows/checkout.flow', 'app com.example\ntap x=1 y=2 screen=10x20 !coordinates\n', 10_000);
    expect(done(await pathState(SERIAL)).fragile).toBe(false);
    notePath(SERIAL, 'fragile');
    expect(done(await pathState(SERIAL)).fragile).toBe(true);
    file('flows/checkout.flow', 'app com.example\ntap x=1 y=2 screen=10x20 !coordinates\n', -1_000);
    expect(done(await pathState(SERIAL)).fragile).toBe(false);
  });

  it('is in the project only inside a git repository', async () => {
    await open('make_regression_test', undefined, { flow: flowFile() });
    file('flows/checkout.flow', 'app com.example\nlaunch\n');
    expect(done(await pathState(SERIAL)).place).toBe(false);
    mkdirSync(join(dir, '.git'));
    expect(done(await pathState(SERIAL)).place).toBe(true);
  });
});

describe('a path as a window shows it', () => {
  it('gives each step its words and tick, and on a kind of device what is recorded of a run', async () => {
    await open('reproduce_bug');
    const s = await pathState(SERIAL);
    const view = s && viewOf(s, 'iphone');
    expect(view).toMatchObject({ path: 'reproduce_bug', title: 'Reproduce a bug', dir });
    expect(view?.steps[1]).toMatchObject({
      id: 'keep',
      title: 'Keep the last seconds',
      done: false,
      person: false,
      seen: { what: 'the flight recorder', verified: false },
    });
    expect(view?.steps[2]?.seen).toEqual({
      what: 'recording a flow',
      verified: true,
      date: '2026-11-17',
    });
    expect(view?.steps[3]).toMatchObject({ id: 'do', person: true });
    expect(s && viewOf(s).steps[2]?.seen).toBeUndefined();
  });
});
