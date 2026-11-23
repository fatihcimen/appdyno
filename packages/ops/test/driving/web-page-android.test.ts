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
