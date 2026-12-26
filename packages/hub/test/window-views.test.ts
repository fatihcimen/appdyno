import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  NoViewProbe,
  pause,
  reportProgress,
  type DartVmReach,
  type Screen,
  type ViewTree,
} from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { servedVm } from '@appdyno/testing/dart-vm.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { windowSends } from '../src/window-sends.js';
import { VIEWS_SAY, windowViews } from '../src/window-views.js';

const TREE: ViewTree = {
  truncated: false,
  views: [
    { class: 'UIWindow', rect: { x: 0, y: 0, width: 402, height: 874 } },
    { class: 'UIView', rect: { x: 16, y: 116, width: 370, height: 724 }, parent: 0 },
    { class: 'UIView', rect: { x: 342, y: 794, width: 44, height: 22 }, id: 'badge', parent: 1 },
  ],
};
const PLACED = ['width = 44 @750', 'trailing = superview.trailing - 16 @1000'];
const PNG = Buffer.from('a picture of the screen');

describe("a window's Views pane", () => {
  let state: string;
  beforeEach(() => {
    state = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
    process.env.APPDYNO_STATE_DIR = state;
  });
  afterEach(() => rmSync(state, { recursive: true, force: true }));

  /** A simulator's views as a fake: the view a read names carries its constraints. */
  const paneOn = (views: (at?: number) => Promise<ViewTree>) => {
    const asked: (number | undefined)[] = [];
    const device = Object.assign(new FakeDevice(), {
      views: (at?: number) => (asked.push(at), views(at)),
    });
    Object.defineProperty(device, 'platform', { value: 'ios' });
    let shot = 0;
    device.mirror = {
      ...device.mirror,
      screenshot: () => (shot++, Promise.resolve({ data: PNG, format: 'png' })),
    };
    const told: Record<string, unknown>[] = [];
    const session = () => ({ tell: (m: Record<string, unknown>) => void told.push(m) });
    const sends = windowSends(new ServerContext(DEFAULT_POLICY, []), device, session);
    const state = { recording: false, measuring: false, screen: '', words: '' };
    const pane = windowViews(device, session, sends.call, {
      recording: () => state.recording,
      measuring: () => state.measuring,
      // the screen as the window's follower read it last, by its layout's hash and its words
      latest: () =>
        state.screen
          ? ({ hash: state.screen, list: [{ label: state.words }] } as unknown as Screen)
          : undefined,
    });
    const last = async () => {
      await expect.poll(() => told.some((m) => 'ok' in m), { timeout: 6_000 }).toBe(true);
      const answer = told.find((m) => 'ok' in m);
      told.length = 0;
      return answer;
    };
    return { pane, told, asked, last, state, device, shots: () => shot };
  };
  const placing = (at?: number) =>
    Promise.resolve({
      ...TREE,
      views: TREE.views.map((v, i) => (i === at ? { ...v, constraints: PLACED } : v)),
    });

  it("reads the app's views as read_screen does when it shows, with a picture of the screen only this user reads", async () => {
    const { pane, told, last } = paneOn(placing);
    expect(pane.onWindow({ op: 'paneWatch', pane: 'views', on: true })).toBe(true);
    expect(told[0]).toEqual({ op: 'answer', name: 'views', line: 'Reading the views' });
    const answer = await last();
    expect(answer).toMatchObject({ op: 'answer', name: 'views', ok: true, platform: 'ios' });
    // when it read, which the pane says
    expect(Math.abs(Number(answer?.read) - Date.now())).toBeLessThan(3_000);
    expect((answer?.views as unknown[] | undefined)?.length).toBe(3);
    const picture = String(answer?.picture);
    expect(statSync(picture).mode & 0o777).toBe(0o600);
    // hidden from view, it reads nothing
    expect(pane.onWindow({ op: 'paneWatch', pane: 'views', on: false })).toBe(true);
    expect(pane.onWindow({ op: 'paneWatch', pane: 'logs', on: true })).toBe(false);
    pane.end();
    expect(() => statSync(picture)).toThrow();
  });

  it('gives the constraints of the view a person picks, by the selector an agent would send', async () => {
    const { pane, asked, last } = paneOn(placing);
    pane.onWindow({ op: 'paneWatch', pane: 'views', on: true });
    await last();
    asked.length = 0;
    pane.onWindow({ op: 'control', name: 'viewsPick', at: 2 });
    expect(await last()).toMatchObject({
      picked: 2,
      ok: true,
      constraints: PLACED,
      rect: TREE.views[2]?.rect,
    });
    // the screen, the views, then the one view with its constraints
    expect(asked).toEqual([undefined, 2]);
    pane.onWindow({ op: 'control', name: 'viewsPick', at: 9 });
    expect(await last()).toMatchObject({ picked: 9, ok: false, text: 'That view is not shown' });
  });

  /** The app in front, and the apps that are the person's own. */
  const fronting = (device: FakeDevice, front: string) =>
    Object.assign(device, {
      frontApp: () => Promise.resolve(front),
      apps: { ...device.apps, listApps: () => Promise.resolve([{ id: 'dev.app' }]) },
    });

  it('offers to start the app again with the probe in it, where it has none', async () => {
    const { pane, last, device } = paneOn(() =>
      Promise.reject(new NoViewProbe('dev.app runs without the view probe')),
    );
    fronting(device, 'dev.app');
    pane.onWindow({ op: 'paneWatch', pane: 'views', on: true });
    // in a person's words: the probe's own named the app by its id and how its bundle was looked through
    expect(await last()).toMatchObject({
      ok: false,
      text: VIEWS_SAY.probe,
      views: [],
      probe: true,
    });
  });

  it('keeps its button where the app would not start again, to be pressed once more', async () => {
    const { pane, last, device } = paneOn(placing);
    fronting(device, 'dev.app');
    Object.assign(device.apps, {
      appState: () => Promise.resolve('stopped'),
      launchWith: () => Promise.reject(new Error('the app did not come to the front')),
    });
    pane.onWindow({ op: 'control', name: 'viewsProbe' });
    const answer = await last();
    expect(answer).toMatchObject({ ok: false, views: [], probe: true });
    expect(answer?.text).toContain('the app did not come to the front');
  });

  it("offers no probe for an app that is not the person's own, as the system's, and says what reads views", async () => {
    const { pane, last, device } = paneOn(() =>
      Promise.reject(new NoViewProbe('com.apple.Preferences runs without the view probe')),
    );
    fronting(device, 'com.apple.Preferences');
    pane.onWindow({ op: 'paneWatch', pane: 'views', on: true });
    const answer = await last();
    expect(answer).toMatchObject({ ok: false, text: VIEWS_SAY.none, views: [] });
    expect(answer).not.toHaveProperty('probe');
  });

  it("lists a Flutter app's own widgets as the read gives them, with no view probe in it", async () => {
    const served = await servedVm();
    try {
      const { pane, last, device } = paneOn(() =>
        Promise.reject(
          new NoViewProbe(
            'dev.app runs without the view probe; app-level, by its bundle: Flutter',
            'Flutter',
          ),
        ),
      );
      const web = {
        pages: () => Promise.resolve([]),
        evaluate: () => Promise.resolve(),
        dartVm: ((_app, f) => f(served.vm)) satisfies DartVmReach,
      };
      Object.assign(device, { web });
      pane.onWindow({ op: 'paneWatch', pane: 'views', on: true });
      const answer = await last();
      // the screen's size marks a widget, as no view gives it
      expect(answer).toMatchObject({
        ok: true,
        views: [],
        framework: 'Flutter',
        screen: { w: 1080, h: 2400 },
      });
      expect((answer?.widgets as { type: string }[] | undefined)?.[0]).toEqual({
        type: 'FixtureApp',
        source: 'main.dart:13',
      });
    } finally {
      await served.close();
    }
  });

  it('says a view the screen moved since the read is gone from where it was, not what is there now', async () => {
    let moved = false;
    const { pane, last } = paneOn(async (at) => {
      const tree = await placing(at);
      // the badge moved up as the screen changed, its place among the views of its class the same
      return moved
        ? {
            ...tree,
            views: tree.views.map((v, i) => (i === 2 ? { ...v, rect: { ...v.rect, y: 600 } } : v)),
          }
        : tree;
    });
    pane.onWindow({ op: 'paneWatch', pane: 'views', on: true });
    await last();
    moved = true;
    pane.onWindow({ op: 'control', name: 'viewsPick', at: 2 });
    expect(await last()).toMatchObject({ picked: 2, ok: false, text: VIEWS_SAY.changed });
  });

  it('reads nothing while a measure runs, and starts no app again while a recording runs', async () => {
    const { pane, told, asked, state } = paneOn(placing);
    state.measuring = true;
    pane.onWindow({ op: 'paneWatch', pane: 'views', on: true });
    await expect
      .poll(() => told)
      .toEqual([{ op: 'answer', name: 'views', ok: false, text: VIEWS_SAY.measuring, views: [] }]);
    expect(asked).toEqual([]);
    told.length = 0;
    state.measuring = false;
    state.recording = true;
    pane.onWindow({ op: 'control', name: 'viewsProbe' });
    await expect
      .poll(() => told)
      .toEqual([
        {
          op: 'answer',
          name: 'views',
          ok: false,
          text: VIEWS_SAY.recording,
          views: [],
          probe: true,
        },
      ]);
    told.length = 0;
    state.measuring = true;
    state.recording = false;
    pane.onWindow({ op: 'control', name: 'viewsProbe' });
    // the button that asked stays: it is pressed again once the measure ends
    await expect
      .poll(() => told)
      .toEqual([
        {
          op: 'answer',
          name: 'views',
          ok: false,
          text: VIEWS_SAY.measuring,
          views: [],
          probe: true,
        },
      ]);
  });

  it('reads the screen a measure ended on by itself, though it was shown while the measure ran', async () => {
    const { pane, asked, last, state } = paneOn(placing);
    state.measuring = true;
    state.screen = 'home';
    pane.onWindow({ op: 'paneWatch', pane: 'views', on: true });
    expect(await last()).toMatchObject({ ok: false, text: VIEWS_SAY.measuring });
    await pause(1_600);
    expect(asked).toEqual([]);
    state.measuring = false;
    expect(await last()).toMatchObject({ ok: true, views: TREE.views });
    expect(asked).toHaveLength(1);
    pane.end();
  });

  it('reads the views again by itself once a screen that changed stands still, while it shows, and never hidden', async () => {
    // the settings screen has a view fewer than home
    const on = { screen: 'home' };
    const { pane, asked, last, told, state } = paneOn(async (at) => {
      const tree = await placing(at);
      return on.screen === 'home' ? tree : { ...tree, views: tree.views.slice(0, 2) };
    });
    state.screen = 'home';
    pane.onWindow({ op: 'paneWatch', pane: 'views', on: true });
    await last();
    // the screen it read is not read again
    await pause(1_600);
    expect(asked).toHaveLength(1);
    state.screen = on.screen = 'settings';
    await expect.poll(() => told.some((m) => 'ok' in m), { timeout: 6_000 }).toBe(true);
    // what the pane showed stands until the new read answers: no "Reading the views" over it
    expect(told.filter((m) => 'line' in m)).toEqual([]);
    expect(told.find((m) => 'ok' in m)).toMatchObject({ ok: true });
    told.length = 0;
    expect(asked).toHaveLength(2);
    pane.onWindow({ op: 'paneWatch', pane: 'views', on: false });
    state.screen = 'safari';
    await pause(1_600);
    expect(asked).toHaveLength(2);
    expect(told).toEqual([]);
    pane.end();
  });

  it('reads the views again where only the words changed, as a counter that ticks: the layout the same', async () => {
    // a label's text, as the read gives it, is what the screen's words say
    const on = { words: 'Count 1' };
    const { pane, asked, last, state } = paneOn(async (at) => {
      const tree = await placing(at);
      return { ...tree, views: tree.views.map((v, i) => (i === 0 ? { ...v, text: on.words } : v)) };
    });
    state.screen = 'home';
    state.words = on.words;
    pane.onWindow({ op: 'paneWatch', pane: 'views', on: true });
    await last();
    await pause(1_600);
    expect(asked).toHaveLength(1);
    state.words = on.words = 'Count 2';
    await expect.poll(() => asked.length, { timeout: 6_000 }).toBe(2);
    const answer = await last();
    expect(JSON.stringify(answer)).toContain('Count 2');
    pane.end();
  });

  it('says nothing more once a read answered, though what the read began goes on, as a runner starting', async () => {
    const { pane, told, last } = paneOn((at) => {
      setTimeout(() => reportProgress('Starting the iOS runner'), 200);
      return placing(at);
    });
    pane.onWindow({ op: 'paneWatch', pane: 'views', on: true });
    expect(await last()).toMatchObject({ ok: true });
    await pause(400);
    // the answer stands: a line after it would put "Starting the iOS runner" over the views read
    expect(told).toEqual([]);
  });

  it('tells only a new picture of a read by itself that found the views it told: the view chosen and its constraints stay', async () => {
    const { pane, asked, last, told, state, shots } = paneOn(placing);
    state.screen = 'list';
    pane.onWindow({ op: 'paneWatch', pane: 'views', on: true });
    await last();
    pane.onWindow({ op: 'control', name: 'viewsPick', at: 2 });
    expect(await last()).toMatchObject({ picked: 2, ok: true });
    // a clock or a spinner changed the screen; its views are the same
    state.screen = 'list, a second later';
    await expect.poll(() => asked.length, { timeout: 6_000 }).toBe(3);
    // when they were read, that the pane says it follows the screen, and the screen as it is now
    await expect
      .poll(() => told, { timeout: 6_000 })
      .toEqual([
        {
          op: 'answer',
          name: 'views',
          read: expect.any(Number) as number,
          picture: expect.any(String) as string,
        },
      ]);
    await pause(300);
    expect(told).toHaveLength(1);
    expect(shots()).toBe(2);
    pane.end();
  });

  it("takes the picture anew where words a view draws by itself changed, as SwiftUI's text, which no view read carries", async () => {
    // the counter's words are in the screen's list, and in none of the views the probe reads
    const { pane, asked, last, told, state, shots } = paneOn(placing);
    state.screen = 'ticker';
    state.words = 'Ticker: 1';
    pane.onWindow({ op: 'paneWatch', pane: 'views', on: true });
    await last();
    expect(shots()).toBe(1);
    state.words = 'Ticker: 2';
    await expect.poll(() => asked.length, { timeout: 6_000 }).toBe(2);
    await expect.poll(() => told.find((m) => 'picture' in m), { timeout: 6_000 }).toBeTruthy();
    expect(shots()).toBe(2);
    pane.end();
  });
});
