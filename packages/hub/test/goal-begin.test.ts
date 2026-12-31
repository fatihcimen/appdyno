import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { flightFolder, flowRecordings } from '@appdyno/ops';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closePath, openPath, pathOn } from '../src/path-state.js';
import { NO_APP_TO_START, NO_WINDOW } from '../src/path-run.js';
import { goalSetup } from './goal-setup.js';
import { serialsFrom } from './window-setup.js';

serialsFrom(7900);

// a goal's folder is made in the one the hub runs in: these are really written in
const home = mkdtempSync(join(tmpdir(), 'appdyno-begin-'));
beforeEach(() => void vi.spyOn(process, 'cwd').mockReturnValue(home));
afterAll(() => rmSync(home, { recursive: true, force: true }));

/** A device whose window does what a real one's calls do: the app starts anew, the recorder's folder comes, the flow is recorded and saved. */
function setup() {
  const t = goalSetup();
  const { serial } = t.device;
  const did: string[] = [];
  const dir = () => must(pathOn(serial), 'the goal').dir;
  const recording = (running: boolean) => {
    t.window.recording = running;
    flowRecordings.write(serial, {
      ...{ serial, running, known: [] },
      steps: [{ action: 'launch', args: {}, line: 1 }],
    } as never);
  };
  const write = (name: string, text: string) => {
    mkdirSync(join(dir(), name, '..'), { recursive: true });
    writeFileSync(join(dir(), name), text);
  };
  let pid = 100;
  t.window.answer = (op) => {
    const { args } = must(t.window.calls.at(-1), 'the call');
    did.push([op, args.kind, args.action].filter(Boolean).join(' '));
    if (op === 'launch_app') t.device.pid = String(++pid);
    if (op === 'record_session' && args.action === 'start')
      mkdirSync(flightFolder(serial), { recursive: true });
    if (op === 'record_session' && args.action === 'write')
      write(`app-flight-${String(did.length)}.html`, 'a page');
    if (op === 'run_flow' && args.action === 'test')
      write('replay/run.json', runOf(new Date(Date.now() + 1_000)));
    return Promise.resolve({ ok: true, text: 'done' });
  };
  t.window.onRecord = () => {
    did.push(t.window.recording ? 'saved' : 'recording');
    if (t.window.recording) write('repro.flow', 'app dev.app\nlaunch\n');
    recording(!t.window.recording);
    return Promise.resolve();
  };
  const view = () => t.told.at(-1)?.view;
  const begin = (more = {}) =>
    t.ask({ do: 'begin', path: 'reproduce_bug', app: 'dev.app', ...more });
  return { ...t, serial, did, dir, view, begin };
}

/** A replay's record that failed at its second step, as `run_flow test` leaves it. */
const runOf = (began: Date) =>
  JSON.stringify({
    ...{ schema: 1, id: 'replay', began: began.toISOString(), ended: began.toISOString() },
    ...{ verdict: 'PASS', why: [], command: ['run_flow', 'test'], tool: { version: '1.8.0' } },
    ...{ host: { os: 'darwin', arch: 'arm64', load1: 1 }, devices: [], cases: [] },
    contents: {
      ...{ shots: 0, painted: 0, videos: 0, trees: 0, logs: 0, crashes: 0, hars: 0, bytes: 0 },
      secretsListed: 0,
    },
  });

let last: string | undefined;
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (last) closePath(last);
});

describe('a bug begun by its own button in Tests', () => {
  it('starts the app again, turns the flight recorder on and records, each said as it is done', async () => {
    const t = setup();
    last = t.serial;
    await t.paths.watch(t.serial);
    await t.begin();
    expect(t.did).toEqual([
      'launch_app',
      'record_session flight start',
      'capture_network paths',
      'recording',
    ]);
    const doing = t.told.flatMap((m) => m.view?.doing ?? []);
    expect([...new Set(doing)]).toEqual(['start', 'keep', 'record']);
    // the first word comes before anything is done: the panel answers the press at once
    expect(t.told.find((m) => m.view)?.view).toMatchObject({ doing: 'start' });
    expect(t.view()?.doing).toBeUndefined();
    expect(t.ticks()).toMatchObject({ start: true, keep: true, record: true, happened: false });
    // what the panel says while it records: since when, and how much the flight recorder holds
    const { recording } = must(t.view(), 'the view');
    expect(Date.now() - Date.parse(must(recording, 'the recording').since)).toBeLessThan(5_000);
    expect(recording?.last).toBe(30);
  });

  it('does it once for two presses, and leaves one that records as it is', async () => {
    const t = setup();
    last = t.serial;
    await Promise.all([t.begin(), t.begin()]);
    expect(t.did.filter((d) => d === 'launch_app')).toHaveLength(1);
    const dir = t.dir();
    await t.begin();
    expect(t.did).toHaveLength(4);
    expect(t.window.records).toBe(1);
    expect(t.dir()).toBe(dir);
  });

  it('takes up a recording that ran already, and only turns the flight recorder on', async () => {
    const t = setup();
    last = t.serial;
    t.window.recording = true;
    flowRecordings.write(t.serial, { serial: t.serial, running: true, steps: [], known: [] });
    await t.begin();
    expect(t.did).toEqual(['record_session flight start', 'capture_network paths']);
  });

  it('waits for the window of a device chosen just now, and says so where none came', async () => {
    const t = setup();
    last = t.serial;
    await t.paths.watch(t.serial);
    t.window.stands = false;
    const begun = t.begin();
    await vi.waitFor(() => expect(t.view()?.doing).toBe('start'));
    expect(t.did).toEqual([]);
    t.window.stands = true;
    await begun;
    expect(t.ticks()).toMatchObject({ record: true });
    await t.ask({ do: 'close' });
    t.window.stands = false;
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
    const never = t.begin();
    await vi.advanceTimersByTimeAsync(60_000);
    await never;
    expect(t.view()?.failed).toEqual({ step: 'start', said: NO_WINDOW });
    expect(t.view()?.doing).toBeUndefined();
  });

  it('stops at the step that failed and says why there, and its button goes on from it', async () => {
    const t = setup();
    last = t.serial;
    await t.paths.watch(t.serial);
    const { onRecord } = t.window;
    t.window.onRecord = () => Promise.reject(new Error('The device did not answer'));
    await t.begin();
    expect(t.view()?.failed).toEqual({ step: 'record', said: 'The device did not answer' });
    expect(t.ticks()).toMatchObject({ start: true, keep: true, record: false });
    // told again, it still says so, until the step is asked for once more
    await t.ask({ do: 'state' });
    expect(t.view()?.failed?.step).toBe('record');
    t.window.onRecord = onRecord;
    await t.ask({ do: 'step', step: 'record' });
    expect(t.view()?.failed).toBeUndefined();
    expect(t.ticks().record).toBe(true);
  });

  it('names no app that is not there: with none chosen and none in front it says what to do', async () => {
    const t = setup();
    last = t.serial;
    await t.paths.watch(t.serial);
    await t.ask({ do: 'begin', path: 'reproduce_bug' });
    expect(t.view()?.failed).toEqual({ step: 'start', said: NO_APP_TO_START });
    expect(t.did).toEqual([]);
  });

  it('begins anew once the steps of the last one are saved, in a folder of its own', async () => {
    const t = setup();
    last = t.serial;
    await t.begin();
    const dir = t.dir();
    await t.ask({ do: 'step', step: 'save' });
    // the flight recorder of the last one is off before the next one's goes on
    const { answer } = t.window;
    let off: (() => void) | undefined;
    t.window.end = () => new Promise<void>((done) => (off = done));
    t.window.answer = (op) => {
      if (op === 'record_session') expect(off).toBe(undefined);
      return answer(op);
    };
    const again = t.begin();
    await vi.waitFor(() => expect(off).toBeDefined());
    const end = off;
    off = undefined;
    end?.();
    await again;
    expect(t.dir()).not.toBe(dir);
    expect(t.did.filter((d) => d === 'recording')).toHaveLength(2);
  });

  it('begins anew for another app while nothing is recorded, and never over what is recorded', async () => {
    const t = setup();
    last = t.serial;
    t.window.onRecord = () => Promise.reject(new Error('not yet'));
    await t.begin().catch(() => undefined);
    const dir = t.dir();
    await t.begin({ app: 'dev.other' }).catch(() => undefined);
    expect(pathOn(t.serial)).toMatchObject({ app: 'dev.other' });
    expect(t.dir()).not.toBe(dir);
    flowRecordings.write(t.serial, { serial: t.serial, running: true, steps: [], known: [] });
    await t.begin();
    expect(t.told.at(-1)?.other).toBe('reproduce_bug');
    expect(pathOn(t.serial)?.app).toBe('dev.other');
  });

  it('opens nothing over another goal, and says which one is open', async () => {
    const t = setup();
    last = t.serial;
    await openPath(t.serial, { path: 'check_slowdown', dir: '/x', app: 'dev.app' });
    await t.begin();
    expect(t.told.at(-1)?.other).toBe('check_slowdown');
    expect(t.did).toEqual([]);
    // closed and opened, or begun, as the page sends the two
    const flow = join(home, 'pay.flow');
    await Promise.all([
      t.ask({ do: 'close' }),
      t.ask({ do: 'open', path: 'make_regression_test', flow }),
    ]);
    expect(t.told.at(-1)?.view?.path).toBe('make_regression_test');
    await Promise.all([t.ask({ do: 'close' }), t.begin()]);
    expect(t.ticks()).toMatchObject({ record: true });
  });
});

describe('It Happened and Stop, while a bug is recorded', () => {
  it('writes the page, saves the steps and replays them once, and leaves the review to the person', async () => {
    const t = setup();
    last = t.serial;
    await t.paths.watch(t.serial);
    await t.begin();
    t.did.length = 0;
    const from = t.told.length;
    await t.ask({ do: 'step', step: 'happened' });
    expect(t.did).toEqual(['record_session flight write', 'saved', 'launch_app', 'run_flow test']);
    const doing = t.told.slice(from).flatMap((m) => m.view?.doing ?? []);
    expect([...new Set(doing)]).toEqual(['happened', 'save', 'replay']);
    expect(t.ticks()).toMatchObject({ happened: true, save: true, replay: true, bundle: false });
    expect(t.view()?.recording).toBeUndefined();
  });

  it('goes on where the page is kept already, though it cannot be written once more', async () => {
    const t = setup();
    last = t.serial;
    await t.begin();
    // a crash kept its page by itself, and took the app the flight recorder watched with it
    mkdirSync(t.dir(), { recursive: true });
    writeFileSync(join(t.dir(), 'app-flight-crash.html'), 'a crash');
    const { answer } = t.window;
    t.window.answer = (op) =>
      op === 'record_session'
        ? Promise.resolve({ ok: false, text: 'the app is gone' })
        : answer(op);
    await t.ask({ do: 'step', step: 'happened' });
    expect(t.ticks()).toMatchObject({ happened: true, save: true, replay: true });
  });

  it('stops where one of them fails, with nothing after it done', async () => {
    const t = setup();
    last = t.serial;
    await t.paths.watch(t.serial);
    await t.begin();
    t.did.length = 0;
    t.window.onRecord = () => Promise.reject(new Error('No room on the disk'));
    await t.ask({ do: 'step', step: 'happened' });
    expect(t.did).toEqual(['record_session flight write']);
    expect(t.view()?.failed).toEqual({ step: 'save', said: 'No room on the disk' });
  });

  it('saves and does no more by Stop', async () => {
    const t = setup();
    last = t.serial;
    await t.begin();
    t.did.length = 0;
    await t.ask({ do: 'step', step: 'save' });
    expect(t.did).toEqual(['saved']);
    expect(t.ticks()).toMatchObject({ save: true, happened: false, replay: false });
    // it happened after all: the page and a replay, with no recording to save again
    await t.ask({ do: 'step', step: 'happened' });
    expect(t.did).toEqual(['saved', 'record_session flight write', 'launch_app', 'run_flow test']);
  });

  it('ends as its goal is closed: what was recorded is kept in its folder, and nothing goes on after', async () => {
    const t = setup();
    last = t.serial;
    await t.begin();
    const dir = t.dir();
    await t.ask({ do: 'close' });
    expect(t.window.recording).toBe(false);
    expect(t.did.at(-1)).toBe('saved');
    expect(pathOn(t.serial)).toBeUndefined();
    // closed in the middle of its first steps
    await t.begin();
    expect(t.dir()).not.toBe(dir);
    await t.ask({ do: 'close' });
    let go: (() => void) | undefined;
    const { answer } = t.window;
    t.window.answer = async (op) => {
      await new Promise<void>((done) => (go = done));
      return answer(op);
    };
    const begun = t.begin();
    await vi.waitFor(() => expect(go).toBeDefined());
    const before = t.window.records;
    await t.ask({ do: 'close' });
    go?.();
    await begun;
    expect(t.window.records).toBe(before);
    expect(t.told.at(-1)?.view).toBeUndefined();
  });
});
