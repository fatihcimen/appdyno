import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { must } from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import { iosScreen } from '../src/platform-screen.js';
import { isWatch, type Simctl } from '../src/simctl.js';
import { overTheApp, overTree, WatchSimulatorDevice } from '../src/sim-watch.js';
import type * as Helpers from '../src/simhelper.js';
import { crownRequest } from '../src/simtouch.js';
import { toTree, type RawAx } from '../src/simtree.js';

// a helper of a simulator that is not there: none is started, and each start is counted
const { started } = vi.hoisted(() => ({ started: [] as string[] }));
vi.mock('../src/simhelper.js', async (original) => ({
  ...(await original<typeof Helpers>()),
  startSimAx: (udid: string) => {
    started.push(udid);
    return Promise.reject(new Error('no such simulator'));
  },
}));

const UDID = '11111111-2222-3333-4444-555555555555';
const SCREEN = { w: 208, h: 248 };
const APP = 'dev.example.watch';
const walk = JSON.parse(
  readFileSync(join(import.meta.dirname, 'fixtures/watch-alert-walk.json'), 'utf8'),
) as RawAx;

describe('a watch simulator', () => {
  it('is told by its own file, which names the watchOS runtime', () => {
    const home = mkdtempSync(join(tmpdir(), 'appdyno-home-'));
    vi.stubEnv('HOME', home);
    const folder = join(home, 'Library/Developer/CoreSimulator/Devices', UDID);
    mkdirSync(folder, { recursive: true });
    expect(isWatch(UDID)).toBe(false);
    const plist = (runtime: string) =>
      writeFileSync(join(folder, 'device.plist'), `<string>${runtime}</string>`);
    plist('com.apple.CoreSimulator.SimRuntime.iOS-27-2');
    expect(isWatch(UDID)).toBe(false);
    plist('com.apple.CoreSimulator.SimRuntime.watchOS-27-2');
    expect(isWatch(UDID)).toBe(true);
    vi.unstubAllEnvs();
  });

  it('presses its crown as home and turns it about a screen a step', () => {
    expect(crownRequest('crown')).toEqual({ op: 'key', page: 12, usage: 0x40 });
    expect(crownRequest('crown_up')).toEqual({ op: 'crown', delta: -20, count: 5 });
    expect(crownRequest('crownDown')).toEqual({ op: 'crown', delta: 20, count: 5 });
    expect(crownRequest('side')).toBeUndefined();
  });

  it("reads the system's alert from its walk, over the app, with each button once", () => {
    const alert = must(overTree(walk, 'com.apple.Carousel', SCREEN), 'the alert');
    const tree = overTheApp(alert, APP);
    expect(tree.windows.map((w) => w.pkg)).toEqual([APP, 'com.apple.Carousel']);
    expect(iosScreen.overApp(tree, 1)).toBe(true);
    expect(tree.nodes[0]?.c).toBe('Alert');
    const buttons = tree.nodes.filter((n) => n.c === 'Button').map((n) => n.d);
    expect(buttons).toEqual(['Don’t Allow', 'Allow']);
    expect(tree.nodes.filter((n) => n.c === 'StaticText').map((n) => n.d)).toContain(
      'Notifications may include alerts and sounds. These can be configured in Settings.',
    );
  });

  it("takes a watch's text field of no type for one by its trait, and an iPhone's read as it was", () => {
    const field = { t: String(1n << 18n), v: 'Ada', f: [2, 177, 204, 52] };
    const walked = must(
      overTree({ k: [field] }, 'com.apple.QuickboardViewService', SCREEN),
      'a tree',
    );
    expect(walked.nodes.map((n) => n.c)).toEqual(['Keyboard', 'TextField']);
    // the iPhone's own reads, which the runner's are held to, keep XCUI's type
    const r = toTree({ a: 2, k: [{ ...field, a: 0 }] }, APP, SCREEN, 0) as { tree: Tree };
    expect(r.tree.nodes[1]?.c).toBe('Other');
  });

  it('never starts a runner, and refuses by name what a watch has no meaning for', async () => {
    const simctl = { list: () => Promise.resolve([]) } as unknown as Simctl;
    const d = new WatchSimulatorDevice(UDID, simctl);
    await expect(d.audit()).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: 'a watch simulator has no runner, and this needs one',
    });
    // said at once: a read of the screen before it waited up to 30 s for a helper, for an answer known without it
    expect(started).toEqual([]);
    expect(d.agentUp).toBe(false);
    await expect(d.key('volumeUp')).rejects.toThrow('a watch simulator has no volumeUp key');
    await expect(d.openUrl()).rejects.toThrow('takes no link');
    await expect(d.setOrientation()).rejects.toThrow('does not turn');
    await expect(d.settings.willChange('orientation')).rejects.toThrow('does not turn');
    await expect(d.views()).rejects.toThrow('view probe is built for iOS');
    expect(d.web).toBeUndefined();
    expect(await d.network.paths()).toContainEqual({
      via: 'probe',
      refused: "a watch simulator's app takes no probe: each is built for iOS",
    });
    expect(() => d.holds.hold('dev.example.watch', 'frames', { lib: '/no/such', env: {} })).toThrow(
      "a watch simulator's app takes no probe: each is built for iOS",
    );
    expect((await d.hardware()).controls).toEqual(['crown', 'crownUp', 'crownDown']);
    d.close();
  });
});
