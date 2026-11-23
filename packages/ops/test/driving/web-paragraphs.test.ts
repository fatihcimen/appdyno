import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import type { ActParams } from '@appdyno/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { recorded, simulator } from '../efficiency/kit.js';
import { connect, withScreen } from './shared.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-driving-')));
});

const APP = { defaults: { app: 'com.apple.mobilesafari' } };
const article = () =>
  simulator(recorded('driver-apple/test/fixtures/ios-screens/safari-article.json'));
const taps = (d: { calls: { name: string; args: unknown }[] }) =>
  d.calls.filter((c) => c.name === 'act').map((c) => (c.args as [ActParams])[0]);

describe('a web page read as paragraphs', () => {
  it('says each link of a paragraph by a ref a tap takes, as a selector finds it by its words', async () => {
    const d = article();
    const { call } = await connect(d, APP);
    const r = await call('read_screen');
    expect(r.data.elements).toBe(105);
    expect(r.text).toMatch(/^105 elements: /m);
    const ref = / (@\w+) "Constantinople"/.exec(r.text)?.[1] ?? '';
    expect((await call('tap_screen', { ref })).done).toBe(`tapped ${ref} "Constantinople"`);
    d.fixture = recorded('driver-apple/test/fixtures/ios-screens/safari-article.json');
    expect((await call('tap_screen', { selector: { text: 'Constantinople' } })).done).toBe(
      `tapped ${ref} "Constantinople"`,
    );
    const found = await call('read_screen', { selector: { text: 'Constantinople', role: 'link' } });
    const at = / (\d+),(\d+) /.exec(found.text)?.slice(1).map(Number);
    const [byRef, byText] = taps(d);
    expect(byRef).toMatchObject({ kind: 'tap', x: at?.[0], y: at?.[1] });
    expect(byText).toEqual(byRef);
    const check = await call('check_element', { selector: { text: 'historically known as' } });
    expect(check.error).toBe(false);
    // a heading is named and read by its words, where its value on iOS is its level
    const heading = await call('check_element', {
      selector: { text: 'Istanbul', role: 'heading' },
      check: 'text',
      equals: 'Istanbul',
    });
    expect(heading.error).toBe(false);
  });

  it('sends the whole screen where its paragraphs say less than the lines a diff would list', async () => {
    const d = article();
    const { call } = await connect(d, APP);
    await call('read_screen');
    // a short scroll of the page: some half of the screen moves, which a diff lists element by element
    d.onAct = () => {
      const moved = structuredClone(must(d.fixture, 'a screen'));
      moved.nodes.forEach((n) => {
        if (n.b[1] > 300 && n.b[1] < 600) n.b = [n.b[0], n.b[1] + 20, n.b[2], n.b[3] + 20];
      });
      d.fixture = { ...moved, hash: 'moved' };
    };
    const r = await call('swipe_screen', { direction: 'up', distance: 40 });
    // few enough for a diff by their count, which its 52 lines would say in more words than the whole
    expect(r.data.changes).toEqual({ added: 0, removed: 0, changed: 52 });
    expect(r.data.screen).toBe('full');
    expect(r.text).toMatch(/^p \d+,\d+ "Istanbul," /m);
    expect(r.text).not.toMatch(/^~ /m);
  });

  it('says the paragraphs in every answer that lists the whole screen: the steps and a refusal', async () => {
    const lead = /^p \d+,\d+ "Istanbul," @\w+ "\[b\]" "historically known as"/m;
    const { call } = await connect(article(), APP);
    const steps = await call('run_steps', {
      steps: [{ tool: 'check_element', selector: { text: 'Constantinople' } }],
      read: 'full',
    });
    expect(steps.text).toMatch(lead);
    const refused = await call('tap_screen', { selector: { text: 'Nowhere' }, read: 'full' });
    expect(refused.data.code).toBe('NOT_FOUND');
    expect(refused.text).toMatch(lead);
  });

  it('sends the whole screen where a link loads another page in the web view, as a navigation does', async () => {
    // the cut lines of a diff were the answer, as the browser's bar and the site's menu stayed
    const box = (l: number, t: number, r: number, b: number): [number, number, number, number] => [
      l,
      t,
      r,
      b,
    ];
    const page = (title: string, words: string[], go?: string) => [
      { c: 'android.widget.EditText', t: `example.org/${title}`, b: box(0, 0, 1080, 120) },
      ...['Menu', 'Search', 'Share', 'Tabs', 'More', 'Home'].map((w, i) => ({
        c: 'android.widget.Button',
        t: w,
        b: box(i * 180, 2200, i * 180 + 180, 2300),
        f: 19,
      })),
      { c: 'android.webkit.WebView', t: title, b: box(0, 120, 1080, 2200) },
      ...words.map((w, i) => ({ p: 8, t: w, b: box(40, 300 + i * 200, 1040, 460 + i * 200) })),
      ...(go ? [{ p: 8, t: 'Next page', b: box(40, 1800, 400, 1860), f: 19, go }] : []),
    ];
    withScreen('first', page('First title', ['Opening words of one page.'], 'second'));
    withScreen('second', page('Second title', ['Other words.', 'More of them.']));
    const d = new FakeDevice();
    d.screen = 'first';
    const { call } = await connect(d);
    await call('read_screen');
    const r = await call('tap_screen', { selector: { text: 'Next page' } });
    expect(r.data.screen).toBe('full');
    expect(r.text).not.toMatch(/^screen changed/m);
  });
});
