import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildScreen, must } from '@appdyno/core';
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

/** The fake app showing a recorded screen. */
const showing = (tree: Tree) => {
  const d = new FakeDevice();
  d.fixture = tree;
  return d;
};

describe('what a view drawn over it covers', () => {
  it('leaves what a persistent sheet covers out of a read, and keeps what is seen beside it', async () => {
    const { call } = await connect(showing(recorded('sheet')), FIXTURE_APP);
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
      const { call } = await connect(showing(tree), FIXTURE_APP);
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

  it('swipes no list for what it covers: no swipe brings it out', async () => {
    const d = showing(recorded('sheet'));
    const { call } = await connect(d, FIXTURE_APP);
    const r = await call('swipe_screen', { until: { text: 'Result 9' }, direction: 'up' });
    expect(r.text).toMatch(/^NOT_FOUND: text="Result 9" names @\w+ "Result 9" is covered by /);
    expect(d.calls.filter((c) => c.name === 'act')).toEqual([]);
  });

  it('keeps what a view that draws nothing there lies over, and leaves out a drawer foot a button covers', async () => {
    for (const [name, shown] of [
      ['overlay', ['Item 1', 'Item 6', 'Saved', 'UNDO']],
      ['coach', ['Place 1', 'Place 6', 'Tap anywhere to start']],
      ['drawer', ['Folders', 'Inbox', 'Notes', 'NEW NOTE']],
    ] as const) {
      const { call } = await connect(showing(recorded(name)), FIXTURE_APP);
      const r = await call('read_screen');
      for (const words of shown) expect(r.text, name).toContain(`"${words}"`);
      if (name === 'drawer') expect(r.text).not.toContain('"SETTINGS"');
    }
  });

  it('reads a drawer over the screen at alpha 0 as not shown, as the agent tells', async () => {
    const { call } = await connect(showing(recorded('faded')), FIXTURE_APP);
    const r = await call('read_screen');
    for (const under of ['Folders', 'Inbox', 'Trash', 'SETTINGS'])
      expect(r.text).not.toContain(`"${under}"`);
    for (const shown of ['Notes', 'Note 1', 'NEW NOTE']) expect(r.text).toContain(`"${shown}"`);
  });
});
