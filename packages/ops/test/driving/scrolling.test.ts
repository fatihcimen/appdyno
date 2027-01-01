import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { must, type Screen } from '@appdyno/core';
import { type ActParams, type Tree } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { iosScreen } from '@appdyno/driver-apple';
import { FakeDevice, WithKeyboard } from '@appdyno/testing/fake-device.js';
import { SCREENS } from '@appdyno/testing/fake-screens.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { scrollArea, strokeCentre } from '../../src/scrollables.js';
import { connect, act, ScrollingList } from './shared.js';

/** A dialog over the whole of the app, as the agent read it on a device. */
const DIALOG = join(import.meta.dirname, '../fixtures/apps/android-fixture-dialog.json');

/** An app's own alert on a simulator, whose title and buttons are each a scroll view by their type. */
const ALERT = join(
  import.meta.dirname,
  '../../../driver-apple/test/fixtures/ios-screens/dialog-alert.json',
);

type Bounds = [number, number, number, number];

/** A half-height sheet over a list, on iOS: a stroke down at its top closes it, one up makes it as tall as the page. */
class OverSheet extends FakeDevice {
  sheet: 'half' | 'tall' | 'closed' = 'half';
  scrolls = true;
  strokes = 0;
  override current(): Tree {
    const all: Bounds = [0, 0, 402, 874];
    const box: Bounds = this.sheet === 'half' ? [8, 415, 394, 866] : [0, 62, 402, 874];
    const words = this.sheet === 'closed' ? 'Row' : 'Choice';
    const node = (p: number, c: string, b: Bounds, more = {}) => ({
      p,
      w: 0,
      c,
      b,
      f: 17,
      ...more,
    });
    return {
      windows: [{ type: 1, pkg: 'dev.app', layer: 1, active: true, focused: true, b: all }],
      nodes: [
        node(-1, 'Application', all),
        node(0, 'Window', all),
        node(1, 'Other', this.sheet === 'closed' ? all : [-402, -874, 804, 1748], {
          ...(this.sheet === 'half' && { id: 'PopoverDismissRegion' }),
        }),
        node(1, this.scrolls ? 'CollectionView' : 'Other', box, {
          f: this.scrolls ? 17 | 256 : 17,
        }),
        ...[1, 2, 3].map((n) =>
          node(3, 'StaticText', [24, box[1] + 60 * n, 378, box[1] + 60 * n + 40], {
            d: `${words} ${n}`,
          }),
        ),
      ],
      hash: this.sheet,
      truncated: false,
      elapsedMs: 1,
    };
  }
  override async act(action: ActParams, opts = {}) {
    if (action.kind === 'gesture') {
      this.strokes++;
      const p = must(action.pointers[0], 'a path');
      const down = must(p.at(-1), 'its end').y > must(p[0], 'its start').y;
      if (down) this.sheet = 'closed';
      else if (this.sheet === 'half') this.sheet = 'tall';
    }
    return super.act(action, opts);
  }
}

/** A page with a row across it that only a finger on it moves, and a banner above that changes by itself. */
class SidewaysRow extends FakeDevice {
  offset = 0;
  ticks = 0;
  strokes = 0;
  override current(): Tree {
    SCREENS.row = [
      { t: `Banner ${this.ticks++}`, b: [0, 100, 1080, 300] },
      ...Array.from({ length: 10 }, (_, i) => ({
        t: `Fruit ${i + 1}`,
        b: [300 * i - this.offset, 800, 300 * i - this.offset + 280, 1000] as Bounds,
      })).filter((r) => r.b[2] > 0 && r.b[0] < 1080),
      { c: 'android.widget.HorizontalScrollView', b: [0, 800, 1080, 1000], f: 17 | 256 },
    ];
    this.screen = 'row';
    return super.current();
  }
  override async act(action: ActParams, opts = {}) {
    if (action.kind === 'gesture') {
      this.strokes++;
      const p = must(action.pointers[0], 'a path');
      const [start] = p;
      const end = p.at(-1);
      if (start && end && start.y >= 800 && start.y <= 1000)
        this.offset = Math.max(this.offset + start.x - end.x, 0);
    }
    return super.act(action, opts);
  }
}

const WONDERS = ['Great Wall', 'Petra', 'Colosseum', 'Chichen Itza', 'Machu Picchu', 'Taj Mahal'];

/**
 * Cards drawn as one picture, as Wonderous's on an iOS simulator: no element says it scrolls, nothing listed lies on
 * the screen's middle, and a stroke anywhere turns one card, whose words change in place, up to the last.
 */
class Carousel extends FakeDevice {
  card = 0;
  override current(): Tree {
    const name = must(WONDERS[this.card], 'a card');
    SCREENS.cards = [
      { t: 'Open main menu', b: [40, 180, 170, 310] },
      { t: name, b: [240, 1660, 840, 1960] },
      { t: `wonder ${this.card + 1} of ${WONDERS.length}.`, b: [0, 2000, 1080, 2080] },
      { t: `Explore details about ${name}.`, b: [470, 2060, 610, 2280] },
    ];
    this.screen = 'cards';
    return super.current();
  }
  override async act(action: ActParams, opts = {}) {
    if (action.kind === 'gesture') {
      const p = must(action.pointers[0], 'a path');
      const by = Math.sign(must(p[0], 'its start').x - must(p.at(-1), 'its end').x);
      this.card = Math.min(Math.max(this.card + by, 0), WONDERS.length - 1);
    }
    return super.act(action, opts);
  }
}

describe('scroll_to', () => {
  const ListDevice = ScrollingList;

  it('moves a row across the page with a finger on the row', async () => {
    const d = new SidewaysRow();
    const { call } = await connect(d);
    const r = await call('swipe_screen', {
      until: { text: 'Fruit 9' },
      direction: 'left',
      x: 540,
      y: 900,
    });
    expect(r.text).toMatch(/found .*"Fruit 9"/);
  });

  it('says of a row it did not move that it did not, whatever else changes on the screen', async () => {
    const d = new SidewaysRow();
    const { call } = await connect(d);
    const r = await call('swipe_screen', {
      until: { text: 'Fruit 9' },
      direction: 'right',
      x: 540,
      y: 900,
      maxSwipes: 8,
    });
    expect(r.error).toBe(true);
    expect(r.text).toContain('the list did not move after 2 swipes, so this is its start: ');
    expect(d.strokes).toBeLessThan(8);
  });

  it('says of a list swiped down at its top which way shows what is below', async () => {
    class Said extends ScrollingList {
      override current(): Tree {
        const t = super.current();
        t.nodes.push({
          p: -1,
          w: 0,
          c: 'android.widget.ListView',
          b: [0, 0, 1080, 2400],
          f: 17 | 256,
        });
        return t;
      }
    }
    const { call } = await connect(new Said());
    // `down` is the finger's way, and asked for by one who means to go down the list
    const r = await call('swipe_screen', { until: { text: 'Row 25' }, direction: 'down' });
    expect(r.data.code).toBe('NOT_FOUND');
    expect(r.text).toContain(
      'the list did not move after 2 swipes, so this is its top: a swipe down shows what is above',
    );
    expect(r.text).toContain('\nhint: swipe up, or give x and y on the list');
    const on = await call('swipe_screen', { until: { text: 'Row 25' }, direction: 'up' });
    expect(on.error, on.text).toBe(false);
  });

  it('turns cards with nothing listed on the finger’s line, by what changes on the screen', async () => {
    const d = new Carousel();
    const { call } = await connect(d);
    const r = await call('swipe_screen', { until: { text: 'Machu Picchu' }, direction: 'left' });
    expect(r.text).toMatch(/found .*"Machu Picchu" .* after 4 swipes/);
    const back = await call('swipe_screen', { until: { text: 'Petra' }, direction: 'right' });
    expect(back.text).toMatch(/found .*"Petra" .* after 3 swipes/);
  });

  it('says of cards turned to their last that they did not move, with nothing listed on the finger’s line', async () => {
    const d = new Carousel();
    const { call } = await connect(d);
    const r = await call('swipe_screen', {
      until: { text: 'Christ the Redeemer' },
      direction: 'left',
      maxSwipes: 20,
    });
    expect(r.error).toBe(true);
    expect(r.text).toContain('the list did not move after 7 swipes, so this is its end');
  });

  it('says where nothing moved that nothing says it scrolls, and names what is open over the app', async () => {
    const { call } = await connect(new FakeDevice());
    const r = await call('swipe_screen', { until: { text: 'Nowhere' } });
    expect(r.text).toContain(
      'NOT_FOUND: text="Nowhere" not found: 2 swipes moved nothing, and nothing on this screen says it scrolls; nearest: ',
    );
    expect(r.text).not.toContain('its end');
    const once = await call('swipe_screen', { until: { text: 'Nowhere' }, maxSwipes: 1 });
    expect(once.text).toContain(
      '1 swipe moved nothing, and nothing on this screen says it scrolls',
    );
    const by = await call('swipe_screen', { direction: 'up', distance: 600, exact: true });
    expect(by.text).toContain(
      'scrolled up 0 of 600 in 1 stroke: 1 swipe moved nothing, and nothing on this screen says it scrolls',
    );
  });

  it('sends no swipe past a dialog, which a touch outside it would close', async () => {
    const d = new FakeDevice();
    d.fixture = JSON.parse(readFileSync(DIALOG, 'utf8')) as Tree;
    const { call } = await connect(d, { defaults: { app: 'dev.appdyno.fixture' } });
    const open = String.raw`a dialog is open over the app: "Emin misiniz\?"; close it \(.+\) or act in it`;
    for (const how of [{ until: { text: 'Next' } }, { distance: 600, exact: true }]) {
      const r = await call('swipe_screen', { direction: 'up', ...how });
      expect(r.text).toMatch(
        new RegExp(`^NOT_FOUND: ${open}; .*nothing in it says it scrolls, so no swipe was sent`),
      );
      expect(r.data.dispatched).toBe(false);
    }
    expect(d.calls.filter((c) => c.name === 'act')).toEqual([]);
    // with a place in it named, it is swiped there and nowhere else: x 28 to 1052 and y 995 to 1508
    const inIt = await call('swipe_screen', { until: { text: 'Next' }, x: 540, y: 1100 });
    expect(inIt.text).toMatch(new RegExp(`^NOT_FOUND: ${open}; .*2 swipes moved nothing`));
    const strokes = d.calls.flatMap((c) => {
      const a = c.args[0] as ActParams;
      return c.name === 'act' && a.kind === 'gesture' ? must(a.pointers[0], 'a path') : [];
    });
    expect(strokes.length).toBeGreaterThan(0);
    expect(strokes.every((p) => p.y > 995 && p.y < 1508)).toBe(true);
  });

  it('sends none past an iOS alert either, whose scroll views hold its buttons: a stroke pressed one', async () => {
    const d = Object.assign(new FakeDevice(), { platform: 'ios', platformScreen: iosScreen });
    d.fixture = JSON.parse(readFileSync(ALERT, 'utf8')) as Tree;
    const { call } = await connect(d, { defaults: { app: 'dev.appdyno.fixture' } });
    for (const how of [{ until: { text: 'Next' } }, { distance: 600, exact: true }]) {
      const r = await call('swipe_screen', { direction: 'up', ...how });
      expect(r.text).toMatch(
        /^NOT_FOUND: an alert is open over the app: "Emin misiniz\?"; answer it .*no swipe was sent/,
      );
      expect(r.data.dispatched).toBe(false);
    }
    expect(d.calls.filter((c) => c.name === 'act')).toEqual([]);
  });

  it('stops where its own stroke closed what was open, and goes on where that only grew', async () => {
    const d = Object.assign(new OverSheet(), { platform: 'ios', platformScreen: iosScreen });
    const { call } = await connect(d, { defaults: { app: 'dev.app' } });
    const r = await call('swipe_screen', { direction: 'down', until: { text: 'Nowhere' } });
    expect(r.text).toContain(
      'NOT_FOUND: text="Nowhere" not found: swipe 1 closed the sheet that was open over the app ("Choice 1"), and no more were sent',
    );
    expect(d.strokes).toBe(1);
    // what the stroke uncovered is found all the same
    d.sheet = 'half';
    const found = await call('swipe_screen', { direction: 'down', until: { text: 'Row 2' } });
    expect(found.text).toMatch(/found .*"Row 2" .* after 1 swipes/);
    d.sheet = 'half';
    d.strokes = 0;
    const up = await call('swipe_screen', { direction: 'up', until: { text: 'Nowhere' } });
    expect(up.text).toContain('the list did not move');
    expect(d.strokes).toBeGreaterThan(1);
  });

  it('stops where it closed a sheet as tall as the screen too, of which a read says nothing', async () => {
    const d = Object.assign(new OverSheet(), { platform: 'ios', platformScreen: iosScreen });
    d.sheet = 'tall';
    const { call } = await connect(d, { defaults: { app: 'dev.app' } });
    expect((await call('read_screen')).text).not.toContain('is open over the app');
    const r = await call('swipe_screen', { direction: 'down', until: { text: 'Nowhere' } });
    expect(r.text).toContain('swipe 1 closed the sheet that was open over the app ("Choice 1")');
    expect(d.strokes).toBe(1);
    // a stroke in one begins in it: what is drawn as one picture there may move and say nothing of it
    Object.assign(d, { sheet: 'tall', strokes: 0, scrolls: false });
    const up = await call('swipe_screen', { direction: 'up', until: { text: 'Nowhere' } });
    expect(up.text).toContain('2 swipes moved nothing');
    expect(d.strokes).toBe(2);
  });

  it('says of a place beside the row that scrolls that nothing there does, and where the row is', async () => {
    SCREENS.beside = [
      { c: 'android.widget.HorizontalScrollView', b: [0, 800, 1080, 1000], f: 17 | 256 },
      { t: 'Fruit 1', b: [0, 800, 280, 1000] },
      { t: 'Total', b: [0, 1900, 1080, 2100] },
    ];
    const d = new FakeDevice();
    d.screen = 'beside';
    const { call } = await connect(d);
    const at = { until: { text: 'Fruit 9' }, x: 540, y: 2000 };
    const r = await call('swipe_screen', { ...at, direction: 'left' });
    expect(r.text).toContain(
      ' at 540,2000 moved nothing, and nothing there says it scrolls; this screen has a scrollable elsewhere: HorizontalScrollView at 540,900',
    );
  });

  it('finds what a stroke brought, though what the finger crossed stood still', async () => {
    const d = new Carousel();
    const { call } = await connect(d);
    const r = await call('swipe_screen', {
      until: { text: 'Colosseum' },
      direction: 'left',
      x: 540,
      y: 240,
    });
    expect(r.text).toMatch(/found .*"Colosseum" .* after 2 swipes/);
  });

  it('finds a row further down by scrolling, with no flick', async () => {
    const d = new ListDevice();
    const { call } = await connect(d);
    const r = await call('swipe_screen', { until: { text: 'Row 20' } });
    expect(r.error).toBe(false);
    expect(r.text).toMatch(/found .*"Row 20"/);
    expect(r.data.found).toBe(true);
    // it compares with its own last swipe, so it says nothing of whether the call changed the screen
    expect(r.data).not.toHaveProperty('changed');
    expect(r.text).not.toContain('no change seen');
    expect(d.swipes).toBeGreaterThan(0);
    const g = act(d).at(-1) as Extract<ActParams, { kind: 'gesture' }>;
    const before = must(g.pointers[0]?.at(-2), 'the point before its end');
    expect(g.pointers[0]?.at(-1)?.t).toBeGreaterThan(before.t);
    expect(g.pointers[0]?.at(-1)?.y).toBe(before.y);
  });

  it('answers once a list still coasting has stopped, with where the row ended', async () => {
    class Coasting extends ListDevice {
      coast = 0;
      override async act(action: ActParams, opts = {}) {
        const r = await super.act(action, opts);
        if (action.kind === 'gesture') this.coast = 4;
        return r;
      }
      override async tree() {
        if (this.coast > 0) {
          this.coast--;
          this.offset += 20;
        }
        return super.tree();
      }
    }
    const d = new Coasting();
    const { call } = await connect(d);
    const r = await call('swipe_screen', { until: { text: 'Row 20' }, read: 'full' });
    expect(r.error).toBe(false);
    expect(d.coast).toBe(0);
    const y = 200 * 20 - d.offset + 90;
    expect(r.text).toContain(`found`);
    expect(r.text).toMatch(new RegExp(`"Row 20" 540,${y}`));
  });

  it('stops at the list’s end when nothing moved', async () => {
    const d = new ListDevice();
    const { call } = await connect(d);
    const r = await call('swipe_screen', { until: { text: 'Row 99' }, maxSwipes: 40 });
    expect(r.error).toBe(true);
    expect(r.text).toContain('the list did not move');
    expect(r.text).toContain('nearest');
    expect(d.swipes).toBeLessThan(40);
  });

  it('takes one stroke that moved nothing for a screen still arriving, not for the list’s end', async () => {
    class Arriving extends ListDevice {
      lost = 1;
      override taken(by: number) {
        return this.lost-- > 0 ? 0 : by;
      }
    }
    const d = new Arriving();
    const { call } = await connect(d);
    const r = await call('swipe_screen', { until: { text: 'Row 20' } });
    expect(r.error).toBe(false);
    expect(r.data.found).toBe(true);
  });

  describe('under a bar that floats over its foot, as a snackbar', () => {
    /** A finger that starts on the bar moves the bar's own content, which is none, and never the list. */
    class UnderBar extends ListDevice {
      onBar = 0;
      override async act(action: ActParams, opts = {}) {
        const start = action.kind === 'gesture' ? action.pointers[0]?.[0] : undefined;
        if (!start || start.y < 1900) return super.act(action, opts);
        this.onBar++;
        return FakeDevice.prototype.act.call(this, action, opts);
      }
    }

    it('goes on from the middle of the list, as a bar’s touch is no list’s end', async () => {
      const d = new UnderBar();
      const { call } = await connect(d);
      const r = await call('swipe_screen', { until: { text: 'Row 20' } });
      expect(r.text).toMatch(/found .*"Row 20"/);
      // two lost on the bar, each made up for from the middle, and the rest start there
      expect(d.onBar).toBe(2);
    });

    it('still says where the list ends', async () => {
      const d = new UnderBar();
      const { call } = await connect(d);
      const r = await call('swipe_screen', { until: { text: 'Row 99' }, maxSwipes: 40 });
      expect(r.text).toContain('the list did not move');
      expect(r.text).toContain('Row 29');
    });
  });

  it('says swipes that brought no new rows may be at the end, as a pull to refresh at the top moves its rows', async () => {
    /** At its top, a pull down moves the rows down a while and back, as a refresh does, and brings none. */
    class Refreshing extends ListDevice {
      pulled = 0;
      override current(): Tree {
        const t = super.current();
        const by = this.pulled % 2 ? 120 : 0;
        for (const n of t.nodes)
          if (n.t?.startsWith('Row ')) n.b = [n.b[0], n.b[1] + by, n.b[2], n.b[3] + by];
        t.hash = `${t.hash}~${this.pulled % 2}`;
        return t;
      }
      override async act(action: ActParams, opts = {}) {
        if (action.kind === 'gesture') {
          const p = must(action.pointers[0], 'a path');
          if (must(p.at(-1), 'its end').y > must(p[0], 'its start').y) this.pulled++;
        }
        return super.act(action, opts);
      }
    }
    const d = new Refreshing();
    const { call } = await connect(d);
    const r = await call('swipe_screen', {
      until: { text: 'Row 99' },
      direction: 'down',
      maxSwipes: 3,
    });
    expect(r.error).toBe(true);
    expect(r.text).toContain('brought no new rows into view: the list may be at its end this way');
    expect(r.text).not.toContain('can still move');
    expect(r.text).toContain('\nhint: swipe up');
  });

  it('stops at the bound, and says it could go on', async () => {
    const d = new ListDevice();
    const { call } = await connect(d);
    const r = await call('swipe_screen', { until: { text: 'Row 29' }, maxSwipes: 1 });
    expect(r.error).toBe(true);
    expect(r.text).toContain('can still move');
    expect(d.swipes).toBe(1);
  });

  it('says the words it passed that have another role than the one asked for', async () => {
    const { call } = await connect(new ListDevice());
    const until = { text: 'Row 12', role: 'heading' };
    const passed = 'but text "Row 12" was passed, which has another role';
    const ended = await call('swipe_screen', { until, maxSwipes: 40 });
    expect(ended.error).toBe(true);
    expect(ended.text).toContain(passed);
    expect(ended.text).toContain('leave the role out');
    const bound = await call('swipe_screen', { until, direction: 'down', maxSwipes: 5 });
    expect(bound.text).toContain(passed);
    const none = { text: 'Row 99', role: 'heading' };
    const r = await call('swipe_screen', { until: none, maxSwipes: 40 });
    expect(r.text).not.toContain('another role');
  });

  it('swipes once more for a card the edge cuts to less than half of its neighbours', async () => {
    /** A carousel of 512-wide cards whose rects come clipped to the screen, as Android gives them. */
    class Clipped extends FakeDevice {
      offset = 0;
      strokes = 0;
      override current(): Tree {
        SCREENS.clipped = [
          { c: 'androidx.recyclerview.widget.RecyclerView', b: [0, 600, 1080, 1232], f: 17 | 256 },
          ...Array.from({ length: 6 }, (_, i) => {
            const left = 21 + 512 * i - this.offset;
            return {
              c: 'android.widget.FrameLayout',
              d: `Show ${i}`,
              b: [Math.max(left, 0), 600, Math.min(left + 512, 1080), 1232] as Bounds,
              f: 19,
            };
          }).filter((n) => n.b[2] > n.b[0]),
        ];
        this.screen = 'clipped';
        return super.current();
      }
      override async act(action: ActParams, opts = {}) {
        if (action.kind === 'gesture') {
          this.strokes++;
          const p = must(action.pointers[0], 'a path');
          this.offset += must(p[0], 'its start').x - must(p.at(-1), 'its end').x;
        }
        return super.act(action, opts);
      }
    }
    const d = new Clipped();
    const { call } = await connect(d);
    const r = await call('swipe_screen', { until: { text: 'Show 2' }, direction: 'left', y: 916 });
    expect(r.text).toMatch(/^found @\w+ tappable "Show 2" 545,916 after 1 swipes/);
    expect(d.strokes).toBe(1);
  });

  it('finds several that match as it finds one, and says each, as a heading a page gives as three in its row', async () => {
    /** Rows 14 and 15 read alike. */
    class Twins extends ListDevice {
      override current(): Tree {
        const t = super.current();
        for (const n of t.nodes) if (n.t === 'Row 14' || n.t === 'Row 15') n.t = 'Twin';
        return t;
      }
    }
    const d = new Twins();
    const { call } = await connect(d);
    const r = await call('swipe_screen', { until: { text: 'Twin' } });
    expect(r.error).toBe(false);
    expect(r.data.found).toBe(true);
    expect(r.text).toMatch(
      /^found 2 that match text="Twin" after \d+ swipes: @\S+ text "Twin" 540,\d+; @\S+ text "Twin" 540,\d+/,
    );
    expect(d.swipes).toBeGreaterThan(0);
    // an index names one of them, as before
    const one = await call('swipe_screen', { until: { text: 'Twin', index: 1 } });
    expect(one.text).toMatch(/^found @\S+ text "Twin" 540,\d+ after 0 swipes/);
  });

  it('finds a row with its own words inside it as the one row, as a Settings row of iOS reads', async () => {
    /** Row 3 takes a touch, and holds its words as a text of their own. */
    class Worded extends ListDevice {
      override current(): Tree {
        const t = super.current();
        const at = t.nodes.findIndex((n) => n.t === 'Row 3');
        const row = t.nodes[at];
        if (row) {
          row.c = 'android.widget.Button';
          row.f |= 2;
          t.nodes.push({
            ...row,
            p: at,
            c: 'android.widget.TextView',
            f: 17,
            b: [40, row.b[1] + 40, 400, row.b[3] - 40],
          });
        }
        return t;
      }
    }
    const { call } = await connect(new Worded());
    const r = await call('swipe_screen', { until: { text: 'Row 3' } });
    expect(r.text).toMatch(/^found @\S+ button "Row 3" 540,690 after 0 swipes/);
  });
});

describe('swipe exact', () => {
  /** A list that takes a finger's way less 10, and gives no more than its 30 rows. */
  class Dragged extends ScrollingList {
    override taken(by: number) {
      return Math.abs(by) <= 10 ? 0 : by - Math.sign(by) * 10;
    }
  }

  it(
    'moves the content by the distance, whatever a drag loses at its start',
    fakeTimed(async () => {
      const d = new Dragged();
      const { call } = await connect(d);
      const r = await call('swipe_screen', { direction: 'up', distance: 3000, exact: true });
      expect(r.error).toBe(false);
      expect(Math.abs(d.offset - 3000)).toBeLessThanOrEqual(2);
      expect(r.text).toMatch(/^scrolled up 3\d{3} of 3000 in \d strokes/);
      // its own strokes are the change, which its reads between them saw
      expect(r.text).not.toContain('no change seen');
      expect(r.data.changed).toBe(true);
      const moves = act(d).filter((a) => a.kind === 'gesture');
      expect(moves.length).toBeGreaterThan(1);
    }),
  );

  /** A phone's list, that loses what Android does of a finger's way (8 dp, 21 px here), and `more` or less of it. */
  class OnPhone extends ScrollingList {
    more = 0;
    override taken(by: number) {
      return Math.abs(by) <= 21 ? 0 : by - Math.sign(by) * (21 + this.more);
    }
  }

  it('goes an exact distance in a list that gives each row, and the text in it by the same words', async () => {
    // as iOS lists a cell, and its label inside it
    class Twice extends OnPhone {
      override current(): Tree {
        const t = super.current();
        const rows = t.nodes.length;
        for (let i = 0; i < rows; i++) {
          const row = must(t.nodes[i], 'a row');
          const [l, top, r, foot] = row.b;
          t.nodes.push({ ...row, p: i, b: [l + 40, top + 50, r - 400, foot - 50] });
        }
        return t;
      }
    }
    const d = new Twice();
    const { call } = await connect(d);
    const r = await call('swipe_screen', { direction: 'up', distance: 1000, exact: true });
    expect(r.text).toMatch(/^scrolled up 1000 of 1000/);
    expect(d.offset).toBe(1000);
  });

  /** How long the finger of a stroke stood within a touch's reach of where it landed, and how far it went. */
  const crawls = (d: FakeDevice) =>
    act(d).flatMap((a) => {
      if (a.kind !== 'gesture') return [];
      const p = must(a.pointers[0], 'a path');
      const y = must(p[0], 'its start').y;
      const off = p.find((q) => Math.abs(q.y - y) > 21);
      return [{ ms: off?.t ?? Infinity, way: Math.abs(must(p.at(-1), 'its end').y - y) }];
    });

  it('takes a short last stroke out of a long press', async () => {
    const d = new OnPhone();
    // the first stroke falls short by 5, so the one after it goes 5 and what is lost: 31 px
    d.more = 5;
    const { call } = await connect(d);
    const r = await call('swipe_screen', { direction: 'up', distance: 400, exact: true });
    expect(r.text).toMatch(/^scrolled up 400 of 400 in 2 strokes/);
    expect(crawls(d).map((c) => c.way)).toEqual([421, 31]);
    expect(Math.max(...crawls(d).map((c) => c.ms))).toBeLessThan(200);
  });

  it('sends no stroke too short to be one: it would be a touch', async () => {
    const d = new OnPhone();
    d.more = -15;
    const { call } = await connect(d);
    // 15 too far, and 21 of the finger's way would bring it back: Android takes that for a touch that stayed
    const r = await call('swipe_screen', { direction: 'up', distance: 400, exact: true });
    expect(r.text).toMatch(/^scrolled up 415 of 400 in 1 stroke/);
    expect(r.text).not.toContain('the list ended');
    expect(crawls(d).map((c) => c.way)).toEqual([421]);
  });

  it('a list that ends is no failure: the answer says how far it went', async () => {
    const d = new Dragged();
    d.offset = 200 * 30 - 2400 - 300;
    const { call } = await connect(d);
    const r = await call('swipe_screen', { direction: 'up', distance: 1000, exact: true });
    expect(r.error).toBe(false);
    expect(r.text).toMatch(/^scrolled up 300 of 1000 in \d strokes?: the list ended/);
  });

  it('wants a distance, in tap units', async () => {
    const { call } = await connect(new Dragged());
    expect((await call('swipe_screen', { direction: 'up', exact: true })).error).toBe(true);
    // a share of the screen is no distance: the refusal names the unit
    const share = await call('swipe_screen', { direction: 'up', distance: 0.6, exact: true });
    expect(share.text).toMatch(
      /^INVALID_ARGUMENT: distance: tap units, as x and y are: 10 to 5000/,
    );
  });
});

describe('the list a scroll moves', () => {
  const list = { scrollable: true, visible: true, rect: { x: 0, y: 0, width: 402, height: 874 } };
  const keyboard = { ref: '@keyboard', rect: { x: 0, y: 590, width: 402, height: 284 } };
  const screenOf = (up: boolean) =>
    ({ elements: [list], list: up ? [keyboard] : [] }) as unknown as Screen;

  it('is the part above the keyboard, where a stroke on the keys would move nothing and type', () => {
    const size = { w: 402, h: 874 };
    expect(scrollArea(screenOf(false), {}, size, true)).toEqual(list.rect);
    const box = scrollArea(screenOf(true), {}, size, true);
    expect(box).toEqual({ x: 0, y: 0, width: 402, height: 590 });
    // the middle a scroll's stroke crosses is above the keys, and so is its lowest point
    const c = strokeCentre(box, {}, true);
    expect(c.y + box.height * 0.35).toBeLessThan(590);
  });

  /** A list of rows under a keyboard the app keeps open, its window from 1500 down, as a search's results. */
  class ListUnderKeyboard extends WithKeyboard {
    offset = 0;
    override current(): Tree {
      SCREENS.scroll = Array.from({ length: 30 }, (_, i) => ({
        t: `Row ${i}`,
        b: [0, 200 * i - this.offset, 1080, 200 * i - this.offset + 180] as Bounds,
      })).filter((r) => r.b[3] > 0 && r.b[1] < 2400);
      this.screen = 'scroll';
      return super.current();
    }
    override async act(action: ActParams, opts = {}) {
      if (action.kind === 'gesture') {
        const p = must(action.pointers[0], 'a path');
        // a stroke that starts on the keys moves no list
        const start = must(p[0], 'its start').y;
        if (start < this.top) {
          const by = start - must(p.at(-1), 'its end').y;
          // the list ends with its last row at the screen's bottom
          this.offset = Math.min(Math.max(this.offset + by, 0), 200 * 30 - 2400);
        }
      }
      return super.act(action, opts);
    }
  }

  it('brings a row under the keyboard above it, where a touch would not type', async () => {
    const d = new ListUnderKeyboard();
    d.closes = false;
    const { call } = await connect(d);
    const r = await call('swipe_screen', { direction: 'up', until: { text: 'Row 8' } });
    expect(r.error, r.text).toBe(false);
    expect(r.text).not.toMatch(/after 0 swipes/);
    const row = must(
      (await call('read_screen', { selector: { text: 'Row 8' } })).data.matches?.[0],
      'the row',
    );
    expect(row.y).toBeLessThan(d.top);
  });

  it('says a row the list cannot bring above the keyboard is still under it', async () => {
    const d = new ListUnderKeyboard();
    d.closes = false;
    const { call } = await connect(d);
    const r = await call('swipe_screen', { direction: 'up', until: { text: 'Row 29' } });
    expect(r.error, r.text).toBe(false);
    expect(r.text).toContain('still under the keyboard');
  });

  it('says to close the keyboard where the list ends with it up and nothing found', async () => {
    const d = new ListUnderKeyboard();
    d.closes = false;
    const { call } = await connect(d);
    const r = await call('swipe_screen', {
      direction: 'up',
      until: { text: 'Row 99' },
      maxSwipes: 50,
    });
    expect(r.data.code).toBe('NOT_FOUND');
    expect(r.text).toMatch(
      /\nhint: the keyboard is up over the list: close it \(press_key hide_keyboard, or submit its field\), then swipe again; else swipe down/,
    );
  });
});
