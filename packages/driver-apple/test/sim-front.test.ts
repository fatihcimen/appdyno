import { describe, expect, it, vi } from 'vitest';
import { inCall, TIMEOUTS, TRANSITION_MS } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { IosSimulatorDevice } from '../src/index.js';
import { IosDevice } from '../src/device.js';
import { Simctl } from '../src/simctl.js';
import { SimulatorApps } from '../src/simulator-manage.js';

const UDID = 'C8F701E7-9A02-4465-AC91-F4C85FBA788D';

/** The runtime's own apps, which every simulator of that runtime runs from. */
const RUNTIME =
  '/private/var/run/mnt/iOS 27.2.simruntime/Contents/Resources/RuntimeRoot/Applications';

/** An app's folder on this Mac, as `simctl get_app_container` says it: the system's in the runtime's. */
const folder = (bundle: string) =>
  bundle.startsWith('com.apple.')
    ? `${RUNTIME}/${bundle}.app`
    : `/Users/me/Library/Developer/CoreSimulator/Devices/${UDID}/data/Containers/Bundle/Application/${bundle}/App.app`;

/** A simulator with this launchctl list, and this Mac with these processes, and these with their parents. */
class Listed extends Simctl {
  constructor(
    private readonly listing: string,
    private readonly ps = '',
    private readonly parents = '',
  ) {
    super({});
  }
  override exec = (args: string[]) =>
    Promise.resolve(args[0] === 'get_app_container' ? `${folder(args[2] ?? '')}\n` : this.listing);
  override processes = (parents = false) => Promise.resolve(parents ? this.parents : this.ps);
}

const LISTING = [
  'PID\tStatus\tLabel',
  '5352\t0\tcom.apple.SpringBoard',
  '-\t0\tUIKitApplication:dev.app[a971][rb-legacy]',
  '29658\t0\tUIKitApplication:dev.app[b202][rb-legacy]',
  '-\t0\tUIKitApplication:com.apple.Preferences[c303][rb-legacy]',
  '7712\t0\tUIKitApplication:com.apple.Preferences[d404][rb-legacy]',
].join('\n');

// another simulator of the same runtime has Settings up, from the same folder
const RUNNING = [
  '  412 Ss   /sbin/launchd',
  `29658 Ss   ${folder('dev.app')}/App`,
  `  999 Ss   ${folder('com.apple.Preferences')}/Preferences`,
  ` 7712 Ss   ${folder('com.apple.Preferences')}/Preferences`,
].join('\n');

describe('a running app on a simulator', () => {
  it("is found among this Mac's processes by the folder it is installed in", async () => {
    expect(await new Listed(LISTING, RUNNING).pid(UDID, 'dev.app')).toBe(29658);
  });

  it("is asked of the simulator when it is the system's and the Mac's list has no launchd_sim of it", async () => {
    expect(await new Listed(LISTING, RUNNING).pid(UDID, 'com.apple.Preferences')).toBe(7712);
  });

  it("is found as a child of this simulator's launchd_sim when it is the system's, with no look into the simulator", async () => {
    const parents = [
      '  300     1 S    launchd_sim /Users/me/Library/Developer/CoreSimulator/Devices/FAC55233-3F44-498D-A3A6-9EE0DE3EAFFF/data/var/run/launchd_bootstrap.plist',
      `  301     1 S    launchd_sim /Users/me/Library/Developer/CoreSimulator/Devices/${UDID}/data/var/run/launchd_bootstrap.plist`,
      `  999   300 Ss   ${folder('com.apple.Preferences')}/Preferences`,
      ` 7712   301 Ss   ${folder('com.apple.Preferences')}/Preferences`,
      ` 7713   301 Ss   ${folder('com.apple.Preferences')}/PlugIns/Widget.appex/Widget`,
    ].join('\n');
    // launchctl would say another pid: it is not asked
    const listed = new Listed(LISTING.replace('7712', '1'), '', parents);
    expect(await listed.pid(UDID, 'com.apple.Preferences')).toBe(7712);
    await expect(listed.pid(UDID, 'com.apple.Maps')).rejects.toThrow(
      'com.apple.Maps is not running',
    );
    // one the list does not show, as from a folder it names otherwise, is asked of the simulator
    const missing = parents.split('\n').slice(0, 2).join('\n');
    expect(await new Listed(LISTING, '', missing).pid(UDID, 'com.apple.Preferences')).toBe(7712);
  });

  it('includes the home screen, which is a service with a label of its own', async () => {
    expect(await new Listed(LISTING).pid(UDID, 'com.apple.springboard')).toBe(5352);
  });

  it('says what is not running, by name', async () => {
    await expect(new Listed(LISTING, RUNNING).pid(UDID, 'dev.other')).rejects.toThrow(
      'dev.other is not running',
    );
  });
});

/** What a simulator's launchctl said with Settings up, and at once after `simctl terminate` of it: its line goes. */
const SETTINGS_UP = [
  'PID\tStatus\tLabel',
  '-\t0\tcom.apple.progressd',
  '60574\t0\tcom.apple.SpringBoard',
  '-\t0\tcom.apple.merchantd',
  '21254\t0\tUIKitApplication:com.apple.Preferences[5f2f][rb-legacy]',
  '-\t0\tcom.apple.webkit.adattributiond',
].join('\n');
const SETTINGS_STOPPED = [
  'PID\tStatus\tLabel',
  '-\t0\tcom.apple.progressd',
  '60574\t0\tcom.apple.SpringBoard',
  '-\t0\tcom.apple.merchantd',
  '-\t0\tcom.apple.webkit.adattributiond',
].join('\n');
/** The fixture's line in ps while it runs, in this test's folder; at once after a terminate it has none. */
const FIXTURE_UP = `23561 Ss   ${folder('dev.appdyno.fixture')}/Fixture`;

describe('an app just stopped on a simulator', () => {
  const apps = (listing: string, running = '') =>
    new SimulatorApps(new Listed(listing, running), UDID);

  it('is stopped once launchctl no longer lists it, which is at once', async () => {
    expect(await apps(SETTINGS_UP).appState('com.apple.Preferences')).toBe('running');
    expect(await apps(SETTINGS_STOPPED).appState('com.apple.Preferences')).toBe('stopped');
  });

  it('is stopped while launchctl lists it with no pid, as it does a job that is not running', async () => {
    const left = SETTINGS_UP.replace('21254\t', '-\t');
    expect(await apps(left).appState('com.apple.Preferences')).toBe('stopped');
  });

  it('is not installed where simctl finds no folder of it, and not known where its look ran out of time', async () => {
    const lookup = (e: DeviceError) =>
      new SimulatorApps(
        Object.assign(new Listed(''), { exec: () => Promise.reject(e) }),
        UDID,
      ).appState('dev.app');
    // what simctl says of an app that is not installed
    const none = new DeviceError(
      'INTERNAL',
      'simctl get_app_container: The operation couldn’t be completed. No such file or directory No such file or directory',
    );
    expect(await lookup(none)).toBe('not_installed');
    const slow = new DeviceError('TIMEOUT', 'simctl get_app_container took over 60000 ms');
    await expect(lookup(slow)).rejects.toBe(slow);
  });

  it("is stopped once its process is gone from this Mac's", async () => {
    expect(await apps('', FIXTURE_UP).appState('dev.appdyno.fixture')).toBe('running');
    expect(await apps('').appState('dev.appdyno.fixture')).toBe('stopped');
  });

  /** The runner up with the fixture named to it, still naming it, and the helper seeing the home screen. */
  const behind = (running: string) => {
    const direct = { front: () => Promise.resolve('com.apple.springboard'), close: vi.fn() };
    const device = new IosSimulatorDevice(UDID, new Listed('', running), direct as never);
    Object.defineProperty(device, 'runnerUp', { value: true });
    const call = () => Promise.resolve({ result: { pkg: 'dev.appdyno.fixture' } });
    Object.assign(device, { targetApp: 'dev.appdyno.fixture', rpc: { closed: false, call } });
    return device;
  };

  it('is not in front, though the runner names it a moment longer', async () => {
    expect(await behind('').foreground()).toBe('com.apple.springboard');
  });

  it('is in front under an alert while its process runs', async () => {
    expect(await behind(FIXTURE_UP).foreground()).toBe('dev.appdyno.fixture');
  });

  describe('with no helper that answers', () => {
    /** The runner up and naming the fixture this many times more, then the home screen. */
    const alone = (times: number) => {
      const device = behind('');
      const pkg = () => (times-- > 0 ? 'dev.appdyno.fixture' : 'com.apple.springboard');
      const call = vi.fn(() => Promise.resolve({ result: { pkg: pkg() } }));
      const direct = { front: () => Promise.resolve(undefined), close: vi.fn() };
      Object.assign(device, { direct, rpc: { closed: false, call } });
      return { device, call };
    };

    it('leaves the home screen in front, once the runner names it no more', async () => {
      const { device, call } = alone(2);
      expect(await device.foreground()).toBe('com.apple.springboard');
      expect(call).toHaveBeenCalledTimes(3);
    });

    it('is not waited for longer than 5 s, and nothing is then said to be in front', async () => {
      vi.useFakeTimers();
      try {
        const front = alone(Infinity).device.foreground();
        const early = vi.fn();
        void front.then(early);
        await vi.advanceTimersByTimeAsync(4_900);
        expect(early).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(200);
        expect(await front).toBeUndefined();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

describe('an app just opened on a simulator', () => {
  /** The helper's read of an app that has grown to the screen. */
  const grownRead = () => Promise.resolve({ tree: { nodes: [] } });
  /** When the next touch may go: the app opening takes none, whoever saw it come to the front. */
  const touchFrom = async (reads: boolean) => {
    const direct = {
      reads,
      front: () => Promise.resolve('dev.app'),
      read: grownRead,
      close: vi.fn(),
    };
    const device = new IosSimulatorDevice(UDID, new Listed(''), direct as never);
    const before = Date.now();
    await (device as unknown as { untilFront: (b: string) => Promise<void> }).untilFront('dev.app');
    return (device as unknown as { acts: { transitionEnds: number } }).acts.transitionEnds - before;
  };

  it('takes no touch while it opens, as the helper or the runner saw it come to the front', async () => {
    expect(await touchFrom(true)).toBeGreaterThanOrEqual(TRANSITION_MS);
    expect(await touchFrom(false)).toBeGreaterThanOrEqual(TRANSITION_MS);
  });

  it('started afresh is waited for in front by the helper, so that no read goes to a runner meanwhile', async () => {
    const fronts = ['com.apple.springboard', 'com.apple.springboard', 'dev.app'];
    const front = vi.fn(() => Promise.resolve(fronts.shift() ?? 'dev.app'));
    const direct = { reads: true, front, read: grownRead, close: vi.fn() };
    const simctl = Object.assign(new Listed(''), { restart: vi.fn(() => Promise.resolve()) });
    const device = new IosSimulatorDevice(UDID, simctl, direct as never);
    const callNow = vi.fn(() => Promise.reject(new Error('the runner is starting')));
    Object.assign(device, { callNow });
    await device.apps.launchWith('dev.app', {});
    expect(front).toHaveBeenCalledTimes(3);
    expect(callNow).not.toHaveBeenCalled();
  });

  it('started afresh under a system alert is left to the runner at once, as no wait brings it in front', async () => {
    // the home screen stays in front under an alert over the app: 3 s and a look at the runner, before
    const front = () => Promise.resolve('com.apple.springboard');
    const prompt = { words: ['Allow “App” to use your location?'], buttons: [] };
    const read = vi.fn(() => Promise.resolve({ refused: 'not-foreground', prompt }));
    const direct = { reads: true, front, read, close: vi.fn() };
    const simctl = Object.assign(new Listed(''), { restart: vi.fn(() => Promise.resolve()) });
    const device = new IosSimulatorDevice(UDID, simctl, direct as never);
    const callNow = vi.fn(() => Promise.reject(new Error('the runner is starting')));
    Object.assign(device, { callNow });
    const began = Date.now();
    await device.apps.launchWith('dev.app', {});
    expect(Date.now() - began).toBeLessThan(2_000);
    expect(read).toHaveBeenCalledWith('com.apple.springboard');
    expect(callNow).not.toHaveBeenCalled();
  });

  it('is not waited for by the runner once the home screen stays and its process is gone', async () => {
    vi.useFakeTimers();
    const runner = vi.spyOn(
      IosDevice.prototype as unknown as { untilFront: (b: string) => Promise<void> },
      'untilFront',
    );
    try {
      const front = () => Promise.resolve('com.apple.springboard');
      const direct = { reads: true, front, close: vi.fn() };
      const device = new IosSimulatorDevice(UDID, new Listed(''), direct as never);
      const opened = (device as unknown as { untilFront: (b: string) => Promise<void> }).untilFront(
        'dev.app',
      );
      await vi.advanceTimersByTimeAsync(30_000);
      await opened;
      expect(runner).not.toHaveBeenCalled();
    } finally {
      runner.mockRestore();
      vi.useRealTimers();
    }
  });

  /** A launch by a runner that reads, or by the helper: each call to the runner, with the time it was given. */
  const launchedBy = async (reads: boolean) => {
    const asked: [string, number][] = [];
    const call = (method: string, _: unknown, o: { timeoutMs: number }) => {
      asked.push([method, o.timeoutMs]);
      const tree = { windows: [], nodes: [], truncated: false, elapsedMs: 1, hash: 'h' };
      return Promise.resolve({
        result:
          method === 'tree.get' ? tree : method === 'app.foreground' ? { pkg: 'dev.app' } : {},
      });
    };
    const direct = {
      reads,
      front: () => Promise.resolve('dev.app'),
      read: grownRead,
      close: vi.fn(),
    };
    const simctl = Object.assign(new Listed(LISTING, RUNNING), { launch: () => Promise.resolve() });
    const device = new IosSimulatorDevice(UDID, simctl, direct as never);
    Object.defineProperty(device, 'runnerUp', { value: true });
    Object.assign(device, { rpc: { closed: false, call } });
    await device.launch('dev.app');
    return asked;
  };

  it("is read once by a runner that reads before its launch returns, by a launch's time, not a read's", async () => {
    // its start loads its accessibility before the runner can read it: 15 s to over 30 s on a GitHub runner
    expect((await launchedBy(false)).filter(([m]) => m === 'tree.get')).toEqual([
      ['tree.get', TIMEOUTS.app],
    ]);
    // the helper reads it: no runner waits on it
    expect((await launchedBy(true)).map(([m]) => m)).not.toContain('tree.get');
  });
});

describe('an app stopped on a simulator', () => {
  it('is stopped though the runner, just come up, does not answer a look at the front', async () => {
    const direct = { front: () => Promise.resolve(undefined), close: vi.fn() };
    const device = new IosSimulatorDevice(UDID, new Listed(''), direct as never);
    Object.defineProperty(device, 'runnerUp', { value: true });
    const call = () =>
      Promise.reject(new DeviceError('TIMEOUT', 'app.foreground did not answer within 15000 ms'));
    Object.assign(device, { targetApp: 'dev.app', rpc: { closed: false, call } });
    await expect(device.terminate('dev.app')).resolves.toBeUndefined();
  });
});

describe('what is in front of a simulator with no runner', () => {
  const withFront = (front: string | undefined) => {
    const read = vi.fn(() => Promise.resolve(front));
    const direct = { front: read, close: vi.fn() };
    const device = new IosSimulatorDevice(UDID, new Listed(''), direct as never);
    return device;
  };

  it('is what its read helper says, and needs no runner', async () => {
    expect(await withFront('dev.app').foreground()).toBe('dev.app');
  });

  it('is read with no app named, so that a first look at a simulator starts no runner', async () => {
    const tree = { windows: [], nodes: [], hash: 'h', truncated: false };
    const read = vi.fn(() => Promise.resolve({ busy: false, copies: false, tree }));
    const direct = { front: () => Promise.resolve('com.apple.springboard'), read, close: vi.fn() };
    const device = Object.assign(new IosSimulatorDevice(UDID, new Listed(''), direct as never), {
      keepDump: () => Promise.resolve(undefined),
    });
    await expect(device.tree()).resolves.toMatchObject({ hash: 'h' });
    expect(read).toHaveBeenCalledWith('com.apple.springboard');
  });

  it('is the home screen while the helper cannot say yet, as on a first boot', async () => {
    const tree = { windows: [], nodes: [], hash: 'h', truncated: false };
    const read = vi.fn(() => Promise.resolve({ busy: false, copies: false, tree }));
    const direct = { front: () => Promise.resolve(undefined), read, close: vi.fn() };
    const device = Object.assign(new IosSimulatorDevice(UDID, new Listed(''), direct as never), {
      keepDump: () => Promise.resolve(undefined),
    });
    await expect(device.tree()).resolves.toMatchObject({ hash: 'h' });
    expect(read).toHaveBeenCalledWith('com.apple.springboard');
  });

  it('waits out the seconds of a first boot with nothing in front, as a runner takes longer', async () => {
    const tree = { windows: [], nodes: [], hash: 'h', truncated: false };
    const read = vi
      .fn()
      .mockResolvedValueOnce({ refused: 'no-foreground' })
      .mockResolvedValue({ busy: false, copies: false, tree });
    const direct = { front: () => Promise.resolve(undefined), read, close: vi.fn() };
    const device = Object.assign(new IosSimulatorDevice(UDID, new Listed(''), direct as never), {
      keepDump: () => Promise.resolve(undefined),
    });
    await expect(device.tree()).resolves.toMatchObject({ hash: 'h' });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('goes to the runner where it is up, and a home screen read past a widget would say less', async () => {
    const mine = { windows: [], nodes: [], hash: 'helper', truncated: false };
    const runners = { windows: [], nodes: [], hash: 'runner', truncated: false };
    const read = vi.fn(() =>
      Promise.resolve({ busy: false, copies: false, partial: true, tree: mine }),
    );
    const checkRead = vi.fn(() => false);
    const direct = {
      front: () => Promise.resolve('com.apple.springboard'),
      read,
      checkRead,
      close: vi.fn(),
    };
    const device = new IosSimulatorDevice(UDID, new Listed(''), direct as never);
    Object.defineProperty(device, 'runnerUp', { value: true });
    Object.assign(device, {
      keepDump: () => Promise.resolve(undefined),
      callNow: () => Promise.resolve({ result: runners }),
    });
    await expect(device.tree()).resolves.toMatchObject({ hash: 'runner' });
    // it is no misread, of which three would turn the helper's reads off
    expect(checkRead).not.toHaveBeenCalled();
  });

  it('is nothing yet when the helper has no answer, and no refusal', async () => {
    await expect(withFront(undefined).foreground()).resolves.toBeUndefined();
  });

  it('is waited on by reads of the helper, not by the runner’s wait, where the helper reads', async () => {
    const waits = (reads: boolean) => {
      const device = new IosSimulatorDevice(UDID, new Listed(''), { reads } as never);
      Object.defineProperty(device, 'runnerUp', { value: true });
      const callNow = vi.fn(() => Promise.resolve({ result: { sig: 's' } }));
      Object.assign(device, { callNow });
      return { device, callNow };
    };
    const helper = waits(true);
    await expect(helper.device.waitChange(undefined, 0)).resolves.toBeUndefined();
    expect(helper.callNow).not.toHaveBeenCalled();
    const runner = waits(false);
    await expect(runner.device.waitChange(undefined, 0)).resolves.toMatchObject({ sig: 's' });
  });
});

describe('a runner up on a simulator with no app named', () => {
  /** An app opened by a link: the helper sees it in front, and the runner reads the home screen unless told. */
  const up = (front: string | undefined) => {
    const runners = { windows: [], nodes: [], hash: 'runner', truncated: false };
    const call = vi.fn((method: string, _params: unknown) =>
      Promise.resolve({
        result: method === 'app.foreground' ? { pkg: 'com.apple.springboard' } : runners,
      }),
    );
    const direct = {
      front: () => Promise.resolve(front),
      read: () => Promise.resolve({ refused: 'window-not-full-screen' }),
      close: vi.fn(),
    };
    const device = new IosSimulatorDevice(UDID, new Listed(''), direct as never);
    Object.defineProperty(device, 'runnerUp', { value: true });
    Object.assign(device, {
      rpc: { closed: false, call },
      keepDump: () => Promise.resolve(undefined),
    });
    return { device, call };
  };

  it('says the app the helper sees in front, and never the runner, which can only say the home screen', async () => {
    const { device, call } = up('dev.app');
    expect(await device.foreground()).toBe('dev.app');
    expect(await up(undefined).device.foreground()).toBeUndefined();
    expect(call).not.toHaveBeenCalled();
  });

  it("reads that app by the runner, told it once, and not the home screen's card of it", async () => {
    const { device, call } = up('dev.app');
    await device.tree();
    await device.tree();
    expect(call.mock.calls.map(([method, params]) => [method, params])).toEqual([
      ['app.target', { pkg: 'dev.app' }],
      ['tree.get', {}],
      ['tree.get', {}],
    ]);
  });
});

describe('a look for what stands over the app on a simulator', () => {
  const word = (d: string) => ({ c: 'StaticText', d });
  const tree = {
    windows: [{ pkg: 'com.apple.springboard' }],
    nodes: [word('Face ID'), { c: 'Button', d: 'Cancel' }],
    hash: 'h',
  };

  const device = async (answer: unknown) => {
    const read = vi.fn(() => Promise.resolve(answer));
    const direct = { front: () => Promise.resolve(undefined), read, close: vi.fn() };
    const d = new IosSimulatorDevice(UDID, new Listed(''), direct as never);
    const callNow = vi.fn(() => {
      return Promise.reject(new Error('a runner was asked for'));
    });
    Object.assign(d, { callNow, keepDump: () => Promise.resolve(undefined) });
    await d.target('dev.app');
    return { d, read, callNow };
  };

  it('needs no runner with the app in front, which the helper says at once', async () => {
    const { d, read, callNow } = await device({ refused: 'not-foreground', front: 'dev.app' });
    expect(await d.systemWords()).toEqual([]);
    expect(read).toHaveBeenCalledWith('com.apple.springboard');
    expect(callNow).not.toHaveBeenCalled();
  });

  it("reads a sheet from the home screen, which it puts in front, with a control's copies left to no runner", async () => {
    const { d, callNow } = await device({ busy: false, copies: true, tree });
    expect(await d.systemWords()).toEqual(['Face ID']);
    expect(callNow).not.toHaveBeenCalled();
  });

  it('asks a runner that is up where the helper has no say, as in landscape', async () => {
    const { d, callNow } = await device({ refused: 'landscape' });
    Object.defineProperty(d, 'runnerUp', { value: true });
    Object.assign(d, { rpc: { closed: false, call: () => Promise.resolve({ result: {} }) } });
    callNow.mockResolvedValue({ result: tree } as never);
    expect(await d.systemWords()).toEqual(['Face ID']);
  });

  it('starts none for it where the helper has no say, and says it could not look: no "nothing over it"', async () => {
    for (const refused of ['landscape', 'failed']) {
      const { d, callNow } = await device({ refused });
      await expect(d.systemTree()).rejects.toMatchObject({ code: 'AGENT_UNAVAILABLE' });
      expect(callNow).not.toHaveBeenCalled();
    }
  });
});

describe('a touch the input helper gave no answer for on a simulator', () => {
  it('is answered TIMEOUT, sent, and not made a second time by the runner', async () => {
    const lost = Object.assign(new DeviceError('TIMEOUT', 'no answer from the input helper'), {
      sent: true,
    });
    const direct = {
      reads: true,
      screenKnown: true,
      touchesEnded: 0,
      status: () => ({ input: 'ok', read: 'ok' }),
      arm: () => Promise.resolve(false),
      animationsOver: () => Promise.resolve(0),
      send: vi.fn(() => Promise.reject(lost)),
      close: vi.fn(),
    };
    const d = new IosSimulatorDevice(UDID, new Listed(''), direct as never);
    const runner = vi.fn(() => Promise.resolve({}));
    Object.assign(d, { actByRunner: runner });
    await expect(d.act({ kind: 'tap', x: 10, y: 10 })).rejects.toMatchObject({
      code: 'TIMEOUT',
      sent: true,
    });
    expect(direct.send).toHaveBeenCalledOnce();
    expect(runner).not.toHaveBeenCalled();
  });

  it('goes to no helper once its call is stopped, as a scroll stopped for its app having died', async () => {
    const send = vi.fn(() => Promise.resolve(true));
    const direct = {
      reads: true,
      screenKnown: true,
      status: () => ({ input: 'ok' }),
      arm: () => Promise.resolve(false),
      animationsOver: () => Promise.resolve(0),
      send,
    };
    const d = new IosSimulatorDevice(UDID, new Listed(''), direct as never);
    const stop = new AbortController();
    stop.abort();
    const from = { x: 10, y: 500 };
    const stroke = () => d.act({ kind: 'swipe', from, to: { x: 10, y: 100 }, durationMs: 300 });
    const stopped: unknown = await inCall({ signal: stop.signal }, stroke).catch((e: unknown) => e);
    expect(send).not.toHaveBeenCalled();
    expect(stopped).toMatchObject({ code: 'CANCELLED' });
  });

  it('sends no stroke whose call was stopped while it waited for the app to stop moving', async () => {
    const send = vi.fn(() => Promise.resolve(true));
    const stop = new AbortController();
    const direct = {
      reads: true,
      screenKnown: true,
      status: () => ({ input: 'ok' }),
      arm: () => Promise.resolve(false),
      animationsOver: () => (stop.abort(), Promise.resolve(0)),
      send,
    };
    const d = new IosSimulatorDevice(UDID, new Listed(''), direct as never);
    const tap = () => d.act({ kind: 'tap', x: 10, y: 500 });
    const stopped: unknown = await inCall({ signal: stop.signal }, tap).catch((e: unknown) => e);
    expect(send).not.toHaveBeenCalled();
    expect(stopped).toMatchObject({ code: 'CANCELLED' });
  });
});

describe('the screen of a simulator turned since its hello', () => {
  /** An iPhone 17 as its hello had it, and the app in front stood up by these turns, as the read helper says them. */
  const turned = (turns: number | undefined) => {
    const direct = { turnsNow: () => Promise.resolve(turns), close: vi.fn() };
    const device = new IosSimulatorDevice(UDID, new Listed(''), direct as never);
    Object.assign(device, { helloInfo: { screen: { w: 402, h: 874, density: 3, rotation: 0 } } });
    return device;
  };

  it('is as the app in front stands it, in points, with its turns', async () => {
    expect(await turned(1).screenNow()).toEqual({ w: 874, h: 402, density: 3, rotation: 1 });
    expect(await turned(2).screenNow()).toEqual({ w: 402, h: 874, density: 3, rotation: 2 });
  });

  it('is not said where the helper does not say how the app stands', async () => {
    expect(await turned(undefined).screenNow()).toBeUndefined();
  });
});
