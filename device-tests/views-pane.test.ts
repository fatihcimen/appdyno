import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  selectorOfView,
  shownViews,
  viewAt,
  viewerTestBinary,
  ViewerProcess,
  type NativeView,
  type ViewerMessage,
} from '../packages/core/src/index.js';
import { androidProvider, Adb } from '../packages/driver-android/src/index.js';
import { simulatorProvider } from '../packages/driver-apple/src/index.js';
import { DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import { runHub } from '../packages/hub/src/index.js';
import { checkedOps } from '@appdyno/testing/calls.js';
import { opCaller, SIM_FIXTURE, type Call } from './helpers.js';
import { Simctl } from './workspace.js';
import { untilWithin } from './until.js';

/**
 * The Views pane in the hub's real window, kept off every screen, on a device (APPDYNO_VIEWS_DEVICE): a simulator with
 * the fixture's UIKit screen, or an Android device on the app in front, APPDYNO_VIEWS_APP named. The pane reads the
 * views as an agent's `read_screen` does; 20 real clicks on its 3D, faced straight, each choose the view the tool's read
 * draws at that point, and a view chosen shows the constraints an agent is given for it.
 */
const serial = process.env.APPDYNO_VIEWS_DEVICE ?? '';
const app = process.env.APPDYNO_VIEWS_APP ?? 'dev.appdyno.fixture';
const simulator = /^[0-9A-F-]{36}$/i.test(serial);
const main = join(import.meta.dirname, '../packages/appdyno/dist/main.js');
const POINTS = 20;
/** Points across the screen, in a row. */
const ACROSS = 4;

const until = untilWithin(60_000);
const quiet = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.runIf(serial)('the Views pane in the hub', () => {
  const told: ViewerMessage[] = [];
  const sent: Record<string, unknown>[] = [];
  let link: ViewerProcess;
  let done: Promise<number>;
  let ctx: ServerContext;
  let call: Call;

  const ok: Call = async (name, args = {}) => {
    const r = await call(name, args);
    expect(r.error ? r.text : '').toBe('');
    return r;
  };
  const poke = (m: Record<string, unknown>) => link.send({ op: 'poke', stage: serial, ...m });
  /** What the pane was told last by the name it answers to, from `from` on. */
  const answers = (from = 0) =>
    sent.slice(from).filter((m) => m.op === 'answer' && m.name === 'views');
  /** What the window asked of the hub for a view it chose. */
  const picks = (from = 0) =>
    told.slice(from).flatMap((m) => (m.op === 'control' && m.name === 'viewsPick' ? [m.at] : []));

  beforeAll(async () => {
    if (simulator) await new Simctl().install(serial, SIM_FIXTURE);
    const binary = await viewerTestBinary();
    const policy = { ...DEFAULT_POLICY, devices: new RegExp(`^${serial}$`) };
    const provider = simulator ? simulatorProvider() : androidProvider(new Adb(), {});
    ctx = new ServerContext(policy, [provider], {
      mirrorCommand: [process.execPath, main, 'mirror'],
      device: serial,
      app,
    });
    call = opCaller(checkedOps(ctx));
    done = runHub(ctx, {
      focus: false,
      behind: true,
      log: () => undefined,
      viewer: () => {
        link = new ViewerProcess(binary, ['--hub', '--behind']);
        link.onMessage((m) => told.push(m));
        const tell = link.send.bind(link);
        link.send = (m) => {
          sent.push(m);
          tell(m);
        };
        return link;
      },
    });
  }, 240_000);

  afterAll(async () => {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- unset where beforeAll failed
    link?.send({ op: 'quit' });
    await done;
    ctx.close();
  }, 120_000);

  it('reads the views, and a click on each of 20 points chooses the view the read draws there', async () => {
    const live = () => told.some((m) => m.op === 'first' && m.stage === serial);
    for (let tries = 0; !live() && tries < 18; tries++) {
      link.send({ op: 'poke', id: serial });
      await quiet(10_000);
    }
    await until('the device live in the hub', live, 180_000);
    if (simulator) {
      await ok('launch_app', { restart: true, probe: true, read: 'none' });
      await ok('open_link', { url: 'appdyno-fixture://open/uikit' });
    }
    await quiet(1_500);
    const from = sent.length;
    const asked = Date.now();
    poke({ clickOn: 'tabScreen' });
    // a segment stands once its tab's click has landed
    await quiet(500);
    poke({ clickOn: 'screenViews' });
    await until('the views read', () => answers(from).some((m) => Array.isArray(m.views)), 60_000);
    const read = answers(from).find((m) => Array.isArray(m.views));
    console.log(`views and a picture in ${String(Date.now() - asked)} ms`);
    expect(read?.ok, String(read?.text)).toBe(true);
    expect(typeof read?.picture).toBe('string');
    const views = read?.views as NativeView[];
    const tree = { views, truncated: false };
    const shown = shownViews(tree).flatMap((s, i) => (s ? [i] : []));
    console.log(
      `${String(views.length)} views, ${String(shown.length)} drawn, ${String(read?.framework)}`,
    );
    expect(shown.length).toBeGreaterThan(0);

    // 20 points across the screen, 4 by 5, each well apart from the others: a click again at the same place
    // chooses the view behind
    const screen = views[0]?.rect ?? { width: 0, height: 0 };
    const points = Array.from({ length: POINTS }, (_, k) => ({
      x: ((k % ACROSS) + 0.5) * (screen.width / ACROSS),
      y: (Math.floor(k / ACROSS) + 0.5) * (screen.height / (POINTS / ACROSS)),
    }));
    const missed: string[] = [];
    let behind = 0;
    /** The views drawn at a point, the last drawn first, as a click and each click again there choose them. */
    const drawnAt = (p: { x: number; y: number }) =>
      shown
        .filter((i) => {
          const r = views[i]?.rect;
          return !!r && p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height;
        })
        .reverse();
    for (const [k, p] of points.entries()) {
      const want = [viewAt(tree, p), ...drawnAt(p).slice(1, 2)];
      const got: unknown[] = [];
      // spread apart for half of them: faced straight, a click names the same view at any spread; and a click again
      // at the same place chooses the view behind it
      for (const _ of want) {
        const before = told.length;
        poke({ viewsAt: { ...p, spread: k % 2 } });
        await until(`a choice at ${String(p.x)},${String(p.y)}`, () => picks(before).length > 0);
        got.push(picks(before)[0]);
      }
      if (got[0] !== want[0])
        missed.push(
          `${p.x.toFixed(0)},${p.y.toFixed(0)}: ${String(got[0])}, not ${String(want[0])}`,
        );
      if (got[1] !== want[1])
        missed.push(
          `${p.x.toFixed(0)},${p.y.toFixed(0)} again: ${String(got[1])}, not ${String(want[1])}`,
        );
      behind += want.length - 1;
      // the next click at another place is a first click there
      await quiet(300);
    }
    console.log(
      `${String(POINTS - missed.length)} of ${String(POINTS)}, and ${String(behind)} clicks again; ${String(new Set(points.map((p) => viewAt(tree, p))).size)} views named by the points`,
    );
    expect(missed).toEqual([]);
    expect(points).toHaveLength(POINTS);

    // the constraints of a view chosen, as an agent reads them with a selector
    const target = simulator ? views.findIndex((v) => v.id === 'uikit_badge') : (shown.at(-1) ?? 0);
    const r = views[target]?.rect ?? { x: 0, y: 0, width: 0, height: 0 };
    // a clear layer may stand in front of it: a click again at the same place chooses the view behind, until it is
    let placed: Record<string, unknown> | undefined;
    for (let tries = 0; tries < 8 && placed?.picked !== target; tries++) {
      const before = sent.length;
      poke({ viewsAt: { x: r.x + r.width / 2, y: r.y + r.height / 2, spread: 1 } });
      await until('its constraints', () =>
        answers(before).some((m) => m.picked !== undefined && 'ok' in m),
      );
      placed = answers(before).find((m) => m.picked !== undefined && 'ok' in m);
    }
    console.log(JSON.stringify(placed));
    if (simulator) {
      expect(placed?.picked).toBe(target);
      const agent = await ok('read_screen', { views: true, selector: { id: 'uikit_badge' } });
      expect(placed?.constraints).toEqual(agent.data.views?.[0]?.constraints);
      expect(placed?.constraints).toContain('width = 44 @750');
    } else {
      // the lines the same read gives an agent: the layout parameters, or why the app has none to read
      const selector = selectorOfView(tree, target);
      const agent = await ok('read_screen', { views: true, ...(selector && { selector }) });
      expect(placed?.constraints).toEqual(agent.data.views?.[0]?.constraints);
      expect((placed?.constraints as string[] | undefined)?.length).toBeGreaterThan(0);
    }
  }, 600_000);
});
