import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildScreen, encodePng, must, type Device, type Rect } from '@appdyno/core';
import { androidScreen } from '@appdyno/driver-android';
import type { Tree } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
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
        /^NOT_FOUND: text="Result 9" names @\w+ "Result 9" is covered by @\w+ "Now playing PAUSE COMMENTS Up next", drawn over it: a touch there lands on that/,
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
        /^NOT_FOUND: text="Line 12" names @\w+ "Line 12" is covered by @\w+ "Save"/,
      );
    }),
  );

  it('swipes no list for what it covers: no swipe brings it out', async () => {
    const d = new Pictured(recorded('sheet'));
    const { call } = await connect(d, FIXTURE_APP);
    const r = await call('swipe_screen', { until: { text: 'Result 9' }, direction: 'up' });
    expect(r.text).toMatch(/^NOT_FOUND: text="Result 9" names @\w+ "Result 9" is covered by /);
    expect(d.calls.filter((c) => c.name === 'act')).toEqual([]);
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
    for (const under of ['Inbox', 'Trash', 'SETTINGS']) expect(r.text).not.toContain(`"${under}"`);
    // where the screen over it draws words, the picture cannot tell it is not the drawer's: kept
    for (const shown of ['Folders', 'Notes', 'Note 1', 'NEW NOTE'])
      expect(r.text).toContain(`"${shown}"`);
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
