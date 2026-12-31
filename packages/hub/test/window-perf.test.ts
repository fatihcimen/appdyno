import { describe, expect, it, vi } from 'vitest';
import { callSignal, cancelled, type Device } from '@appdyno/core';
import type { WindowParts } from '../src/controls.js';
import type { MeasureWords, WindowMeasures } from '../src/measures.js';
import { VIRTUAL_CAUTION, type PastMeasure } from '../src/history.js';
import { windowPerf } from '../src/window-perf.js';

describe("the Performance pane's app", () => {
  it('follows the app its measures read with that second, before its look every 5 s', async () => {
    // the look never comes here, and a wait on vi.waitFor would move it on: only a reading can tell
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      let front = 'dev.app';
      const told: { op: string; app?: string; notYours?: string }[] = [];
      const device = {
        serial: 'emulator-5554',
        foreground: () => Promise.resolve(front),
        // the numbers are not what this is about: each read says it has none
        measure: new Proxy(
          { slowReads: [] },
          {
            get: (t, k) =>
              k === 'slowReads' ? t.slowReads : () => Promise.reject(new Error('none')),
          },
        ),
        apps: {
          listApps: () =>
            Promise.resolve([
              { id: 'dev.app', name: 'App' },
              { id: 'dev.other', name: 'Other' },
            ]),
        },
      } as unknown as Device;
      const parts = {
        device,
        hardware: undefined,
        session: () => ({
          tell: (m: { op: string; app?: string; notYours?: string }) => told.push(m),
        }),
        ready: () => Promise.resolve(),
        note: () => undefined,
      } as unknown as WindowParts;
      const perf = windowPerf(parts, {
        history: () => Promise.resolve([]),
      } as unknown as WindowMeasures);
      const named = () => told.filter((m) => m.op === 'results').at(-1)?.app;
      const until = async (app: string) => {
        for (let i = 0; i < 60 && named() !== app; i++) await new Promise((r) => setTimeout(r, 50));
      };
      await perf.want(true);
      await until('App');
      expect(named()).toBe('App');
      front = 'dev.other';
      await until('Other');
      expect(named()).toBe('Other');
      expect(told.filter((m) => m.op === 'results').every((m) => !m.notYours)).toBe(true);
      // the home screen in front: no app of the person's, its id said so that its numbers read as no app's of theirs
      front = 'com.apple.springboard';
      for (let i = 0; i < 60 && named() !== undefined; i++)
        await new Promise((r) => setTimeout(r, 50));
      expect(told.filter((m) => m.op === 'results').at(-1)).toMatchObject({
        notYours: 'com.apple.springboard',
      });
      await perf.want(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('tells a measure the Mac kept by when its run was, though an emulator gives each run the same caution', async () => {
    const run = (at: number): PastMeasure => ({
      ok: true,
      title: 'Cold launch',
      value: '400 ms',
      detail: '',
      at,
      why: VIRTUAL_CAUTION,
      flagged: false,
    });
    let runs = [run(1)];
    const told: { op: string; kept?: boolean }[] = [];
    const parts = {
      device: { serial: 'emulator-5554', apps: { listApps: () => Promise.resolve([]) } },
      hardware: undefined,
      session: () => ({ tell: (m: { op: string }) => told.push(m) }),
      ready: () => Promise.resolve(),
      note: () => undefined,
      frontApp: () => Promise.resolve({ app: 'dev.app', mine: true }),
    } as unknown as WindowParts;
    const perf = windowPerf(parts, {
      history: () => Promise.resolve(runs),
    } as unknown as WindowMeasures);
    await perf.measure(() => {
      runs = [run(2), ...runs];
      return Promise.resolve({ title: 'Cold launch', value: '410 ms' } as never);
    });
    // kept: the line the Mac keeps stands in for this one, where both stood one over the other
    expect(told.find((m) => m.op === 'measured')).toMatchObject({ kept: true });
  });
});

describe("a measure the pane's Stop ends", () => {
  const STOPPED = { op: 'measured', title: 'Measure stopped', detail: '', stopped: true };

  /** A window on dev.app, whose agent starts when `ready` says, and what it tells and launches. */
  const pane = (ready = Promise.resolve()) => {
    const told: Record<string, unknown>[] = [];
    let front: string | undefined = 'dev.app';
    const launch = vi.fn((app: string) => {
      front = app;
      return Promise.resolve();
    });
    const parts = {
      device: {
        serial: 'emulator-5554',
        foreground: () => Promise.resolve(front),
        launch,
        apps: { listApps: () => Promise.resolve([]) },
      },
      hardware: undefined,
      session: () => ({ tell: (m: Record<string, unknown>) => told.push(m) }),
      ready: vi.fn(() => ready),
      note: () => undefined,
      frontApp: () => Promise.resolve({ app: 'dev.app', mine: true }),
    } as unknown as WindowParts;
    const perf = windowPerf(parts, {
      history: () => Promise.resolve([]),
    } as unknown as WindowMeasures);
    // a launch's runs close the app, and go on until a call to the device is refused, as a cancelled one is
    const runs = () =>
      new Promise<never>((_, refused) => {
        front = undefined;
        callSignal()?.addEventListener('abort', () => refused(cancelled('the launches')));
      });
    return { told, launch, perf, runs, parts, front: () => front };
  };

  it('ends it at its next call, says it stopped, measured nothing, and puts the app it closed in front again', async () => {
    const { told, launch, perf, runs, front } = pane();
    const measuring = perf.measure(runs);
    await vi.waitFor(() => expect(front()).toBeUndefined());
    perf.stop();
    await measuring;
    expect(told.filter((m) => m.op === 'measured')).toEqual([STOPPED]);
    expect(launch).toHaveBeenCalledWith('dev.app');
    expect(perf.measuring()).toBe(false);
  });

  it('measures nothing where it came while the device agent started, and leaves the app as it was', async () => {
    let started: () => void = () => undefined;
    const { told, launch, perf, parts } = pane(new Promise<void>((done) => (started = done)));
    const work = vi.fn();
    const measuring = perf.measure(work);
    await vi.waitFor(() => expect(parts.ready).toHaveBeenCalled());
    perf.stop();
    started();
    await measuring;
    expect(work).not.toHaveBeenCalled();
    expect(told.filter((m) => m.op === 'measured')).toEqual([STOPPED]);
    expect(launch).not.toHaveBeenCalled();
  });

  it('says nothing of one that went on to its end past the Stop, as a last run takes no Stop', async () => {
    const { told, perf } = pane();
    let began = false;
    let finish: (said: MeasureWords) => void = () => undefined;
    const measuring = perf.measure(() => {
      began = true;
      return new Promise<MeasureWords>((done) => (finish = done));
    });
    await vi.waitFor(() => expect(began).toBe(true));
    perf.stop();
    finish({ title: 'Cold launch', value: '410 ms' } as MeasureWords);
    await measuring;
    expect(told.filter((m) => m.op === 'measured')).toEqual([STOPPED]);
  });

  it('says a failure with no Stop as one, and a Stop with no measure under way does nothing', async () => {
    const { told, launch, perf } = pane();
    perf.stop();
    await perf.measure(() => Promise.reject(new Error('the app crashed')));
    expect(told.filter((m) => m.op === 'measured')).toEqual([
      { op: 'measured', title: 'No measure', detail: 'the app crashed' },
    ]);
    expect(launch).not.toHaveBeenCalled();
  });
});

describe("a goal's step that measures", () => {
  const paneOf = (work: () => Promise<unknown>, ready = Promise.resolve()) => {
    const told: Record<string, unknown>[] = [];
    const parts = {
      device: {
        serial: 'emulator-5554',
        foreground: () => Promise.resolve('dev.app'),
        launch: () => Promise.resolve(),
        apps: { listApps: () => Promise.resolve([{ id: 'dev.app', name: 'App' }]) },
      },
      hardware: undefined,
      session: () => ({ tell: (m: Record<string, unknown>) => told.push(m) }),
      ready: () => ready,
      note: () => undefined,
    } as unknown as WindowParts;
    const perf = windowPerf(parts, {
      history: () => Promise.resolve([]),
      goal: work,
    } as unknown as WindowMeasures);
    const said = () => told.filter((m) => m.op === 'measured');
    return { perf, told, said, step: () => perf.goal([], 'dev.app', () => undefined) };
  };

  it('has the device to itself, and the pane shows what it kept with the runs it lists', async () => {
    const seen: boolean[] = [];
    const t = paneOf(() => {
      seen.push(t.perf.measuring());
      return Promise.resolve({});
    });
    expect(await t.step()).toEqual({});
    expect(seen).toEqual([true]);
    expect(t.perf.measuring()).toBe(false);
    expect(t.told.map((m) => m.op)).toEqual(['measuring', 'measured', 'results']);
    expect(t.said()[0]).toMatchObject({ ok: true, kept: true });
  });

  it('gives a refusal back to the goal, and the pane says it too', async () => {
    const t = paneOf(() => Promise.reject(new Error('the device went')));
    await expect(t.step()).rejects.toThrow('the device went');
    expect(t.said()).toEqual([{ op: 'measured', title: 'No measure', detail: 'the device went' }]);
    expect(t.perf.measuring()).toBe(false);
  });

  it("is refused while the pane measures, and ended by the pane's Stop", async () => {
    const t = paneOf(
      () =>
        new Promise((_, refused) => {
          callSignal()?.addEventListener('abort', () => refused(cancelled('the launches')));
        }),
    );
    const first = t.step();
    await expect(t.step()).rejects.toThrow('A measure is running');
    t.perf.stop();
    expect(await first).toBeUndefined();
    expect(t.said()).toEqual([
      { op: 'measured', title: 'Measure stopped', detail: '', stopped: true },
    ]);
  });
});
