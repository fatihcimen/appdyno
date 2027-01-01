import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import {
  addToBaseline,
  loadBaseline,
  recordsOf,
  runsIn,
  saveBaseline,
  saveRun,
} from '@appdyno/perf';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { comparedOf } from '../src/compared.js';
import type { PathCall } from '../src/path-checks.js';
import { NO_APP_TO_START, type Run } from '../src/path-run.js';
import { closePath, openPath, pathOn } from '../src/path-state.js';
import { goalSetup } from './goal-setup.js';
import { serialsFrom } from './window-setup.js';

serialsFrom(8100);

// a goal's folder is made in the one the hub runs in, and the gate keeps its baselines there
const home = mkdtempSync(join(tmpdir(), 'appdyno-slower-'));
beforeEach(() => void vi.spyOn(process, 'cwd').mockReturnValue(home));
afterAll(() => rmSync(home, { recursive: true, force: true }));

const BUSY = 'This Mac was too busy for a fair measure. Measure again when it is quiet.';
const HELD =
  'An agent or another run is using this device. Measure once it is done, or choose another device.';
let apps = 0;
let last: string | undefined;
afterEach(() => {
  vi.restoreAllMocks();
  if (last) closePath(last);
});

/** A device whose window measures as a real one does: each call's runs are kept in the store, and its baseline too. */
function setup() {
  const t = goalSetup();
  const { serial } = t.device;
  last = serial;
  const app = `dev.app${++apps}`;
  const now = { build: '1.0', installed: 'a', ms: 800 };
  t.device.apps.appInfo = () =>
    Promise.resolve({ version: now.build, installed: now.installed } as never);
  const did: string[] = [];
  let runs = 0;
  const run = async (scenario: string) => {
    const device = { serial, platform: 'ios' as const, model: 'M', os: '26', virtual: true };
    // a later run is told from the last by its time
    await new Promise((done) => setTimeout(done, 3));
    const made = recordsOf(
      {
        ...{ run: `r${++runs}`, app, scenario, source: '', raw: '', tool: '', device },
        ...{ build: 'release', load: { host: [1], hostCpus: 10 } },
        installed: { version: now.build, mark: now.installed + now.build },
        at: new Date().toISOString(),
      },
      [
        {
          ...{ kind: 'launch.ttid_ms', unit: 'ms' },
          samples: [0, 1, 2, 3, 4].map((n) => now.ms + n),
        },
      ],
    );
    await saveRun(t.measurements, made);
    return made;
  };
  const kept: Awaited<ReturnType<typeof run>>[] = [];
  const keep = async (scenario: string, replace: boolean) => {
    const key = { app, scenario, deviceClass: must(kept[0]?.[0], 'a run').deviceClass };
    let base = replace ? undefined : await loadBaseline(t.perf, key);
    for (const made of kept.slice(-3)) base = addToBaseline(key, base, made);
    if (base) await saveBaseline(t.perf, base);
  };
  t.window.onMeasure = async (calls: PathCall[], at: (run: Run) => void) => {
    for (const { tool, args } of calls) {
      did.push(
        [tool, args.metric, args.action, args.baseline && 'baseline', args.replace && 'anew']
          .filter(Boolean)
          .join(' '),
      );
      const scenario = String(args.scenario);
      if (tool === 'compare_performance') await keep(scenario, args.replace === true);
      else
        for (let n = 1; n <= (args.baseline ? 3 : 1); n++) {
          if (args.baseline) at({ at: n, of: 3 });
          kept.push(await run(scenario));
        }
      if (args.baseline) await keep(scenario, false);
    }
    return {};
  };
  t.window.answer = (op) => {
    did.push(op);
    return Promise.resolve({ ok: true, text: 'CLEAR: nothing got worse' });
  };
  const begin = (more = {}) =>
    t.ask({ do: 'begin', path: 'check_slowdown', app, measure: 'launch', ...more });
  const view = () => must(t.told.at(-1)?.view, 'the view');
  const compared = () =>
    comparedOf(
      { measurements: t.measurements, perf: t.perf },
      { device: serial, app, measure: 'launch' },
    );
  const base = async () => {
    const deviceClass = must(kept[0]?.[0], 'a run').deviceClass;
    return runsIn(await loadBaseline(t.perf, { app, scenario: 'launch', deviceClass }));
  };
  return { ...t, serial, app, now, did, begin, view, compared, base };
}

describe('two builds compared by the button of Did the App Get Slower?', () => {
  it('measures the old build at once, and says which run it is at', async () => {
    const t = setup();
    await t.paths.watch(t.serial);
    await t.begin();
    expect(t.did).toEqual(['measure_performance launch baseline']);
    expect(t.window.measures[0]?.app).toBe(t.app);
    const doing = t.told.flatMap((m) => (m.view?.doing ? [[m.view.doing, m.view.run?.at]] : []));
    // the first word comes before anything is measured
    expect(doing[0]).toEqual(['measure-before', undefined]);
    expect(doing).toContainEqual(['measure-before', 2]);
    expect(t.told.find((m) => m.view?.run)?.view?.run?.of).toBe(3);
    expect(t.view()).toMatchObject({ app: t.app, measure: 'launch' });
    expect(t.view().doing).toBeUndefined();
    expect(t.view().run).toBeUndefined();
    expect(t.ticks()).toMatchObject({ 'measure-before': true, install: false, verdict: false });
    expect(await t.compared()).toMatchObject({ stands: 'measured' });
  });

  it('does it once for two presses, and asks nothing of the device while it measures', async () => {
    const t = setup();
    await t.paths.watch(t.serial);
    const measure = t.window.onMeasure;
    let looks: number | undefined;
    t.window.onMeasure = async (calls, at) => {
      const looked = vi.spyOn(t.device.apps as Required<typeof t.device.apps>, 'appInfo');
      const done = await measure(calls, at);
      await t.paths.refresh();
      looks = looked.mock.calls.length;
      looked.mockRestore();
      return done;
    };
    await Promise.all([t.begin(), t.begin()]);
    expect(t.window.measures).toHaveLength(1);
    expect(looks).toBe(0);
  });

  it('notices the new build, also where its version stayed, then measures it and says the result', async () => {
    const t = setup();
    await t.paths.watch(t.serial);
    await t.begin();
    await t.paths.refresh();
    expect(t.ticks().install).toBe(false);
    t.now.installed = 'b';
    t.now.ms = 1_200;
    await t.paths.refresh();
    expect(t.ticks().install).toBe(true);
    t.now.build = '1.1';
    await t.begin({ step: 'measure-after' });
    // as many runs as the old one has, so that an answer counts one thing for both
    expect(t.did.slice(1)).toEqual([
      ...Array<string>(3).fill('measure_performance launch'),
      'compare_performance',
    ]);
    expect(t.window.measures[1]?.calls.map((c) => c.args.remeasure)).toEqual([0, 0, 0]);
    expect(t.window.calls.at(-1)?.args).toMatchObject({ action: 'compare', last: 3 });
    expect(t.ticks()).toMatchObject({ 'measure-after': true, verdict: true });
    expect(await t.compared()).toMatchObject({
      ...{ stands: 'compared', verdict: 'slower' },
      builds: {
        before: { version: '1.0', runs: 3 },
        now: { version: '1.1', runs: 3 },
      },
    });
  });

  it('measures the new build again for Measure Again, on the same goal', async () => {
    const t = setup();
    await t.begin();
    t.now.build = '1.1';
    await t.begin({ step: 'measure-after' });
    const { dir } = must(pathOn(t.serial), 'the goal');
    await t.begin({ step: 'measure-after' });
    expect(t.window.measures).toHaveLength(3);
    expect(pathOn(t.serial)?.dir).toBe(dir);
    // the goal closed meanwhile is opened for it: the person says by the press that the new build is there
    closePath(t.serial);
    await t.begin({ step: 'measure-after' });
    expect(t.window.measures).toHaveLength(4);
    expect(t.ticks()).toMatchObject({ install: true, 'measure-after': true, verdict: true });
  });

  it('begins another comparison with the build that is there now, whose measures take the old ones place', async () => {
    const t = setup();
    await t.begin();
    t.now.build = '1.1';
    await t.begin({ step: 'measure-after' });
    const { began } = must(pathOn(t.serial), 'the goal');
    await t.begin();
    expect(pathOn(t.serial)?.began).toBeGreaterThan(began);
    expect(t.did.slice(-4)).toEqual([
      ...Array<string>(3).fill('measure_performance launch'),
      'compare_performance baseline anew',
    ]);
    expect(await t.base()).toBe(3);
    expect(await t.compared()).toMatchObject({ stands: 'measured' });
    expect(t.ticks()).toMatchObject({ install: false, verdict: false });
  });

  it('opens anew for another app or measure, where one was open for the first', async () => {
    const t = setup();
    await t.begin();
    await t.begin({ measure: 'scroll' });
    expect(pathOn(t.serial)?.measure).toBe('scroll');
    expect(t.did.slice(1)).toEqual([
      ...Array<string>(3).fill('measure_performance scroll'),
      'compare_performance baseline',
    ]);
  });

  it('says under the step why it was not measured, and the next press measures', async () => {
    const t = setup();
    await t.paths.watch(t.serial);
    const { onMeasure } = t.window;
    t.window.onMeasure = () => Promise.reject(new Error('the device went'));
    await t.begin();
    expect(t.view().failed).toEqual({ step: 'measure-before', said: 'the device went' });
    // an agent holds the device: said as a person reads it, with no id of a device or a process
    const held = 'emulator-1 is held by pid 41 (appdyno mcp) since 10:02';
    t.window.onMeasure = () => Promise.reject(new DeviceError('DEVICE_CLAIMED', held));
    await t.begin();
    expect(t.view().failed).toEqual({ step: 'measure-before', said: HELD });
    // it came to an end with too few runs a quiet Mac made
    t.window.onMeasure = () => Promise.resolve({ busy: true });
    await t.begin();
    expect(t.view().failed).toEqual({ step: 'measure-before', said: BUSY });
    // its Stop in the Performance pane
    t.window.onMeasure = () => Promise.resolve(undefined);
    await t.begin();
    expect(t.view().failed).toEqual({ step: 'measure-before', said: 'Measure stopped' });
    t.window.onMeasure = onMeasure;
    await t.begin();
    expect(t.view().failed).toBeUndefined();
    expect(t.ticks()['measure-before']).toBe(true);
    // a measure that failed is said, though an older one of the new build stands
    t.now.build = '1.1';
    await t.begin({ step: 'measure-after' });
    t.window.onMeasure = () => Promise.reject(new Error('the device went'));
    await t.begin({ step: 'measure-after' });
    expect(t.view().failed).toEqual({ step: 'measure-after', said: 'the device went' });
  });

  it('measures the app in front where none is chosen, and says so where none of the person is', async () => {
    const t = setup();
    await t.paths.watch(t.serial);
    await t.ask({ do: 'begin', path: 'check_slowdown', measure: 'launch' });
    expect(t.view().failed).toEqual({ step: 'measure-before', said: NO_APP_TO_START });
    expect(t.window.measures).toHaveLength(0);
    t.window.front = t.app;
    await t.ask({ do: 'begin', path: 'check_slowdown', measure: 'launch' });
    expect(t.window.measures[0]?.app).toBe(t.app);
    expect(t.view().app).toBe(t.app);
  });

  it('restarts no app that a flow is being recorded in, and says what to do first', async () => {
    const t = setup();
    await t.paths.watch(t.serial);
    t.window.recording = true;
    await t.begin();
    expect(t.view().failed).toEqual({
      step: 'measure-before',
      said: 'A measure restarts the app: stop the recording first',
    });
    expect(t.window.measures).toHaveLength(0);
  });

  it('leaves another goal open there as it is, and names it', async () => {
    const t = setup();
    await openPath(t.serial, { path: 'reproduce_bug', dir: join(home, 'bug') });
    await t.begin();
    expect(t.told.at(-1)?.other).toBe('reproduce_bug');
    expect(t.window.measures).toHaveLength(0);
  });
});
