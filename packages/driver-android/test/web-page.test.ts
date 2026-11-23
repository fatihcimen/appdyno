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

  it('is one whose page went, where the one before had a page, as a link to another page loads', () => {
    expect(pageToCome(page(full), page([]))).toBe(true);
    // one that was empty and still is was waited for already
    expect(pageToCome(page([]), page([]))).toBe(false);
  });

  it('is none in a corner of the screen, as an advertisement, nor one not shown', () => {
    expect(pageToCome(native, page([], web([0, 2000, 540, 2300])))).toBe(false);
    expect(pageToCome(native, page([], web(undefined, NODE_FLAGS.enabled)))).toBe(false);
    expect(pageToCome(native, native)).toBe(false);
  });
});
