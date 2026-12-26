import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  must,
  viewerTestBinary,
  ViewerProcess,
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
 * Each pane of the hub's Inspector a person reads a device by, in its real window kept off every screen, on our own
 * emulator (APPDYNO_ANDROID_SERIAL) or simulator (APPDYNO_IOS_UDID) with the fixture in front: each comes to what it
 * shows within its time, not to an empty or waiting state, by the words the window says it shows: its snapshot with no
 * file, which captures nothing of the screen. Each pane is timed the first time it is shown, from the click on its tab,
 * as what a pane shows stays as it was when it is shown again; Performance, which the Inspector opens on, from the
 * fixture's launch. APPDYNO_PANES_WORDS names a folder for the words each pane came to.
 */
const serial = process.env.APPDYNO_ANDROID_SERIAL ?? process.env.APPDYNO_IOS_UDID ?? '';
const android = !!process.env.APPDYNO_ANDROID_SERIAL;
const kept = process.env.APPDYNO_PANES_WORDS ?? '';
const APP = 'dev.appdyno.fixture';
/** The fixture's name, as a list of apps shows it. */
const LABEL = 'appdyno fixture';
const LIVE_MS = 180_000;
/** How often the window is looked at while a pane comes. */
const LOOK_MS = 400;

/** What the Inspector shows: the words at its side of the window. */
type Words = string[];
/**
 * A pane by its tab and, where the tab holds more than one, its segment; what tells it came to its content in the words
 * it shows, and how long it may take.
 */
type Pane = { tab: string; segment?: string; ms: number; shows: (w: Words) => boolean };
const PANES: readonly Pane[] = [
  // the fixture's readings, as a measure of it is offered
  {
    tab: 'tabPerformance',
    ms: 5_000,
    shows: (w) =>
      w.includes(`Measuring restarts ${LABEL}, or the app a flow names.`) &&
      w.some((t) => /^\d+ MB$/.test(t)),
  },
  // read, and none of the other platform's rows: its first ask opens the window's session, which starts the device agent
  {
    tab: 'tabDevice',
    ms: 15_000,
    shows: (w) =>
      w.includes('Dark Mode') &&
      !w.includes('Reading the device') &&
      !w.includes(android ? 'Liquid Glass Opacity' : 'Doze'),
  },
  // a simulator lists the system's apps too, by their ids, which stand before the fixture's
  {
    tab: 'tabDevice',
    segment: 'deviceApps',
    ms: 5_000,
    shows: (w) => w.includes(LABEL) || w.some((t) => t.includes(' · ')),
  },
  // with no capture running, what starts one, which only the hub's answer offers
  { tab: 'tabNetwork', ms: 5_000, shows: (w) => w.includes('Start') },
  {
    tab: 'tabData',
    ms: 10_000,
    shows: (w) => w.some((t) => (android ? /^(files|cache)$/ : /^(Documents|Library)$/).test(t)),
  },
  // a line of the app's log under the pane's own words, which name the app: Clear is a symbol, with no word to find
  {
    tab: 'tabLogs',
    ms: 10_000,
    shows: (w) => {
      const head = w.findIndex((said) => /^The log of .+, as it comes$/.test(said));
      return head > 0 && w.length > head + 1;
    },
  },
  {
    tab: 'tabScreen',
    segment: 'screenAccessibility',
    ms: 15_000,
    // the head of check_screen's own answer, in the pane's words
    shows: (w) =>
      w.includes('WCAG 2.2 AA') &&
      w.some((t) => /^\d+ of 55 criteria tested\. Not a conformance result\.$/.test(t)) &&
      w.some((t) => /^\d+ failed, \d+ to check by hand$/.test(t)),
  },
  // after Accessibility, which its tab shows first
  {
    tab: 'tabScreen',
    segment: 'screenViews',
    ms: 20_000,
    shows: (w) => w.some((t) => /^\d+ views( drawn$|\. Most are drawn by )/.test(t)),
  },
];

type Part = { text: string; kind?: string; x: number; y: number; h: number };
/** The Inspector's tabs, each a symbol alone but the chosen one, which says its name, and how far in they begin. */
const TABS = 7;
const TABS_INSET = 10;
/**
 * The Inspector's left edge, by its row of tabs: its width is a person's to drag, 320 to 560 points, and a cut at one
 * width left out what a wider one shows at its edge. Without the row there is no Inspector, and no word of it.
 */
const inspectorEdge = (parts: Part[]) => {
  const rows = new Map<string, Part[]>();
  for (const p of parts) {
    const row = `${String(p.y)} ${String(p.h)}`;
    rows.set(row, [...(rows.get(row) ?? []), p]);
  }
  const tabs = [...rows.values()].find(
    (row) => row.length === TABS && row.filter((p) => p.kind === 'symbol').length === TABS - 1,
  );
  return tabs ? Math.min(...tabs.map((p) => p.x)) - TABS_INSET : Infinity;
};

const until = untilWithin(60_000);
const quiet = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.runIf(serial)("the hub's Inspector, pane by pane", () => {
  const told: ViewerMessage[] = [];
  const sent: Record<string, unknown>[] = [];
  let link: ViewerProcess;
  let done: Promise<number>;
  let ctx: ServerContext;
  let call: Call;
  let launched = 0;

  const ok: Call = async (name, args = {}) => {
    const r = await call(name, args);
    expect(r.error ? r.text : '').toBe('');
    return r;
  };
  /** The words the window shows in its Inspector, as its snapshot with no file says them. */
  const words = async () => {
    const from = told.length;
    link.send({ op: 'snapshot', file: '' });
    await until('a snapshot', () => told.slice(from).some((m) => m.op === 'snapped'));
    const parts = (
      told.slice(from).find((m) => m.op === 'snapped') as unknown as {
        parts: Part[];
      }
    ).parts;
    const edge = inspectorEdge(parts);
    return parts.filter((p) => p.x >= edge && p.text).map((p) => p.text);
  };
  /** From `asked` to the first look that shows its content: its time, or none where it never did. */
  const lookFor = async ({ tab: clicked, segment, ms, shows }: Pane, asked: number) => {
    const tab = segment ?? clicked;
    let seen: Words = [];
    while (Date.now() - asked < ms + 10_000) {
      seen = await words();
      if (shows(seen)) break;
      await quiet(LOOK_MS);
    }
    if (kept) {
      const name = `panes-${android ? 'android' : 'ios'}-${tab.replace(/^tab|^screen|^device/, '').toLowerCase()}`;
      writeFileSync(join(kept, `${name}.json`), JSON.stringify(seen, null, 1));
    }
    return { tab, took: shows(seen) ? Date.now() - asked : undefined, ms, seen };
  };
  /** A pane shown the first time, by a click on its tab, then its segment, as a person's. */
  const walk = async (pane: Pane) => {
    const asked = Date.now();
    for (const clickOn of pane.segment ? [pane.tab, pane.segment] : [pane.tab]) {
      const from = told.length;
      link.send({ op: 'poke', stage: serial, clickOn });
      await until(`the ${clickOn} click`, () => told.slice(from).some((m) => m.op === 'clicked'));
      // a segment stands once its tab's click has landed
      if (clickOn !== pane.segment && pane.segment) await quiet(300);
    }
    return lookFor(pane, asked);
  };

  beforeAll(async () => {
    if (kept) mkdirSync(kept, { recursive: true });
    if (!android) await new Simctl().install(serial, SIM_FIXTURE);
    const binary = await viewerTestBinary();
    const policy = { ...DEFAULT_POLICY, devices: new RegExp(`^${serial}$`) };
    ctx = new ServerContext(
      policy,
      [android ? androidProvider(new Adb(), {}) : simulatorProvider()],
      {
        device: serial,
        app: APP,
      },
    );
    call = opCaller(checkedOps(ctx));
    done = runHub(ctx, {
      focus: false,
      behind: true,
      log: () => undefined,
      viewer: () => {
        link = new ViewerProcess(binary, ['--hub', '--behind']);
        link.onMessage((m) => told.push(m));
        const send = link.send.bind(link);
        link.send = (m) => {
          sent.push(m);
          send(m);
        };
        return link;
      },
    });
    await until('the hub', () => sent.some((m) => m.op === 'hub'));
    const live = () => told.some((m) => m.op === 'first' && m.stage === serial);
    for (let tries = 0; !live() && tries < 18; tries++) {
      link.send({ op: 'poke', id: serial });
      await quiet(10_000);
    }
    await until('the device live in the hub', live, LIVE_MS);
    // the fixture in front, on a screen of views: on a simulator with the view probe in it, which reads them
    await ok('launch_app', { restart: true, read: 'none', ...(!android && { probe: true }) });
    if (!android) await ok('open_link', { url: 'appdyno-fixture://open/uikit' });
    launched = Date.now();
  }, LIVE_MS + 240_000);

  afterAll(async () => {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- unset where beforeAll failed
    link?.send({ op: 'quit' });
    await done;
    ctx.close();
  }, 120_000);

  it('shows each pane its content within its time, each the first time it is shown', async () => {
    const [performance, ...others] = PANES;
    // the Inspector opens on Performance, whose readings of the fixture run from its launch
    const walked = [await lookFor(must(performance, 'the Performance pane'), launched)];
    for (const pane of others) walked.push(await walk(pane));
    console.log(
      walked
        .map(
          (p) =>
            `${p.tab}: ${p.took === undefined ? 'none' : `${String(p.took)} ms`} of ${String(p.ms)}`,
        )
        .join('\n'),
    );
    expect(
      walked
        .filter((p) => p.took === undefined || p.took > p.ms)
        .map((p) => `${p.tab}: ${p.seen.join(' | ')}`),
    ).toEqual([]);
  }, 600_000);

  // a frame whose one text the fixture never shows, compared by the hub as `check_screen` `design` compares it
  it("compares the screen with a frame's file in the Design pane, and lists what the screen is missing", async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'appdyno-panes-design-')), 'probe.json');
    writeFileSync(
      file,
      JSON.stringify({
        frame: { name: 'Probe', width: 393, height: 852 },
        nodes: [
          { id: '1:2', type: 'TEXT', x: 24, y: 100, w: 300, h: 34, text: 'Never on this screen' },
        ],
      }),
    );
    const asked = Date.now();
    link.send({ op: 'poke', stage: serial, design: file });
    const seen = await lookFor(
      {
        tab: 'screenDesign',
        ms: 15_000,
        // a difference's row says its words and what stands apart beneath them, as one part
        shows: (w) =>
          w.some((t) => t.startsWith('“Probe” on ')) &&
          w.some((t) => t.split('\n')[0] === '“Never on this screen”'),
      },
      asked,
    );
    expect(seen.took !== undefined && seen.took <= 15_000 ? [] : seen.seen).toEqual([]);
  }, 60_000);
});
