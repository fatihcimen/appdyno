import { describe, expect, it } from 'vitest';
import { NODE_FLAGS, type WireNode } from '@appdyno/protocol';
import { wireTree } from '@appdyno/testing/fake-agent.js';
import { pageToCome } from '../src/web-page.js';

const SHOWN = NODE_FLAGS.visible | NODE_FLAGS.enabled;
const web = (b: WireNode['b'] = [0, 200, 1080, 2300], f = SHOWN): Partial<WireNode> => ({
  c: 'android.webkit.WebView',
  t: 'Fixture web',
  b,
  f,
});
/** A web view (node 1) and texts inside it. */
const page = (words: string[], view = web()) =>
  wireTree([
    view,
    ...words.map((t, i) => ({
      p: 1,
      t,
      b: [40, 300 + i * 60, 1040, 350 + i * 60] as WireNode['b'],
    })),
  ]).nodes;
const native = wireTree([{ t: 'Home', b: [0, 200, 1080, 300] }]).nodes;
const full = ['Web content', 'Payment page', 'Pay', 'Card'];

describe("a web view's page to come", () => {
  it('is a web view over half the screen that names next to nothing, where none was before', () => {
    expect(pageToCome(native, page([]))).toBe(true);
    // its own words, the page's title, are not the page
    expect(pageToCome(native, page(['Web content']))).toBe(true);
    expect(pageToCome(native, page(full))).toBe(false);
  });

  it('is none once the page says a paragraph, all there is to some, as an episode’s notes', () => {
    const notes =
      'Two guests talk about the history of mathematics, and about the books that came out this year.';
    expect(pageToCome(native, page([notes]))).toBe(false);
    expect(pageToCome(page(full), page([notes]))).toBe(false);
    // a placeholder's words are few
    expect(pageToCome(native, page(['Loading…', 'Please wait a moment']))).toBe(true);
  });

  it('is one whose page went, where the one before had a page, as a link to another page loads', () => {
    expect(pageToCome(page(full), page([]))).toBe(true);
    // one that was empty and still is was waited for already
    expect(pageToCome(page([]), page([]))).toBe(false);
  });

  it('is one where what holds it over half the screen gave nothing of what it said it holds', () => {
    const frame = (b: WireNode['b'], held: Partial<WireNode>[] = []) =>
      wireTree([{ c: 'android.widget.FrameLayout', b }, ...held]).nodes;
    const large = frame([0, 200, 1080, 2300]);
    expect(pageToCome(native, large, true)).toBe(true);
    // nothing was left out, a small one, one that holds something, one that does not show
    expect(pageToCome(native, large)).toBe(false);
    expect(pageToCome(native, frame([0, 200, 1080, 600]), true)).toBe(false);
    const text = { p: 1, t: 'Home', b: [0, 200, 1080, 300] as WireNode['b'] };
    expect(pageToCome(native, frame([0, 200, 1080, 2300], [text]), true)).toBe(false);
    const hidden = wireTree([{ ...web(), c: 'android.widget.FrameLayout', f: 0 }]).nodes;
    expect(pageToCome(native, hidden, true)).toBe(false);
  });

  it('is not one whose page a view drawn over it covers: what the page holds is still in the tree', () => {
    // a read leaves out what a panel covers; the page is no emptier for it
    const covered = wireTree([
      { ...web(), z: 1 },
      ...full.map((t, i) => ({
        p: 1,
        t,
        b: [40, 300 + i * 60, 1040, 350 + i * 60] as WireNode['b'],
      })),
      {
        c: 'android.widget.FrameLayout',
        b: [0, 200, 1080, 2300],
        f: SHOWN | NODE_FLAGS.clickable,
        z: 2,
      },
    ]).nodes;
    expect(pageToCome(native, covered)).toBe(false);
    expect(pageToCome(page(full), covered)).toBe(false);
  });

  it('is none in a corner of the screen, as an advertisement, nor one not shown', () => {
    expect(pageToCome(native, page([], web([0, 2000, 540, 2300])))).toBe(false);
    expect(pageToCome(native, page([], web(undefined, NODE_FLAGS.enabled)))).toBe(false);
    expect(pageToCome(native, native)).toBe(false);
  });
});
