import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DeviceProvider, PathTold } from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { DEFAULT_POLICY, flightFolder, ServerContext } from '@appdyno/ops';
import { addToBaseline, recordsOf, saveBaseline, saveRun } from '@appdyno/perf';
import { describe, expect, it } from 'vitest';
import { hubPaths } from '../src/hub-paths.js';
import { STOPPED, type PathWindow } from '../src/path-run.js';
import { closePath, notePath, openPath, pathOn } from '../src/path-state.js';
import { paths } from '../src/paths.js';
import { NOT_ALLOWED } from '../src/window-sends.js';
import { nextSerial, serialsFrom } from './window-setup.js';

serialsFrom(7600);

function setup() {
  const device = new FakeDevice(nextSerial());
  device.pid = '100';
  device.appPid = device.fakePid;
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  };
  const ctx = new ServerContext(DEFAULT_POLICY, [provider]);
  const told: PathTold[] = [];
  /** The device's window, as a step's button reaches it: each call it was asked for, and what it answers. */
  const window = {
    calls: [] as { op: string; args: Record<string, unknown>; app?: string }[],
    answer: (_op: string): Promise<{ ok: boolean; text: string; hint?: string; no?: true }> =>
      Promise.resolve({ ok: true, text: 'done' }),
    records: 0,
    recording: false,
    front: undefined as string | undefined,
  };
  const reach: PathWindow = {
    call: (op, args, app) => {
      window.calls.push({ op, args, ...(app && { app }) });
      return window.answer(op);
    },
    record: () => {
      window.records++;
    },
    recording: () => window.recording,
    front: () => Promise.resolve(window.front),
    end: () => {
      window.calls.push({ op: 'end', args: {} });
      return Promise.resolve();
    },
  };
  const paths = hubPaths(
    ctx,
    (m) => told.push(m),
    (serial) => (serial === device.serial ? reach : undefined),
  );
  const ask = (m: Omit<Parameters<typeof paths.ask>[0], 'action' | 'serial'>) =>
    paths.ask({ action: 'path', serial: device.serial, ...m });
  const ticks = () =>
    Object.fromEntries((told.at(-1)?.view?.steps ?? []).map((st) => [st.id, st.done]));
  return { device, paths, told, ask, ticks, window, measurements: ctx.measurementsDir };
}

describe("the hub window's goals", () => {
  it('tells the goal of the device the window shows, and none where it has none', async () => {
    const t = setup();
    await t.paths.watch(t.device.serial);
    expect(t.told).toEqual([{ op: 'path', serial: t.device.serial }]);
    await t.paths.watch(undefined);
    await t.paths.refresh();
    expect(t.told).toHaveLength(1);
    // the window asks for a device's goal as the other of two takes its bar: that one is watched from then on
    await t.ask({ do: 'state' });
    await t.ask({ do: 'open', path: 'reproduce_bug' });
    const told = t.told.length;
    await Promise.all([t.paths.refresh(), t.paths.refresh()]);
    expect(t.told).toHaveLength(told);
    closePath(t.device.serial);
    await t.paths.refresh();
    expect(t.told.at(-1)).toEqual({ op: 'path', serial: t.device.serial });
  });

  it('opens a goal, and ticks its steps only from what the device and the folder come to hold', async () => {
    const t = setup();
    await t.paths.watch(t.device.serial);
    await t.ask({ do: 'open', path: 'reproduce_bug', app: 'dev.app' });
    const view = t.told.at(-1)?.view;
    expect(view).toMatchObject({ path: 'reproduce_bug', title: 'Reproduce a bug' });
    expect(view?.dir).toMatch(/appdyno-repro/);
    expect(view?.steps[0]).toMatchObject({
      id: 'start',
      pane: 'apps',
      done: false,
      seen: { what: 'driving the app', verified: true },
    });
    expect(view?.steps.find((st) => st.id === 'record')?.pane).toBe('flow');
    // a click on a step is no tick: it does what an agent is told to, through the window, and is read again
    await t.ask({ do: 'step', path: 'reproduce_bug', step: 'start' });
    expect(t.window.calls).toEqual([
      { op: 'launch_app', args: { app: 'dev.app', restart: true }, app: 'dev.app' },
    ]);
    expect(t.ticks()).toMatchObject({ start: false, keep: false });
    const before = t.told.length;
    await t.paths.refresh();
    expect(t.told).toHaveLength(before);
    // the app started again, and a flight recorder began: two steps, each by what is there
    t.device.pid = '200';
    await t.paths.refresh();
    expect(t.ticks()).toMatchObject({ start: true, keep: false });
    mkdirSync(flightFolder(t.device.serial), { recursive: true });
    await t.paths.refresh();
    expect(t.ticks()).toMatchObject({ start: true, keep: true, record: false });
    closePath(t.device.serial);
  });

  it('opens nothing over another goal, says which is open, and closes it when asked', async () => {
    const t = setup();
    await t.ask({ do: 'open', path: 'reproduce_bug' });
    await t.ask({ do: 'open', path: 'make_regression_test', flow: 'flows/pay.flow' });
    expect(t.told.at(-1)).toMatchObject({
      other: 'reproduce_bug',
      view: { path: 'reproduce_bug' },
    });
    await t.ask({ do: 'close' });
    expect(t.told.at(-1)).toEqual({ op: 'path', serial: t.device.serial });
    await t.ask({ do: 'open', path: 'make_regression_test', flow: 'flows/pay.flow' });
    expect(t.told.at(-1)?.view?.path).toBe('make_regression_test');
    await expect(t.ask({ do: 'open', path: 'nothing' })).rejects.toThrow('no goal nothing');
    closePath(t.device.serial);
    await t.ask({ do: 'open', path: 'check_slowdown', measure: 'flows/pay.flow' });
    expect(t.told.at(-1)?.view?.steps[0]).toMatchObject({ id: 'what', done: true });
    closePath(t.device.serial);
  });

  it('begins a goal done to its end anew, held to the baselines it was, and goes on with one that is not', async () => {
    const t = setup();
    const perf = mkdtempSync(join(tmpdir(), 'appdyno-perf-'));
    const { serial } = t.device;
    let base: Parameters<typeof addToBaseline>[1];
    const measured = async (run: string, at: Date) => {
      const device = { serial, platform: 'ios' as const, model: 'M', os: '26', virtual: true };
      const made = recordsOf(
        {
          ...{ run, app: 'dev.again', scenario: 'launch', source: '', raw: '', tool: '' },
          ...{ device, build: 'release', load: { host: [1], hostCpus: 10 } },
          at: at.toISOString(),
        },
        [{ kind: 'launch.worst_cold_ms', unit: 'ms', samples: [800, 801, 802, 803, 804] }],
      );
      await saveRun(t.measurements, made);
      return made;
    };
    for (const day of ['01', '02', '03']) {
      const made = await measured(`r${day}`, new Date(`2026-11-${day}T10:00:00Z`));
      const deviceClass = made[0]?.deviceClass ?? '';
      base = addToBaseline({ app: 'dev.again', scenario: 'launch', deviceClass }, base, made);
    }
    if (base) await saveBaseline(perf, base);
    const want = { path: 'check_slowdown' as const, app: 'dev.again', measure: 'launch' };
    // as an agent's server opened it, with the baselines of its project
    await openPath(serial, { ...want, dir: join(perf, 'first'), perf });
    await t.ask({ do: 'open', ...want });
    expect(pathOn(serial)?.dir).toBe(join(perf, 'first'));
    notePath(serial, 'install');
    await new Promise((done) => setTimeout(done, 5));
    await measured('new', new Date());
    notePath(serial, 'verdict', { result: 'CLEAR' });
    await t.ask({ do: 'state' });
    // finding why is asked of a slower build alone: a goal is done without it
    expect(t.ticks()).toEqual({
      ...{ what: true, before: true, 'measure-before': true, install: true },
      ...{ 'measure-after': true, verdict: true, why: false },
    });
    await t.ask({ do: 'open', ...want });
    expect(pathOn(serial)?.steps).toEqual({});
    expect(pathOn(serial)?.perf).toBe(perf);
    expect(pathOn(serial)?.dir).not.toBe(join(perf, 'first'));
    expect(t.ticks()).toMatchObject({ 'measure-before': true, install: false, verdict: false });
    expect(t.told.at(-1)?.other).toBeUndefined();
    closePath(serial);
  });

  it('does a step one at a time on a device, saying which is under way, and says why one failed', async () => {
    const t = setup();
    await t.paths.watch(t.device.serial);
    await t.ask({ do: 'open', path: 'reproduce_bug', app: 'dev.app' });
    const dir = String(t.told.at(-1)?.view?.dir);
    let go: (() => void) | undefined;
    const gate = new Promise<void>((done) => (go = done));
    t.window.answer = async () => {
      await gate;
      return { ok: true, text: 'flight recorder on' };
    };
    // two clicks at once: the second finds the first under way
    const keeping = t.ask({ do: 'step', step: 'keep' });
    await expect(t.ask({ do: 'step', step: 'keep' })).rejects.toThrow('keep is under way');
    await new Promise((r) => setImmediate(r));
    expect(t.told.at(-1)?.view?.doing).toBe('keep');
    await expect(t.ask({ do: 'step', step: 'happened' })).rejects.toThrow(
      `keep is under way on ${t.device.serial}`,
    );
    go?.();
    await keeping;
    expect(t.told.at(-1)?.view?.doing).toBeUndefined();
    expect(t.window.calls.map((c) => [c.op, c.args])).toEqual([
      ['record_session', { kind: 'flight', action: 'start', dir }],
      ['capture_network', { action: 'paths' }],
    ]);
    t.window.answer = () => Promise.resolve({ ok: false, text: 'no app', hint: 'choose one' });
    await expect(t.ask({ do: 'step', step: 'happened' })).rejects.toThrow('no app: choose one');
    expect(t.told.at(-1)?.view?.doing).toBeUndefined();
    // what its steps began in the window ends as it closes
    await t.ask({ do: 'close' });
    expect(t.window.calls.at(-1)?.op).toBe('end');
  });

  it("records by the Flows pane's own Record, and saves by it while it records", async () => {
    const t = setup();
    // a goal whose flight recorder the window never turned on asks the window nothing as it closes
    await t.ask({ do: 'open', path: 'reproduce_bug', app: 'dev.app' });
    await t.ask({ do: 'close' });
    expect(t.window.calls).toEqual([]);
    await t.ask({ do: 'open', path: 'reproduce_bug', app: 'dev.app' });
    const dir = String(pathOn(t.device.serial)?.dir);
    await t.ask({ do: 'step', step: 'record' });
    t.window.recording = true;
    await t.ask({ do: 'step', step: 'record' });
    await t.ask({ do: 'step', step: 'save' });
    expect(t.window.records).toBe(2);
    t.window.recording = false;
    // a recording that ran elsewhere and stopped is saved into the goal's folder, as an agent's would be
    await t.ask({ do: 'step', step: 'save' });
    expect(t.window.calls.map((c) => [c.op, c.args])).toEqual([
      ['run_flow', { action: 'record' }],
      ['run_flow', { action: 'stop', file: join(dir, 'repro.flow') }],
    ]);
    closePath(t.device.serial);
  });

  it("opens on the app in front, where it is a person's own: the window knows its name alone", async () => {
    // the window sent the app's name as its id, and no goal opened
    for (const [own, app] of [
      [['dev.app'], 'dev.app'],
      [[], undefined],
    ] as const) {
      const t = setup();
      t.device.apps = {
        listApps: () => Promise.resolve(own.map((id) => ({ id }))),
      } as unknown as FakeDevice['apps'];
      await t.ask({ do: 'open', path: 'reproduce_bug' });
      expect(pathOn(t.device.serial)?.app).toBe(app);
      closePath(t.device.serial);
    }
  });

  it("takes the app in front for a goal opened with none, where it is a person's own", async () => {
    const t = setup();
    await t.ask({ do: 'open', path: 'reproduce_bug' });
    t.window.front = 'dev.front';
    await t.ask({ do: 'step', step: 'start' });
    expect(t.window.calls).toEqual([
      { op: 'launch_app', args: { app: 'dev.front', restart: true }, app: 'dev.front' },
    ]);
    expect(pathOn(t.device.serial)?.app).toBe('dev.front');
    closePath(t.device.serial);
  });

  it("keeps a person's word and the verdict's answer, and hands the command as CI runs it", async () => {
    const t = setup();
    await t.paths.watch(t.device.serial);
    const repo = mkdtempSync(join(tmpdir(), 'appdyno-repo-'));
    mkdirSync(join(repo, '.git'));
    await t.ask({ do: 'open', path: 'make_regression_test', flow: join(repo, 'flows/pay.flow') });
    const ci = t.told.at(-1)?.view?.steps.find((st) => st.id === 'ci');
    expect(ci).toMatchObject({
      act: 'Copy',
      command: 'appdyno test flows --retries 1 --fail-on-flaky',
      done: false,
    });
    await t.ask({ do: 'step', step: 'ci' });
    expect(t.ticks().ci).toBe(true);
    expect(t.window.calls).toEqual([]);
    await expect(t.ask({ do: 'step', step: 'place' })).rejects.toThrow('no step place');
    closePath(t.device.serial);
    await t.ask({ do: 'open', path: 'check_slowdown', measure: 'launch', app: 'dev.app' });
    t.window.answer = () =>
      Promise.resolve({ ok: true, text: 'REGRESSION: launch 300 ms slower\nthe rest' });
    await t.ask({ do: 'step', step: 'verdict' });
    expect(pathOn(t.device.serial)?.steps.verdict?.result).toBe('REGRESSION: launch 300 ms slower');
    await t.ask({ do: 'step', step: 'why' });
    // the goal's app alone: another app's runs of the scenario are no part of its verdict
    expect(t.window.calls.slice(-2).map((c) => c.args)).toEqual([
      { action: 'compare', scenario: 'launch', app: 'dev.app' },
      { action: 'why', scenario: 'launch', app: 'dev.app' },
    ]);
    closePath(t.device.serial);
  });

  it('says a step the person said no to in the middle stopped there, and one refused first did nothing', async () => {
    const t = setup();
    await t.ask({ do: 'open', path: 'make_regression_test', flow: 'flows/a.flow', app: 'dev.app' });
    const refused = { ok: false, text: NOT_ALLOWED, no: true as const };
    // the first run allowed and done, the second's question unanswered: the first run's work stands
    let runs = 0;
    t.window.answer = () => Promise.resolve(runs++ === 0 ? { ok: true, text: 'PASS' } : refused);
    await expect(t.ask({ do: 'step', step: 'twice' })).rejects.toThrow(STOPPED);
    expect(runs).toBe(2);
    t.window.answer = () => Promise.resolve(refused);
    await expect(t.ask({ do: 'step', step: 'twice' })).rejects.toThrow(NOT_ALLOWED);
    // a refusal of the op's own after a run is said as it is
    runs = 0;
    t.window.answer = () =>
      Promise.resolve(runs++ === 0 ? { ok: true, text: 'PASS' } : { ok: false, text: 'no flow' });
    await expect(t.ask({ do: 'step', step: 'twice' })).rejects.toThrow(/^no flow$/);
    closePath(t.device.serial);
  });

  it('does every step that has a button, on each goal', async () => {
    const t = setup();
    const asked = {
      make_regression_test: { flow: 'flows/a.flow' },
      check_slowdown: { measure: 'launch' },
    };
    for (const p of paths) {
      await t.ask({ do: 'open', path: p.id, app: 'dev.app', ...asked[p.id as keyof typeof asked] });
      for (const st of p.steps.filter((x) => x.act)) await t.ask({ do: 'step', step: st.id });
      closePath(t.device.serial);
    }
    expect(t.window.calls.length).toBeGreaterThan(5);
  });
});
