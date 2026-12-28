import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inCall, must, RpcDevice } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { IosSimulatorDevice } from '../src/simulator.js';
import { IosPhoneDevice } from '../src/phone.js';
import { LOCK_OPENED, openPhoneLock } from '../src/phone-lock.js';
import type { Devicectl } from '../src/devicectl.js';
import { startHint, startPhase } from '../src/runner-start.js';
import type { Tree } from '@appdyno/protocol';
import { assertBundle, assertUdid, type Simctl } from '../src/simctl.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';

describe('simulator inputs', () => {
  it('takes only a simulator id, never "booted" or a name', () => {
    expect(assertUdid('7994F239-7CD7-4247-9FC0-4F92C7CFC951')).toBeTruthy();
    for (const bad of ['booted', 'QA iPhone', '7994f239-7cd7-4247-9fc0-4f92c7cfc951; rm -rf ~'])
      expect(() => assertUdid(bad), bad).toThrow(/not a simulator id/);
  });

  it('takes only a bundle id', () => {
    expect(assertBundle('dev.appdyno.fixture')).toBe('dev.appdyno.fixture');
    for (const bad of ['fixture', 'a.b c', 'a.b;ls', '-x.y'])
      expect(() => assertBundle(bad), bad).toThrow(/not a bundle id/);
  });
});

describe("a simulator's clipboard", () => {
  /** What the Mac reads of the simulator's clipboard, or its refusal to read it. */
  const device = (pasted: string | DeviceError) =>
    new IosSimulatorDevice('7994F239-7CD7-4247-9FC0-4F92C7CFC951', {
      pbcopy: () => Promise.resolve(undefined),
      pbpaste: () =>
        typeof pasted === 'string' ? Promise.resolve(pasted) : Promise.reject(pasted),
    } as unknown as Simctl);
  const runner = () => vi.spyOn(RpcDevice.prototype, 'setClipboard');
  afterEach(() => void vi.restoreAllMocks());

  it('leaves the runner alone where the Mac wrote the text', async () => {
    const set = runner();
    await device('pano').setClipboard('pano');
    expect(set).not.toHaveBeenCalled();
  });

  it('goes to the runner where the Mac wrote nothing', async () => {
    const set = runner().mockResolvedValue(undefined);
    await device('').setClipboard('pano');
    expect(set).toHaveBeenCalledOnce();
  });

  it('refuses once, saying what stalled, where the runner stalls too', async () => {
    const set = runner().mockRejectedValue(new DeviceError('TIMEOUT', 'no answer in 15000 ms'));
    await expect(device('').setClipboard('pano')).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: expect.stringMatching(/did not take the text.*stalled/) as unknown,
      hint: expect.stringMatching(/type the text/) as unknown,
      retryable: true,
    });
    expect(set).toHaveBeenCalledOnce();
  });

  it('reads by the runner where the Mac reads nothing, and nothing by it where the Mac refuses', async () => {
    vi.spyOn(RpcDevice.prototype, 'agentUp', 'get').mockReturnValue(true);
    const get = vi.spyOn(RpcDevice.prototype, 'getClipboard').mockResolvedValue('by the runner');
    await expect(device('pano').getClipboard()).resolves.toBe('pano');
    await expect(device('').getClipboard()).resolves.toBe('by the runner');
    expect(get).toHaveBeenCalledOnce();
    const synced = new DeviceError(
      'UNSUPPORTED',
      "Simulator's pasteboard sync puts your Mac's clipboard on this simulator's",
    );
    await expect(device(synced).getClipboard()).rejects.toBe(synced);
    expect(get).toHaveBeenCalledOnce();
  });

  it('leaves any other failure of the runner as it was', async () => {
    runner().mockRejectedValue(new DeviceError('AGENT_UNAVAILABLE', 'gone'));
    await expect(device('').setClipboard('pano')).rejects.toMatchObject({
      code: 'AGENT_UNAVAILABLE',
    });
  });
});

describe('iPhone inputs', () => {
  it('takes an iPhone UDID in either form, nothing else', async () => {
    const { assertPhoneUdid } = await import('../src/devicectl.js');
    expect(assertPhoneUdid('00001234-0123456789ABCDEF')).toBeTruthy();
    expect(assertPhoneUdid('0123456789abcdef0123456789abcdef01234567')).toBeTruthy();
    for (const bad of [
      '7994F239-7CD7-4247-9FC0-4F92C7CFC951',
      'iPhone',
      '00001234-0123456789ABCDEF; ls',
    ])
      expect(() => assertPhoneUdid(bad), bad).toThrow(/not an iPhone UDID/);
  });
});

describe('a link on an iPhone with no app named', () => {
  afterEach(() => void vi.restoreAllMocks());
  const phone = () => {
    const d = new IosPhoneDevice('00001234-0123456789ABCDEF', { profile: '/p' });
    const launched = vi.spyOn(d.ctl, 'launch').mockResolvedValue({});
    return { d, launched };
  };

  it('opens a web link in Safari, as a simulator does, and says so', async () => {
    const { d, launched } = phone();
    const notes: string[] = [];
    await inCall({ notes }, () => d.openUrl('https://example.com/a'));
    expect(launched.mock.calls).toEqual([['com.apple.mobilesafari', 'https://example.com/a']]);
    expect(notes).toEqual(['opened in Safari: no app was named for the link']);
  });

  it('refuses any other link as before: only a named app takes it', async () => {
    const { d, launched } = phone();
    await expect(d.openUrl('demo://x')).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      hint: 'select the app first',
    });
    expect(launched).not.toHaveBeenCalled();
  });

  it('is told before it is sent: an allowlist sees Safari as the app it opens in', async () => {
    const { d } = phone();
    expect(await d.apps.opener('https://example.com/a')).toBe('com.apple.mobilesafari');
    expect(await d.apps.opener('demo://x')).toBeUndefined();
    expect(await d.apps.opener('https://example.com/a', 'dev.app')).toBe('dev.app');
  });
});

describe("an iPhone's list of apps", () => {
  it("says, beside the apps it lists, that they are a developer's builds and that all lists the rest", () => {
    const d = new IosPhoneDevice('00001234-0123456789ABCDEF', { profile: '/p' });
    expect(d.apps.notListed).toBe(
      'these are the apps a developer built and installed: all: true lists the rest too, the system apps and those from the App Store',
    );
  });
});

describe('the link prompt', () => {
  /** A read of an iOS 27.2 simulator by the runner, with the alert up and dismissed after. */
  const read = (name: string) =>
    JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', `${name}.json`), 'utf8')) as Tree;
  /** The read, its alert's words and buttons in another language. */
  const said = (t: Tree, words: Record<string, string>) => ({
    ...t,
    nodes: t.nodes.map((n) => ({ ...n, ...(n.d && words[n.d] && { d: words[n.d] }) })),
  });

  it('confirms "Open in …?" by place in any language: the second of two buttons', async () => {
    const { promptButton } = await import('../src/platform-screen.js');
    const asks = read('ios-open-in-prompt');
    expect(promptButton(asks, 'appdyno fixture')).toEqual({ x: 275, y: 474 });
    const tr = { 'Open in “appdyno fixture”?': '“appdyno fixture” içinde açılsın mı?' };
    expect(
      promptButton(said(asks, { ...tr, Cancel: 'Vazgeç', Open: 'Aç' }), 'appdyno fixture'),
    ).toEqual({ x: 275, y: 474 });
  });

  it("never answers the app's own permission prompt, which names it too, nor a prompt of another app", async () => {
    const { promptButton } = await import('../src/platform-screen.js');
    expect(promptButton(read('ios-notification-prompt'), 'appdyno fixture')).toBeUndefined();
    const asks = read('ios-open-in-prompt');
    expect(promptButton(asks, 'Maps')).toBeUndefined();
    const none = { ...asks, nodes: asks.nodes.filter((n) => n.c !== 'Alert') };
    expect(promptButton(none, 'appdyno fixture')).toBeUndefined();
  });

  it("never answers the app's own alert of that shape, in its window: only the home screen app's", async () => {
    const { promptButton } = await import('../src/platform-screen.js');
    const asks = read('ios-open-in-prompt');
    const app = { ...must(asks.windows[0], 'a window'), pkg: 'dev.appdyno.fixture' };
    const first = asks.nodes.findIndex((n) => n.w === 1);
    // the app's own "Delete … account?", Cancel and Delete, drawn lower in its own window
    const own = said(asks, {
      'Open in “appdyno fixture”?': 'Delete appdyno fixture account?',
      Open: 'Delete',
    })
      .nodes.slice(first)
      .map((n) => ({
        ...n,
        w: 0,
        p: n.p < 0 ? -1 : n.p - first,
        b: [n.b[0], n.b[1] + 200, n.b[2], n.b[3] + 200] as typeof n.b,
      }));
    expect(
      promptButton({ ...asks, windows: [app], nodes: own }, 'appdyno fixture'),
    ).toBeUndefined();
    const under = asks.nodes.map((n) => ({ ...n, p: n.p < 0 ? -1 : n.p + own.length }));
    const both = { ...asks, windows: [app, ...asks.windows.slice(1)], nodes: [...own, ...under] };
    expect(promptButton(both, 'appdyno fixture')).toEqual({ x: 275, y: 474 });
  });
});

describe('a starting runner', () => {
  it("says where it has got to, by xcodebuild's log", () => {
    // a real start's log, Xcode 27.1, as far as each milestone
    const begun =
      'Command line invocation:\n    /Applications/Xcode.app/Contents/Developer/usr/bin/xcodebuild test-without-building\n\nWriting result bundle at path:\n\t/tmp/ios.kept/session.xcresult\n\n2026-11-13 12:43:43.280 xcodebuild[91087:20746104] [MT] IDESchemeActionSDKRecord: operatingSystemBuild = <DVTBuildVersion 24A94232>\n';
    const launched = `${begun}2026-11-13 12:43:47.641146+0300 Runner-Runner[91150:20746824] [Default] Running tests...\n`;
    const running = `${launched}Test Suite 'Selected tests' started at 2026-11-13 12:43:52.904.\n`;
    expect(startPhase(begun)).toMatch(/preparing/);
    expect(startPhase(launched)).toMatch(/launching/);
    expect(startPhase(running)).toMatch(/port/);
  });

  it('says where a person trusts the developer, where the phone waits for that', () => {
    const refused =
      'Unable to launch dev.appdyno.runner.aaaaa11111.xctrunner because it has an invalid code signature, inadequate entitlements or its profile has not been explicitly trusted by the user.';
    expect(startHint(refused)).toContain('VPN & Device Management');
    expect(startHint('a\nb\nc')).toBe('a b c');
    expect(startHint('')).toBeUndefined();
  });
});

describe('what a device measures', () => {
  const simulator = () => new IosSimulatorDevice('7994F239-7CD7-4247-9FC0-4F92C7CFC951').measure;
  const phone = () => new IosPhoneDevice('00001234-0123456789ABCDEF', { profile: '/p' }).measure;
  const says = async (read: () => Promise<unknown>, what: string) =>
    expect(read()).rejects.toThrow(`cannot measure ${what}`);

  it('a simulator comes through its probe, and has no recording of its frames to wait for', () => {
    expect(simulator().framesByProbe).toBe(true);
    expect(phone().framesByProbe).toBe(false);
  });

  it('a phone has no quick read of frames or memory between two steps', () => {
    expect(simulator().slowReads).toEqual([]);
    expect(phone().slowReads).toEqual(['memory', 'frames', 'resetFrames']);
  });

  it(
    "a simulator counts what it is given by the clock, whatever another reader's reset said meanwhile",
    fakeTimed(async () => {
      const state = mkdtempSync(join(tmpdir(), 'appdyno-probe-'));
      vi.stubEnv('APPDYNO_STATE_DIR', state);
      try {
        const perf = simulator();
        Object.assign(perf, { pid: () => Promise.resolve(42) });
        const file = join(state, 'probes', '7994F239-7CD7-4247-9FC0-4F92C7CFC951-a.b.jsonl');
        mkdirSync(dirname(file), { recursive: true });
        const line = (l: object) => `${JSON.stringify(l)}\n`;
        writeFileSync(file, line({ loaded: 'a.b', pid: 42, t: Date.now() - 5_000 }));
        const m = await perf.framesDuring('a.b', 1, () => {
          const t = Date.now();
          const frame = (at: number) => line({ t: at, dt: 16.7, v: 16.7 });
          // a timeline's reader, as it was, reset the probe's count between two frames of the scroll
          appendFileSync(file, frame(t + 1) + frame(t + 2) + line({ reset: t + 3 }) + frame(t + 4));
          return Promise.resolve();
        });
        expect(m.value.totalFrames).toBe(3);
      } finally {
        vi.unstubAllEnvs();
      }
    }),
  );

  it('says why a simulator has no hangs, and an iPhone no probe, and to leave out the probe', async () => {
    await expect(simulator().hangs()).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: expect.stringMatching(/^cannot measure hangs: .+/) as unknown,
    });
    await expect(phone().attachProbe()).rejects.toMatchObject({
      message: expect.stringMatching(/^cannot measure through a frame probe: .+/) as unknown,
      hint: expect.stringContaining('leave out probe') as unknown,
    });
  });

  it('each says what it has no way of measuring', async () => {
    const sim = simulator();
    await says(sim.hangs, 'hangs');
    await says(sim.heapProfile, 'a heap profile');
    await says(sim.baselineProfile, 'a Baseline Profile');
    await says(sim.vitals, 'the device state');
    const iphone = phone();
    await says(iphone.frames, 'frames');
    await says(iphone.attachProbe, 'through a frame probe');
    await says(iphone.heapProfile, 'a heap profile');
    await says(iphone.baselineProfile, 'a Baseline Profile');
  });
});

describe('the app switcher on a simulator', () => {
  afterEach(() => void vi.restoreAllMocks());

  it("opens by the input a window sends, as the runner's drag shows none", async () => {
    const device = new IosSimulatorDevice('7994F239-7CD7-4247-9FC0-4F92C7CFC951');
    const input = vi.spyOn(device.mirror, 'input').mockResolvedValue(undefined);
    const act = vi.spyOn(device, 'act');
    await device.key('appSwitch');
    expect(input).toHaveBeenCalledExactlyOnceWith({ kind: 'button', name: 'appSwitch' });
    expect(act).not.toHaveBeenCalled();
  });
});

describe("the system's own drags on an iPhone", () => {
  afterEach(() => void vi.restoreAllMocks());

  /** A phone whose runner said its screen upright at the hello and says how it is turned now; each gesture's path. */
  const phone = (rotation: 0 | 1 | 2 | 3 | DeviceError) => {
    const device = new IosPhoneDevice('00001234-0123456789ABCDEF', { profile: '/p' });
    const paths: { x: number; y: number }[][] = [];
    Object.assign(device, {
      helloInfo: { model: 'iPhone', screen: { w: 390, h: 844, density: 3, rotation: 0 } },
      call: (method: string) =>
        method === 'orientation.get' && rotation instanceof DeviceError
          ? Promise.reject(rotation)
          : Promise.resolve({
              result: method === 'orientation.get' ? { rotation } : { windows: [] },
            }),
      target: () => Promise.resolve(),
      // a view's drag reads the screen around it: the flag of a kept read is this host's own
      keepDump: () => Promise.resolve(),
      act: (a: { pointers: { x: number; y: number }[][] }) => {
        paths.push(must(a.pointers[0], 'a finger'));
        return Promise.resolve({});
      },
    });
    return { device, paths };
  };
  const ends = (path: { x: number; y: number }[] | undefined) =>
    [path?.[0], path?.at(-1)].map((p) => [Math.round(p?.x ?? -1), Math.round(p?.y ?? -1)]);

  it('go by the screen as it stands: upright, and wide once the phone is turned on its side', async () => {
    const tall = phone(0);
    await tall.device.openView('control_center');
    await tall.device.openView('notification_center');
    await tall.device.key('appSwitch');
    expect(tall.paths.map(ends)).toEqual([
      [
        [328, 10],
        [328, 464],
      ],
      [
        [117, 0],
        [117, 549],
      ],
      [
        [195, 840],
        [195, 464],
      ],
    ]);
    // driven with nothing installed it reads no turn, and its drags stay in the screen it said
    const bare = phone(new DeviceError('UNSUPPORTED', 'orientation.get needs the signed runner'));
    await bare.device.openView('control_center');
    expect(bare.paths.map(ends)).toEqual([
      [
        [328, 10],
        [328, 464],
      ],
    ]);
    await expect(
      phone(new DeviceError('TIMEOUT', 'no answer')).device.openView('control_center'),
    ).rejects.toThrow('no answer');
    for (const rotation of [1, 3] as const) {
      const wide = phone(rotation);
      await wide.device.openView('control_center');
      await wide.device.openView('notification_center');
      // an iPhone on its side opened no switcher by any drag tried: refused, with nothing sent
      await expect(wide.device.key('appSwitch')).rejects.toMatchObject({
        code: 'UNSUPPORTED',
        hint: 'stand the phone upright first',
      });
      // from the corner by the battery of a screen 844 wide
      expect(wide.paths.map(ends)).toEqual([
        [
          [709, 5],
          [709, 215],
        ],
        [
          [253, 0],
          [253, 254],
        ],
      ]);
    }
  });

  it('reads Notification Center opened with no app named as it is, not as a lock screen to press past', async () => {
    const { device } = phone(0);
    // what Notification Center reads as: the lock screen's date, over the home screen app
    const view = {
      windows: [],
      nodes: [{ id: 'lockscreen-date-view', f: 1, b: [0, 0, 390, 844] }],
    } as unknown as Tree;
    vi.spyOn(
      Object.getPrototypeOf(IosPhoneDevice.prototype) as IosPhoneDevice,
      'tree',
    ).mockResolvedValue(view);
    const locked = vi.spyOn(device.ctl, 'lockState').mockResolvedValue({ passcodeRequired: false });
    const keys = vi.spyOn(device, 'key').mockResolvedValue({});
    await device.openView('notification_center');
    expect(await device.tree()).toBe(view);
    expect(locked).not.toHaveBeenCalled();
    expect(keys).not.toHaveBeenCalled();
  });

  /** A phone whose reads go as `reads` says, its lock wanting a passcode or not; the keys it was pressed. */
  const onLock = (reads: boolean[], passcode = false) => {
    const { device, paths } = phone(0);
    const lock = {
      windows: [],
      nodes: [{ id: 'lockscreen-date-view', f: 1, b: [0, 0, 390, 844] }],
    } as unknown as Tree;
    const open = { windows: [], nodes: [{ id: 'home' }] } as unknown as Tree;
    vi.spyOn(
      Object.getPrototypeOf(IosPhoneDevice.prototype) as IosPhoneDevice,
      'tree',
    ).mockImplementation(() => Promise.resolve(reads.shift() ? lock : open));
    vi.spyOn(device.ctl, 'lockState').mockResolvedValue({ passcodeRequired: passcode });
    const keys = vi.spyOn(device, 'key').mockResolvedValue({});
    const launches = vi.spyOn(device.ctl, 'launch').mockResolvedValue({});
    return { device, keys, launches, open, paths };
  };

  it(
    'opens a lock screen no passcode guards before a read by a launch, again where the first left it up, and says so',
    fakeTimed(async () => {
      const { device, keys, launches, open, paths } = onLock([true, true, false]);
      const notes: string[] = [];
      expect(await inCall({ notes }, () => device.tree())).toBe(open);
      // for each look Home, a launch of Settings, as no app is under test, and Home again for the home screen: no swipe
      expect(keys.mock.calls.map((c) => c[0])).toEqual(['home', 'home', 'home', 'home']);
      expect(launches.mock.calls.map((c) => c[0])).toEqual([
        'com.apple.Preferences',
        'com.apple.Preferences',
      ]);
      expect(paths).toEqual([]);
      expect(notes).toEqual([LOCK_OPENED]);
    }),
  );

  it('opens a lock screen no passcode guards by a launch alone, for code with no runner yet', async () => {
    const lockState = vi.fn().mockResolvedValue({ passcodeRequired: false });
    const launch = vi.fn().mockResolvedValue({});
    const ctl = { lockState, launch } as unknown as Devicectl;
    expect(await openPhoneLock('U', undefined, ctl)).toBe('opened');
    expect(await openPhoneLock('U', 'dev.appdyno.fixture', ctl)).toBe('opened');
    expect(launch.mock.calls).toEqual([['com.apple.Preferences'], ['dev.appdyno.fixture']]);
    lockState.mockResolvedValue({ passcodeRequired: true });
    expect(await openPhoneLock('U', undefined, ctl)).toBe('passcode');
    expect(launch).toHaveBeenCalledTimes(2);
  });

  it("takes the other screen's lock screen of a phone of two screens, larger than the one in front, as none", async () => {
    const { device } = phone(0);
    // as iPhone Duo's home screen read once the lock screen in front was open
    const home = {
      windows: [{ b: [0, 0, 466, 678] }],
      nodes: [{ id: 'lockscreen-date-view', f: 1, b: [0, 0, 669, 951] }],
    } as unknown as Tree;
    vi.spyOn(
      Object.getPrototypeOf(IosPhoneDevice.prototype) as IosPhoneDevice,
      'tree',
    ).mockResolvedValue(home);
    const keys = vi.spyOn(device, 'key').mockResolvedValue({});
    expect(await device.tree()).toBe(home);
    expect(await device.openLock()).toBe('not locked');
    expect(keys).not.toHaveBeenCalled();
  });

  it(
    "set_device unlock's open: opened, not locked, or a passcode's to type, which nothing here presses",
    fakeTimed(async () => {
      expect(await onLock([true, false]).device.openLock()).toBe('opened');
      const open = onLock([false]);
      expect(await open.device.openLock()).toBe('not locked');
      const guarded = onLock([true], true);
      expect(await guarded.device.openLock()).toBe('passcode');
      expect(guarded.keys).not.toHaveBeenCalled();
      // a lock screen that stays through each press
      await expect(onLock([true, true, true, true]).device.openLock()).rejects.toMatchObject({
        code: 'DEVICE_LOCKED',
        message: '00001234-0123456789ABCDEF stays on its lock screen',
      });
    }),
  );
});

describe('Spotlight on a simulator', () => {
  afterEach(() => void vi.restoreAllMocks());

  /** A device, a simulator unless given, whose calls are noted, with Spotlight in front at the looks `fronts` says. */
  const opening = (
    fronts: boolean[],
    device: IosSimulatorDevice | IosPhoneDevice = new IosSimulatorDevice(
      '7994F239-7CD7-4247-9FC0-4F92C7CFC951',
    ),
  ) => {
    const seen: string[] = [];
    vi.spyOn(device, 'act').mockImplementation((a) => {
      seen.push(a.kind === 'key' ? a.key : a.kind);
      return Promise.resolve({});
    });
    vi.spyOn(device, 'target').mockImplementation((b) => {
      seen.push(`read ${b}`);
      return Promise.resolve();
    });
    const waits = device as unknown as {
      untilFront: (b: string) => Promise<boolean>;
      drag: (way: { from: number; to: number }) => Promise<void>;
    };
    vi.spyOn(waits, 'untilFront').mockImplementation((b) => {
      seen.push(`until ${b}`);
      return Promise.resolve(fronts.shift() ?? false);
    });
    vi.spyOn(waits, 'drag').mockImplementation((way) => {
      seen.push(`drag ${String(way.from)} to ${String(way.to)}`);
      return Promise.resolve();
    });
    return { device, seen };
  };
  const BY_KEYS = [
    'read com.apple.springboard',
    'home',
    'space',
    'read com.apple.Spotlight',
    'until com.apple.Spotlight',
  ];
  const BY_DRAG = [...BY_KEYS, 'drag 0.35 to 0.55', 'until com.apple.Spotlight'];

  it('is read as the app it is, once it is in front: as the home screen app it showed only its keyboard', async () => {
    const { device, seen } = opening([true]);
    await device.openView('spotlight');
    expect(seen).toEqual(BY_KEYS);
  });

  it("opens by the home screen's drag down where the keys brought none", async () => {
    const { device, seen } = opening([false, true]);
    await device.openView('spotlight');
    expect(seen).toEqual(BY_DRAG);
  });

  it('is waited for on an iPhone as it was, with no drag and no refusal: neither was tried there', async () => {
    const phone = new IosPhoneDevice('00001234-0123456789ABCDEF', { profile: '/p' });
    const { device, seen } = opening([false], phone);
    await device.openView('spotlight');
    expect(seen).toEqual(BY_KEYS);
  });

  it('is refused where neither opened it: a view that is not there is not said opened', async () => {
    const { device, seen } = opening([false, false]);
    await expect(device.openView('spotlight')).rejects.toMatchObject({
      code: 'TIMEOUT',
      message:
        'Spotlight did not open: neither Command-Space nor a drag down on the home screen brought it',
    });
    expect(seen).toEqual(BY_DRAG);
  });
});

describe("the home screen app's views on a simulator", () => {
  afterEach(() => void vi.restoreAllMocks());

  /** A simulator whose reads give these layouts in turn, the last one after them; what was read and dragged, in order. */
  const dragging = (layouts: (string | Error)[]) => {
    const device = new IosSimulatorDevice('7994F239-7CD7-4247-9FC0-4F92C7CFC951');
    const seen: string[] = [];
    vi.spyOn(device, 'target').mockResolvedValue();
    vi.spyOn(device, 'tree').mockImplementation(() => {
      const next = layouts.length > 1 ? layouts.shift() : layouts[0];
      seen.push(`read ${String(next instanceof Error ? 'failed' : next)}`);
      return next instanceof Error ? Promise.reject(next) : Promise.resolve({ hash: next } as Tree);
    });
    const drags = device as unknown as { drag: (way: { from: number }) => Promise<void> };
    vi.spyOn(drags, 'drag').mockImplementation((way) => {
      seen.push(`drag from ${String(way.from)}`);
      return Promise.resolve();
    });
    return { device, seen };
  };

  it('is answered once its layout moved from the one the drag began on, not by a read under it', async () => {
    // after an app's launch the home screen app took Control Center's drag a second late, after the press's read
    const { device, seen } = dragging(['app', 'app', 'app', 'control center']);
    await device.openView('control_center');
    expect(seen).toEqual([
      'read app',
      'drag from 0.012',
      'read app',
      'read app',
      'read control center',
    ]);
  });

  it('waits for no view where the read failed, nor longer than 3 s for one that never came', async () => {
    const failed = dragging([new Error('no read'), 'app']);
    await failed.device.openView('notification_center');
    expect(failed.seen).toEqual(['read failed', 'drag from 0']);
    vi.useFakeTimers();
    try {
      const { device, seen } = dragging(['home']);
      const opened = device.openView('control_center');
      await vi.advanceTimersByTimeAsync(3_100);
      await opened;
      expect(seen.slice(0, 2)).toEqual(['read home', 'drag from 0.012']);
      expect(seen.length).toBeGreaterThan(10);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('back on iOS', () => {
  afterEach(() => void vi.restoreAllMocks());
  /** Settings' About, a page pushed on General, as an iOS 27.2 simulator read it. */
  const about = () =>
    JSON.parse(
      readFileSync(join(import.meta.dirname, 'fixtures/ios-screens/settings-about.json'), 'utf8'),
    ) as Tree;
  const pressed = async (read: Tree, opts?: { settle: false }) => {
    const device = new IosSimulatorDevice('7994F239-7CD7-4247-9FC0-4F92C7CFC951');
    const sent: unknown[] = [];
    vi.spyOn(device, 'act').mockImplementation((a, o) => {
      sent.push([a, o]);
      return Promise.resolve({});
    });
    vi.spyOn(device, 'tree').mockResolvedValue(read);
    const notes: string[] = [];
    await inCall({ notes }, () => device.key('back', opts));
    return { sent, notes };
  };

  it("taps the navigation bar's own back button, named by the bar, where the screen has one", async () => {
    const { sent, notes } = await pressed(about());
    expect(sent).toEqual([[{ kind: 'tap', x: 38, y: 84 }, undefined]]);
    expect(notes).toEqual(['back: the back button "General" of the navigation bar "About"']);
  });

  it("names no bar by its host's class, as a SwiftUI stack's bar with no title is named", async () => {
    // as the fixture's NavigationStack read on an iOS 27.2 simulator, a screen pushed with no title
    const t = about();
    const read = {
      ...t,
      // the bar's title gone, its place in the read kept
      nodes: t.nodes.map((n) =>
        n.c === 'NavigationBar'
          ? { ...n, id: '_TtGC7SwiftUI32NavigationStackHosting' }
          : n.c === 'StaticText' && n.d === 'About'
            ? { ...n, c: 'Other' }
            : n,
      ),
    };
    expect((await pressed(read)).notes).toEqual([
      'back: the back button "General" of the navigation bar',
    ]);
  });

  it('goes as the key it was where the bar is that of a screen gone back, hidden past the right edge', async () => {
    // as the fixture's stack read just after a pop on an iOS 27.2 simulator: the bar at x 402 to 804, not visible
    const t = about();
    const gone = {
      ...t,
      nodes: t.nodes.map((n) =>
        n.c === 'NavigationBar' || n.id === 'BackButton'
          ? { ...n, b: [n.b[0] + 402, n.b[1], n.b[2] + 402, n.b[3]] as typeof n.b, f: n.f & ~1 }
          : n,
      ),
    };
    expect((await pressed(gone)).sent).toEqual([[{ kind: 'key', key: 'back' }, undefined]]);
  });

  it('settles its touch where the press would not, as the presses of a count before the last', async () => {
    const { sent } = await pressed(about(), { settle: false });
    expect(sent).toEqual([[{ kind: 'tap', x: 38, y: 84 }, { settle: {} }]]);
  });

  it('goes as the key it was, refused by the runner, where the bar in front has none: a sheet over the page', async () => {
    const t = about();
    // a sheet's bar, after the page's in the read, with only a Cancel
    const sheet = t.nodes.length;
    t.nodes.push(
      { p: 0, w: 0, c: 'NavigationBar', b: [0, 400, 402, 454], f: 17, id: 'Edit' },
      { p: sheet, w: 0, c: 'Button', b: [16, 400, 80, 444], f: 19, d: 'Cancel' },
    );
    const { sent, notes } = await pressed(t);
    expect(sent).toEqual([[{ kind: 'key', key: 'back' }, undefined]]);
    expect(notes).toEqual([]);
  });
});

describe('home on a simulator', () => {
  afterEach(() => void vi.restoreAllMocks());
  const shows = (pkg: string): Tree => ({
    windows: [{ type: 1, pkg, layer: 0, b: [0, 0, 402, 874], active: true, focused: true }],
    nodes: [],
    truncated: false,
    elapsedMs: 1,
    hash: pkg,
  });
  /** Home pressed with `atPress` in front, and the app in front at each look after the settle. */
  const pressed = (atPress: string, fronts: string[]) => {
    const device = new IosSimulatorDevice('7994F239-7CD7-4247-9FC0-4F92C7CFC951');
    vi.spyOn(device, 'act').mockResolvedValue({ tree: shows('dev.app') });
    const looks = device as unknown as { frontNow: () => Promise<string | undefined> };
    vi.spyOn(looks, 'frontNow').mockResolvedValue(atPress);
    vi.spyOn(device, 'foreground').mockImplementation(() =>
      Promise.resolve(fronts.shift() ?? 'dev.app'),
    );
    vi.spyOn(device, 'tree').mockResolvedValue(shows('com.apple.springboard'));
    return device.key('home', { read: 'tree' });
  };

  it('answers once the app has left, which comes after the settle saw the app still there', async () => {
    const r = await pressed('dev.app', ['dev.app', 'dev.app', 'com.apple.springboard']);
    expect(r.tree?.windows[0]?.pkg).toBe('com.apple.springboard');
  });

  it('answers at once from the switcher, where home brings back the app it was opened over', async () => {
    const started = Date.now();
    const r = await pressed('com.apple.springboard', []);
    expect([r.tree?.windows[0]?.pkg, Date.now() - started < 1_000]).toEqual(['dev.app', true]);
  });

  it("answers with the app where it never leaves, once home's time is up", async () => {
    vi.useFakeTimers();
    const r = pressed('dev.app', []);
    await vi.advanceTimersByTimeAsync(5_000);
    expect((await r).tree?.windows[0]?.pkg).toBe('dev.app');
    vi.useRealTimers();
  });
});

describe("whether an iPhone's app runs", () => {
  const phone = (pid: () => Promise<number>) => {
    const d = new IosPhoneDevice('00001234-0123456789ABCDEF', { profile: '/p' });
    Object.assign((d as unknown as { ops: object }).ops, { pid });
    return d;
  };

  it('is no only where the phone lists no process of it, and unknown where it could not be asked', async () => {
    expect(await phone(() => Promise.resolve(812)).appRunning('dev.app')).toBe(true);
    const none = new DeviceError('APP_NOT_RUNNING', 'dev.app is not running');
    expect(await phone(() => Promise.reject(none)).appRunning('dev.app')).toBe(false);
    const busy = new DeviceError('TIMEOUT', 'devicectl device info processes took over 60000 ms');
    await expect(phone(() => Promise.reject(busy)).appRunning('dev.app')).rejects.toBe(busy);
  });
});

describe("a look at what the home screen app shows over an iPhone's app", () => {
  /** A phone whose runner reads `read` of the app a `tree.get` names, and the target's own read of the rest. */
  const phone = async (read: string, app: string | undefined = 'dev.app') => {
    const d = new IosPhoneDevice('00001234-0123456789ABCDEF', { profile: '/p' });
    const calls: string[] = [];
    const callNow = async (method: string, params: { pkg?: string }) => {
      calls.push(params.pkg ? `${method} ${params.pkg}` : method);
      await new Promise((r) => setTimeout(r, 5));
      const pkg = params.pkg ? read : 'dev.app';
      const window = { type: 1, pkg, layer: 0, b: [0, 0, 402, 874], active: true, focused: true };
      return {
        result: { windows: [window], nodes: [], truncated: false, elapsedMs: 1, hash: pkg },
      };
    };
    Object.assign(d, { callNow, keepDump: () => Promise.resolve(undefined) });
    if (app) await d.target(app);
    calls.length = 0;
    return { d, calls };
  };

  it("is one read of it, which leaves the runner's target as it was: no cancel can leave the runner on it", async () => {
    const { d, calls } = await phone('com.apple.springboard');
    await Promise.all([d.systemTree(), d.tree()]);
    expect(calls).toEqual(['tree.get com.apple.springboard', 'tree.get']);
  });

  it('is taken with no app selected too, where the runner reads whichever app iOS has in front', async () => {
    const { d, calls } = await phone('com.apple.springboard', undefined);
    expect((await d.systemTree())?.windows[0]?.pkg).toBe('com.apple.springboard');
    expect(calls).toEqual(['tree.get com.apple.springboard']);
  });

  it('is refused where the runner read another app, with no line that only a checkout could follow', async () => {
    const { d } = await phone('dev.app');
    // one built before it took the app to read is replaced where it is met: one that does it still is at fault
    const refused = await d.systemTree().then(
      () => undefined,
      (e: unknown) => e as DeviceError,
    );
    expect(refused).toMatchObject({
      code: 'INTERNAL',
      message: 'the runner read dev.app where the home screen app was asked for',
    });
    expect(refused?.hint).toBeUndefined();
  });
});

describe('the kind of device', () => {
  it('calls a simulator virtual, and a phone not', () => {
    expect(new IosSimulatorDevice('7994F239-7CD7-4247-9FC0-4F92C7CFC951').virtual).toBe(true);
    const phone = new IosPhoneDevice('00001234-0123456789ABCDEF', { profile: '/p' });
    expect(phone.virtual).toBe(false);
  });
});
