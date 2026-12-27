import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Tree, WireNode } from '@appdyno/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { wireTree } from '@appdyno/testing/fake-agent.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { act, connect } from './shared.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-driving-')));
});

const SHOWN = 1 | 16;
const LINK = SHOWN | 2;
type Part = Parameters<typeof wireTree>[0][number];
const view = (p: number, b: WireNode['b'], over: Partial<Part> = {}): Part => ({
  p,
  c: 'android.view.View',
  b,
  f: SHOWN,
  ...over,
});

/**
 * A shop's results in a web view as a phone read them: the page's bar of filters, fixed over its top, comes before the
 * rows, and one card stands half under it. `card`: the card's box. A press on its middle set a filter.
 */
const results = (card: WireNode['b']) =>
  wireTree([
    { c: 'android.webkit.WebView', t: 'Results', b: [0, 194, 720, 1472], f: SHOWN },
    // 2: the bar and what is in it
    view(1, [0, 194, 720, 390]),
    view(2, [16, 290, 184, 350], { c: 'android.widget.Button', d: 'Fast delivery, off', f: LINK }),
    // 4: a row of cards, clipped where the web view begins
    view(1, [0, 194, 720, 496]),
    view(4, card, { d: 'Wireless headphones', f: LINK }),
    // 6: one that stands clear of the bar
    view(1, [0, 600, 720, 900]),
    view(6, [16, 610, 326, 890], { d: 'Wired headphones', f: LINK }),
    // a link laid over a whole card, and beside it in the tree the links of the card's own parts
    view(4, [16, card[1], 326, 300], { d: 'Wireless headphones, 40 hours', f: LINK }),
    view(4, [16, 392, 326, 440], { d: '541.28 TL', f: LINK }),
    view(6, [16, 610, 326, 760], { d: 'Wired headphones, 3 m', f: LINK }),
    view(6, [16, 760, 326, 890], { d: '99.90 TL', f: LINK }),
    // the brand's link, which stands behind the whole row of cards
    view(4, [0, 194, 720, 496], { d: 'More of this brand', f: LINK }),
  ]);

class Shop extends FakeDevice {
  constructor(private readonly tree_: Tree) {
    super();
  }
  override current(): Tree {
    return this.tree_;
  }
}

describe('a web link under a bar the page keeps over its rows', () => {
  const tapped = async (card: WireNode['b'], text: string) => {
    const d = new Shop(results(card));
    const { call } = await connect(d);
    const r = await call('tap_screen', { selector: { text } });
    return { at: act(d).at(-1), text: r.text };
  };

  it(
    'is touched on the part of it that the bar leaves free, and the answer says so',
    fakeTimed(async () => {
      const r = await tapped([16, 194, 326, 442], 'Wireless headphones');
      expect(r.at).toMatchObject({ kind: 'tap', x: 171, y: 416 });
      expect(r.text).toMatch(/at 171,416, clear of @\w+ "Fast delivery, off" at its middle/);
    }),
  );

  it(
    "is said to be the bar's to take where the bar holds all of it",
    fakeTimed(async () => {
      const r = await tapped([16, 200, 326, 384], 'Wireless headphones');
      expect(r.text).toMatch(
        /whose middle is @\w+ "Fast delivery, off"'s, which may take the touch/,
      );
    }),
  );

  it(
    "leaves the bar's own control and a link clear of it at their middles, and says nothing of them",
    fakeTimed(async () => {
      const card: WireNode['b'] = [16, 194, 326, 442];
      const chip = await tapped(card, 'Fast delivery, off');
      expect(chip.at).toMatchObject({ x: 100, y: 320 });
      expect(chip.text).not.toMatch(/clear of|may take/);
      const other = await tapped(card, 'Wired headphones');
      expect(other.at).toMatchObject({ x: 171, y: 750 });
      expect(other.text).not.toMatch(/clear of|may take/);
    }),
  );
});
