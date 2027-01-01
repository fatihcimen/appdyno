import type { DeviceProvider, PathTold } from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { hubPaths } from '../src/hub-paths.js';
import type { PathCall } from '../src/path-checks.js';
import type { PathWindow, PutBuild, Run } from '../src/path-run.js';
import { nextSerial } from './window-setup.js';

/** A device with the goals of the hub's window over it, and the device's own window as a step's button reaches it. */
export function goalSetup() {
  const device = new FakeDevice(nextSerial());
  device.pid = '100';
  device.appPid = device.fakePid;
  /**
   * The connections to the device's one agent left open: an Android names its apps by it, and holds its UI automation for
   * as long as one is.
   */
  const agent = { reads: 0, open: 0 };
  const opened = () => {
    let connected = false;
    const listApps = async (all: boolean) => {
      agent.reads++;
      agent.open += connected ? 0 : 1;
      connected = true;
      return device.apps.listApps(all);
    };
    const close = () => {
      agent.open -= connected ? 1 : 0;
      connected = false;
    };
    const apps = new Proxy(device.apps, {
      get: (of, name) => (name === 'listApps' ? listApps : (Reflect.get(of, name, of) as unknown)),
    });
    return new Proxy(device, {
      get: (of, name) =>
        name === 'apps' ? apps : name === 'close' ? close : (Reflect.get(of, name, of) as unknown),
    });
  };
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
    handles: () => true,
    open: opened,
  };
  const ctx = new ServerContext(DEFAULT_POLICY, [provider]);
  const told: PathTold[] = [];
  /** The device's window, as a step's button reaches it: each call it was asked for, and what it answers. */
  const window = {
    calls: [] as { op: string; args: Record<string, unknown>; app?: string }[],
    answer: (_op: string): Promise<{ ok: boolean; text: string; hint?: string; no?: true }> =>
      Promise.resolve({ ok: true, text: 'done' }),
    records: 0,
    /** What its Record comes to, once pressed. */
    onRecord: (): Promise<void> => Promise.resolve(),
    recording: false,
    /** It is up: a device chosen a moment ago has none yet. */
    stands: true,
    front: undefined as string | undefined,
    /** The measures its steps asked for, a list at a time, each told how far it is, and what each comes to. */
    measures: [] as { calls: PathCall[]; app?: string }[],
    onMeasure: (_calls: PathCall[], _at: (run: Run) => void): ReturnType<PathWindow['measure']> =>
      Promise.resolve({}),
    /** The builds a comparison installed, and what each comes to. */
    installs: [] as string[],
    onInstall: (_file: string): Promise<PutBuild> => Promise.resolve({ ok: true, text: 'done' }),
    /** Its person's Stop of a measure. */
    onStop: (): void => undefined,
    end: (): Promise<void> => Promise.resolve(),
  };
  const reach: PathWindow = {
    call: (op, args, app) => {
      window.calls.push({ op, args, ...(app && { app }) });
      return window.answer(op);
    },
    measure: (calls, app, at) => {
      window.measures.push({ calls, ...(app && { app }) });
      return window.onMeasure(calls, at);
    },
    stop: () => window.onStop(),
    install: (file) => {
      window.installs.push(file);
      return window.onInstall(file);
    },
    record: () => {
      window.records++;
      return window.onRecord();
    },
    recording: () => window.recording,
    front: () => Promise.resolve(window.front),
    end: () => {
      window.calls.push({ op: 'end', args: {} });
      return window.end();
    },
  };
  const paths = hubPaths(
    ctx,
    (m) => told.push(m),
    (serial) => (serial === device.serial && window.stands ? reach : undefined),
  );
  const ask = (m: Omit<Parameters<typeof paths.ask>[0], 'action' | 'serial'>) =>
    paths.ask({ action: 'path', serial: device.serial, ...m });
  const ticks = () =>
    Object.fromEntries((told.at(-1)?.view?.steps ?? []).map((st) => [st.id, st.done]));
  return {
    device,
    agent,
    paths,
    told,
    ask,
    ticks,
    window,
    measurements: ctx.measurementsDir,
    perf: ctx.perfDir,
  };
}
