import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ActParams, Tree, WireNode } from '@appdyno/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { wireTree } from '@appdyno/testing/fake-agent.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { connect } from './shared.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-driving-')));
});

const box = (l: number, t: number, r: number, b: number): WireNode['b'] => [l, t, r, b];
const native = wireTree([
  { c: 'android.widget.Button', t: 'Open article', b: box(0, 300, 1080, 400), f: 19 },
]);
// as a phone's app showed its article view before its page joined the tree: the web view, with nothing in it but its title
const web = {
  c: 'android.webkit.WebView',
  id: 'dev.app:id/article',
  t: 'Article',
  b: box(0, 200, 1080, 2300),
};
const empty = wireTree([web]);
const page = wireTree([
  web,
  ...['First article', 'Its first paragraph', 'Its second one'].map((t, i) => ({
    p: 1,
    t,
    b: box(40, 300 + i * 80, 1040, 360 + i * 80),
  })),
]);

/** An Android app whose link or tap brings up a web view, its page in the tree `pageMs` later. */
class Phone extends FakeDevice {
  private openedAt: number | undefined;
  constructor(private readonly pageMs: number) {
    super();
  }
  override current(): Tree {
    if (this.openedAt === undefined) return native;
    return Date.now() - this.openedAt < this.pageMs ? empty : page;
  }
  override openUrl(url: string, pkg?: string) {
    this.openedAt = Date.now();
    return super.openUrl(url, pkg);
  }
  override act(action: ActParams, opts: Parameters<FakeDevice['act']>[1] = {}) {
    if (action.kind === 'tap') this.openedAt = Date.now();
    return super.act(action, opts);
  }
}

const LOADING = 'the web page was still loading';

describe('an Android web view whose page joins the tree after it shows', () => {
  it(
    'is waited for by a link, and the answer is its page',
    fakeTimed(async () => {
      const { call } = await connect(new Phone(2_500));
      await call('read_screen');
      const r = await call('open_link', { url: 'https://example.com/article' });
      expect(r.text).toContain('First article');
      expect(r.text).not.toContain(LOADING);
      expect(r.data.settled).toBe(true);
    }),
  );

  it(
    'is said to be still loading where it never came, by a link and by a tap, which the agent settles itself',
    fakeTimed(async () => {
      for (const [tool, args] of [
        ['open_link', { url: 'https://example.com/article' }],
        ['tap_screen', { selector: { text: 'Open article' } }],
      ] as const) {
        const { call } = await connect(new Phone(60_000));
        await call('read_screen');
        const r = await call(tool, args);
        expect(r.done).toContain(`(${LOADING}`);
        expect(r.data.settled).toBe(false);
      }
    }),
  );
});

/** As a shop's web search on a phone: its web view gives its page `pageMs` after the first read, however long it stood there. */
class Asked extends FakeDevice {
  private opened = false;
  private askedAt: number | undefined;
  constructor(
    private readonly pageMs: number,
    private readonly home = native,
    private readonly before = empty,
  ) {
    super();
  }
  override current(): Tree {
    if (!this.opened) return this.home;
    this.askedAt ??= Date.now();
    return Date.now() - this.askedAt < this.pageMs ? this.before : page;
  }
  override async act(action: ActParams, opts: Parameters<FakeDevice['act']>[1] = {}) {
    if (action.kind === 'tap') this.opened = true;
    const r = await super.act(action, opts);
    // what the touch itself looked at was the page before
    if (action.kind === 'tap') this.askedAt = undefined;
    return r;
  }
}

describe('an Android web view that gives its page only once it is asked, after an action that read nothing', () => {
  const opened = async (pageMs: number, before?: Tree) => {
    const { call } = await connect(new Asked(pageMs, native, before));
    await call('read_screen');
    await call('tap_screen', { selector: { text: 'Open article' }, read: 'none' });
    vi.advanceTimersByTime(5_000);
    return call;
  };

  it(
    'is read with its page, whole and by a selector',
    fakeTimed(async () => {
      const whole = await (await opened(900))('read_screen');
      expect(whole.text).toContain('First article');
      expect(whole.text).not.toContain(LOADING);
      const one = await (await opened(900))('read_screen', { selector: { text: 'First article' } });
      expect(one.data.matches).toHaveLength(1);
    }),
  );

  it(
    'is waited for where only the look a touch took for itself came before, and found a web view as empty',
    fakeTimed(async () => {
      // a server just started: 3 of 7 first reads after a shop's search listed one empty box in 0.3 s
      const home = wireTree([
        { c: 'android.widget.Button', t: 'Open article', b: box(0, 60, 1080, 160), f: 19 },
        web,
      ]);
      const { call } = await connect(new Asked(900, home));
      await call('tap_screen', { selector: { text: 'Open article' }, read: 'none' });
      vi.advanceTimersByTime(5_000);
      expect((await call('read_screen')).text).toContain('First article');
    }),
  );

  it(
    'is waited for where the app did not give the web view itself yet, only what holds it',
    fakeTimed(async () => {
      // a news app on a phone, 3 of 17 first reads: a frame over the page's place that said it held one, and gave none
      const frame = [{ c: 'android.widget.FrameLayout', b: box(0, 200, 1080, 2300) }];
      const r = await (await opened(900, wireTree(frame, { truncated: true })))('read_screen');
      expect(r.text).toContain('First article');
      // an empty frame of a read with nothing left out is what the app shows
      const began = Date.now();
      const whole = await (await opened(60_000, wireTree(frame)))('read_screen');
      expect(whole.text).not.toContain(LOADING);
      expect(Date.now() - began).toBeLessThan(6_000);
    }),
  );

  it(
    'passes no check that its words are not on the screen',
    fakeTimed(async () => {
      const selector = { text: 'First article' };
      for (const args of [{ check: 'absent' }, { check: 'absent', timeoutMs: 1_000 }]) {
        const r = await (await opened(900))('check_element', { selector, ...args });
        expect(r.data.code, JSON.stringify(args)).toBe('CHECK_FAILED');
        expect(r.text).not.toContain('cannot tell');
      }
      // the page that never came is not known to be without them
      const never = await (await opened(60_000))('check_element', { selector, check: 'absent' });
      expect(never.data.code).toBe('CHECK_FAILED');
      expect(never.text).toContain(`cannot tell that text="First article" is not on the screen`);
      expect(never.text).toContain(LOADING);
    }),
  );

  it(
    'is said to be still loading where its page does not come, once, as one that draws its page itself has none',
    fakeTimed(async () => {
      const call = await opened(60_000);
      const began = Date.now();
      const first = await call('read_screen');
      expect(first.text).toContain(LOADING);
      expect(Date.now() - began).toBeLessThan(4_000);
      const next = Date.now();
      const second = await call('read_screen');
      expect(second.text).not.toContain(LOADING);
      expect(Date.now() - next).toBeLessThan(500);
    }),
  );
});

/** As `Asked`, with a page that a finger scrolls: Android keeps 21 px of its way to tell a scroll from a touch. */
class Long extends Asked {
  offset = 0;
  override current(): Tree {
    const now = super.current();
    if (now !== page) return now;
    const lines = Array.from({ length: 40 }, (_, i) => ({ i, y: 220 + 100 * i - this.offset }));
    return wireTree([
      web,
      ...lines
        .filter(({ y }) => y >= 200 && y < 2240)
        .map(({ i, y }) => ({ p: 1, t: `Paragraph ${i}`, b: box(40, y, 1040, y + 60) })),
    ]);
  }
  override act(action: ActParams, opts: Parameters<FakeDevice['act']>[1] = {}) {
    const path = action.kind === 'gesture' ? action.pointers[0] : undefined;
    const by = (path?.[0]?.y ?? 0) - (path?.at(-1)?.y ?? 0);
    if (Math.abs(by) > 21) this.offset += by - Math.sign(by) * 21;
    return super.act(action, opts);
  }
}

describe('a swipe on a web page that nothing has read yet', () => {
  it(
    'waits for the page, and says how far it went',
    fakeTimed(async () => {
      const d = new Long(1_500);
      const { call } = await connect(d);
      await call('tap_screen', { selector: { text: 'Open article' }, read: 'none' });
      const r = await call('swipe_screen', { direction: 'up', distance: 400, exact: true });
      expect(r.text).toMatch(/^scrolled up 400 of 400 in 1 stroke/);
      expect(d.offset).toBe(400);
    }),
  );

  it(
    'finds what the page shows without a stroke past it',
    fakeTimed(async () => {
      const d = new Long(1_500);
      const { call } = await connect(d);
      await call('tap_screen', { selector: { text: 'Open article' }, read: 'none' });
      const r = await call('swipe_screen', { direction: 'up', until: { text: 'Paragraph 3' } });
      expect(r.text).toMatch(/^already on the screen|found .*"Paragraph 3"/);
      expect(d.offset).toBe(0);
    }),
  );
});
