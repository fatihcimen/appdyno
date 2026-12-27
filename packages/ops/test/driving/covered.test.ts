import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildScreen, encodePng, must, type Device, type Rect } from '@appdyno/core';
import { androidScreen } from '@appdyno/driver-android';
import type { Tree, WireNode } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { wireTree } from '@appdyno/testing/fake-agent.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { connect } from './shared.js';

/** A screen of the fixture's `covered_*` read on an emulator, as the agent sent it. */
const recorded = (name: string) =>
  JSON.parse(
    readFileSync(
      join(import.meta.dirname, '../fixtures/apps', `android-fixture-covered-${name}.json`),
      'utf8',
    ),
  ) as Tree;

const CLICKABLE = 1 | 2 | 16;
const APP = 'dev.appdyno.fixture';
const FIXTURE_APP = { defaults: { app: APP } };

/** The fake app's screen as `tree` and its picture a quarter of its size, white but for dark marks where `ink` says. */
class Pictured extends FakeDevice {
  shots = 0;
  constructor(
    tree: Tree,
    private readonly ink: Rect[] = [],
  ) {
    super();
    this.fixture = tree;
  }
  override screenshot(): ReturnType<Device['screenshot']> {
    this.shots++;
    const [w, h] = [270, 600];
    const data = new Uint8Array(w * h * 3).fill(255);
    for (const r of this.ink)
      for (let y = Math.round(r.y / 4); y < Math.round((r.y + r.height) / 4); y++)
        data.fill(
          30,
          (y * w + Math.round(r.x / 4)) * 3,
          (y * w + Math.round((r.x + r.width) / 4)) * 3,
        );
    const png = encodePng({ width: w, height: h, channels: 3, data });
    return Promise.resolve({ meta: { w, h, format: 'png', bytes: png.length }, data: png });
  }
}

/** The words of each element of the tree that has some, where they are: the marks a picture of them shows. */
const words = (tree: Tree, ...only: string[]) =>
  tree.nodes.flatMap((n) => {
    const said = n.t ?? n.d;
    const [l, t, r, b] = n.b;
    return said && (!only.length || only.includes(said))
      ? [{ x: l + 10, y: t + (b - t) / 3, width: Math.min(200, r - l - 20), height: (b - t) / 3 }]
      : [];
  });

describe('what a view drawn over it covers', () => {
  it('leaves what a persistent sheet covers out of a read, and keeps what is seen beside it', async () => {
    const tree = recorded('sheet');
    // a person sees the first row through the view over it that draws nothing
    const { call } = await connect(new Pictured(tree, words(tree)), FIXTURE_APP);
    const r = await call('read_screen');
    // beside the sheet, in it, and drawn over it by its elevation
    for (const shown of ['Result 1', 'Result 5', 'Now playing', 'PAUSE', 'COMMENTS', 'HELP'])
      expect(r.text).toContain(`"${shown}"`);
    for (const under of ['Result 6', 'Result 9', 'Result 12'])
      expect(r.text).not.toContain(`"${under}"`);
  });

  it(
    'refuses a selector or a ref to what it covers, saying what covers it',
    fakeTimed(async () => {
      const tree = recorded('sheet');
      const { call } = await connect(new Pictured(tree), FIXTURE_APP);
      const byText = await call('tap_screen', { selector: { text: 'Result 9' }, read: 'none' });
      expect(byText.text).toMatch(
        /^NOT_FOUND: text="Result 9" names @\w+ "Result 9", which is covered by @\w+ "Now playing PAUSE COMMENTS Up next", drawn over it: a touch there lands on that/,
      );
      const covered = buildScreen(tree, { port: androidScreen, appId: APP }).covered ?? [];
      const ref = must(
        covered.find((c) => c.label === 'Result 9'),
        'its entry',
      ).ref;
      const byRef = await call('tap_screen', { ref, read: 'none' });
      expect(byRef.text).toMatch(
        new RegExp(`^STALE: ${ref} "Result 9" is covered by @\\w+ "Now playing`),
      );
    }),
  );

  it(
    'leaves out a line wholly under the bar of actions at the foot, its actions between them, and refuses it',
    fakeTimed(async () => {
      const tree = recorded('toolbar');
      const { call } = await connect(new Pictured(tree, words(tree)), FIXTURE_APP);
      const r = await call('read_screen');
      expect(r.text).not.toContain('"Line 12"');
      for (const shown of ['Line 11', 'Save', 'Contents']) expect(r.text).toContain(`"${shown}"`);
      const tap = await call('tap_screen', { selector: { text: 'Line 12' }, read: 'none' });
      expect(tap.text).toMatch(
        /^NOT_FOUND: text="Line 12" names @\w+ "Line 12", which is covered by @\w+ "Save"/,
      );
    }),
  );

  it('swipes no list for what it covers: no swipe brings it out', async () => {
    const d = new Pictured(recorded('sheet'));
    const { call } = await connect(d, FIXTURE_APP);
    const r = await call('swipe_screen', { until: { text: 'Result 9' }, direction: 'up' });
    expect(r.text).toMatch(
      /^NOT_FOUND: text="Result 9" names @\w+ "Result 9", which is covered by /,
    );
    expect(d.calls.filter((c) => c.name === 'act')).toEqual([]);
  });

  describe('under a bar that slides over the list', () => {
    /** Rows 200 high in a list of the whole screen, scrolled by `at`, and a bar over its foot, drawn after it. */
    const under = (at: number, bar: [number, number]) =>
      wireTree([
        {
          c: 'androidx.recyclerview.widget.RecyclerView',
          b: [0, 0, 1080, 2400],
          f: 1 | 16 | 256,
          z: 0,
        },
        ...Array.from({ length: 30 }, (_, k) => k)
          .filter((k) => k * 200 - at < 2400 && k * 200 - at >= 0)
          .map((k) => ({
            p: 1,
            t: `Row ${k + 1}`,
            b: [0, k * 200 - at, 1080, k * 200 - at + 200] as WireNode['b'],
            f: CLICKABLE,
            z: k,
          })),
        {
          c: 'android.widget.FrameLayout',
          b: [0, bar[0], 1080, bar[1]],
          f: CLICKABLE,
          d: 'Tabs',
          z: 1,
        },
      ]);
    /** Each stroke brings the list on by `step`, and what is in front of it stays. */
    class Sliding extends Pictured {
      private at = 0;
      constructor(
        private readonly step: number,
        private readonly bar: [number, number],
        private lost = 0,
      ) {
        super(under(0, bar));
      }
      override act(...a: Parameters<FakeDevice['act']>) {
        if (this.lost-- <= 0) this.at += this.step;
        this.fixture = under(this.at, this.bar);
        return super.act(...a);
      }
    }
    const strokes = (d: FakeDevice) => d.calls.filter((c) => c.name === 'act').length;

    it(
      'goes on where what is looked for stopped behind the bar, and at once from there',
      fakeTimed(async () => {
        // row 13 stands at 2200 to 2400 after one stroke, wholly under the bar, and at 2000 after two
        const after = new Sliding(200, [2150, 2400]);
        const r = await (
          await connect(after)
        ).call('swipe_screen', { until: { text: 'Row 13' }, direction: 'up' });
        expect(r.text).toMatch(/^found .*"Row 13"/);
        expect(strokes(after)).toBeGreaterThan(1);
        const from = new Sliding(400, [2150, 2400]);
        const at = await connect(from);
        expect((await at.call('read_screen')).text).not.toContain('"Row 12"');
        const now = await at.call('swipe_screen', { until: { text: 'Row 12' }, direction: 'up' });
        expect(now.text).toMatch(/^found .*"Row 12"/);
      }),
    );

    it(
      'is not given up for one stroke that moved nothing, as one that began on the bar',
      fakeTimed(async () => {
        const d = new Sliding(200, [2150, 2400], 1);
        const r = await (
          await connect(d)
        ).call('swipe_screen', { until: { text: 'Row 12' }, direction: 'up' });
        expect(r.text).toMatch(/^found .*"Row 12"/);
      }),
    );

    it(
      'is refused where the list does not move, or goes the way that keeps it there',
      fakeTimed(async () => {
        const stuck = new Sliding(0, [2150, 2400]);
        const r = await (
          await connect(stuck)
        ).call('swipe_screen', { until: { text: 'Row 12' }, direction: 'up' });
        expect(r.text).toMatch(
          /^NOT_FOUND: text="Row 12" names @\w+ "Row 12", which is covered by /,
        );
        expect(strokes(stuck)).toBeLessThan(3);
        const down = new Sliding(-200, [2150, 2400]);
        const other = await (
          await connect(down)
        ).call('swipe_screen', { until: { text: 'Row 12' }, direction: 'down' });
        expect(other.text).toMatch(/^NOT_FOUND: .* which is covered by /);
        expect(strokes(down)).toBe(0);
      }),
    );
  });

  it('keeps what a view as large as the screen lies over where its picture shows it, and asks once', async () => {
    for (const [name, shown] of [
      ['overlay', ['Item 1', 'Item 6', 'Saved', 'UNDO']],
      ['coach', ['Place 1', 'Place 6', 'Tap anywhere to start']],
    ] as const) {
      const tree = recorded(name);
      const d = new Pictured(tree, words(tree));
      const { call } = await connect(d, FIXTURE_APP);
      for (let i = 0; i < 2; i++) {
        const r = await call('read_screen');
        for (const words of shown) expect(r.text, name).toContain(`"${words}"`);
      }
      expect(d.shots, name).toBe(1);
    }
  });

  it('leaves out a drawer kept behind the screen where its picture shows nothing of it', async () => {
    const tree = recorded('drawer');
    // the notes' own words, and the title over the drawer's
    const d = new Pictured(tree, words(tree, 'Notes', 'Note 1', 'Note 2', 'Note 3', 'NEW NOTE'));
    const { call } = await connect(d, FIXTURE_APP);
    const r = await call('read_screen');
    // the drawer's title too, though the screen over it draws words of its own there
    for (const under of ['Folders', 'Inbox', 'Trash', 'SETTINGS'])
      expect(r.text).not.toContain(`"${under}"`);
    for (const shown of ['Notes', 'Note 1', 'NEW NOTE']) expect(r.text).toContain(`"${shown}"`);
    // two pictures, which agree
    expect(d.shots).toBe(2);
  });

  it('reads a drawer over the screen at alpha 0 as not shown, as the agent tells', async () => {
    const { call } = await connect(new Pictured(recorded('faded')), FIXTURE_APP);
    const r = await call('read_screen');
    for (const under of ['Folders', 'Inbox', 'Trash', 'SETTINGS'])
      expect(r.text).not.toContain(`"${under}"`);
    for (const shown of ['Notes', 'Note 1', 'NEW NOTE']) expect(r.text).toContain(`"${shown}"`);
  });
});

describe('a touch on what a bar drawn over it has the middle of', () => {
  /** A sheet's row that runs on under a bar of actions, which the tree gives first and draws last, by `z`. */
  const underBar = (bar: number, sheet: number) => {
    const action = (words: string, n: number, left: number) => [
      { p: 1, b: [left, 2190, left + 360, 2337], f: CLICKABLE, z: n, c: 'android.view.ViewGroup' },
      { p: 1 + n * 2, t: words, b: [left + 100, 2290, left + 260, 2326], z: 1 },
    ];
    return wireTree([
      { p: 0, b: [0, 2190, 1080, 2400], z: bar },
      { p: 0, b: [0, 1700, 1080, 2400], z: sheet },
      ...action('Route', 1, 0),
      ...action('Keep', 2, 360),
      ...action('Share', 3, 720),
      { p: 2, b: [0, 2253, 1080, 2379], f: CLICKABLE, z: 1, c: 'android.view.ViewGroup' },
      { p: 9, t: 'site.example', b: [140, 2280, 1040, 2340], z: 1 },
    ] as Partial<WireNode>[]);
  };
  const tap = async (tree: Tree) => {
    const { call } = await connect(new Pictured(tree, words(tree)), FIXTURE_APP);
    return (await call('tap_screen', { selector: { text: 'site.example' }, read: 'none' })).text;
  };

  it('says whose it is by what the tree draws last, wherever the tree gives the bar', async () => {
    expect(await tap(underBar(2, 1))).toMatch(
      /^tapped @\w+ "site.example", whose middle is @\w+ "Keep"'s, which may take the touch/,
    );
    // drawn under the sheet, the bar takes nothing of it
    expect(await tap(underBar(1, 2))).toMatch(/^tapped @\w+ "site.example"(?!, whose)/);
  });
});

describe('a touch on a control the app has turned off', () => {
  const button = (f: number, label = 1 | 16) =>
    wireTree([
      { p: 0, b: [95, 2158, 985, 2284], f, c: 'android.view.View', z: 1 },
      { p: 1, t: 'Continue', b: [451, 2192, 629, 2250], f: label, z: 1 },
    ] as Partial<WireNode>[]);
  const tap = async (tree: Tree) => {
    const { call } = await connect(new Pictured(tree, words(tree)));
    return (await call('tap_screen', { selector: { text: 'Continue' }, read: 'none' })).text;
  };

  it('says that it is not enabled, as nothing comes of it', async () => {
    expect(await tap(button(1 | 2))).toMatch(/^tapped @\w+ "Continue", which is not enabled$/);
    expect(await tap(button(CLICKABLE))).toMatch(/^tapped @\w+ "Continue"$/);
    // words drawn as off in a row that takes the touch are no control turned off
    expect(await tap(button(CLICKABLE, 1))).toMatch(/^tapped @\w+ "Continue"$/);
  });
});
