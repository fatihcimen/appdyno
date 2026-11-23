import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { iosScreen, pageToCome } from '@appdyno/driver-apple';
import type { ActParams, Tree } from '@appdyno/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { connect } from './shared.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-driving-')));
});

const APP = { defaults: { app: 'dev.appdyno.fixture' } };
type Node = Tree['nodes'][number];

const tree = (hash: string, nodes: Node[]): Tree => ({
  windows: [
    {
      type: 1,
      pkg: 'dev.appdyno.fixture',
      layer: 0,
      b: [0, 0, 402, 874],
      active: true,
      focused: true,
    },
  ],
  nodes: [{ p: -1, w: 0, c: 'Application', b: [0, 0, 402, 874], f: 17 }, ...nodes],
  truncated: false,
  elapsedMs: 5,
  hash,
});
const bar: Node = { p: 0, w: 0, c: 'Button', d: 'Back', b: [16, 62, 122, 106], f: 19 };
const web: Node = { p: 0, w: 0, c: 'WebView', b: [0, 0, 402, 874], f: 273 };
const words = (...d: string[]) =>
  d.map((d, i): Node => ({
    p: 2,
    w: 0,
    c: 'StaticText',
    d,
    b: [20, 140 + 30 * i, 380, 160 + 30 * i],
    f: 17,
  }));
const native = tree('native', [
  { p: 0, w: 0, c: 'Button', d: 'Open article', b: [100, 300, 300, 344], f: 19 },
]);
// as an encyclopedia app's article reads before its page joins the tree, iOS 27.2: the bars, and a web view
// with nothing in it
const empty = tree('empty', [bar, web]);
const page = tree('page', [
  bar,
  web,
  ...words('First article', 'Its first paragraph', 'Its second one'),
]);

/**
 * The fixture on an iOS simulator: a link or a tap on "Open article" brings up the web view, whose page joins the tree
 * `pageMs` later. Its settle after a tap ends at once, as the runner's does once its own watch is over.
 */
class Simulator extends FakeDevice {
  private openedAt: number | undefined;

  constructor(
    private readonly pageMs: number,
    rule = true,
  ) {
    super('DC5E9228-0F8D-44E1-9657-97880485E857');
    Object.defineProperty(this, 'platform', { value: 'ios' });
    Object.defineProperty(this, 'platformScreen', {
      value: rule ? { ...iosScreen, pageToCome } : iosScreen,
    });
    this.hello = { ...this.hello, platform: 'ios', osVersion: '27.2', model: 'iPhone 17' };
    this.hello.screen = { w: 402, h: 874, density: 3, rotation: 0 };
    delete this.hello.sdk;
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

describe('a web view whose page joins the tree seconds after it shows, on iOS', () => {
  it(
    'is waited for by a link, and the answer is its page',
    fakeTimed(async () => {
      const { call } = await connect(new Simulator(6_000), APP);
      await call('read_screen');
      const r = await call('open_link', { url: 'app://article' });
      expect(r.text).toContain('First article');
      expect(r.text).not.toContain(LOADING);
      expect(r.data.settled).toBe(true);
    }),
  );

  it(
    'is said to be still loading where it never came, by a link and by a tap',
    fakeTimed(async () => {
      for (const [tool, args] of [
        ['open_link', { url: 'app://article' }],
        ['tap_screen', { selector: { text: 'Open article' } }],
      ] as const) {
        const { call } = await connect(new Simulator(60_000), APP);
        await call('read_screen');
        const r = await call(tool, args);
        expect(r.done).toContain(`(${LOADING}: what it shows is not listed yet`);
        expect(r.data.settled).toBe(false);
      }
    }),
  );

  it(
    'costs a link onto a screen with no web view no read more',
    fakeTimed(async () => {
      const reads = async (rule: boolean) => {
        const d = new Simulator(0, rule);
        Object.defineProperty(d, 'current', { value: () => native });
        const { call } = await connect(d, APP);
        await call('read_screen');
        await call('open_link', { url: 'app://article' });
        return d.calls.filter((c) => c.name === 'tree').length;
      };
      expect(await reads(true)).toBe(await reads(false));
    }),
  );
});
