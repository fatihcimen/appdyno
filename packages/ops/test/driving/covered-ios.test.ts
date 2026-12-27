import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildScreen, decodePng, type Device } from '@appdyno/core';
import { iosScreen } from '@appdyno/driver-apple';
import type { ActParams, Tree } from '@appdyno/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { connect } from './shared.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-covered-ios-')));
});

const FIXTURES = join(import.meta.dirname, '../../../driver-apple/test/fixtures/ios-screens');

/**
 * The fixture's `covered_sheet` (SwiftUI) or `covered_uikit` screen read on an iPhone 17 simulator with iOS 27.2, or
 * `sheet-phone` on an iPhone 13 Pro Max with iOS 27.2 (24B156), as its tree came, and its screenshot at the size a look
 * at what may be covered asks for.
 */
const recorded = (name: string) => ({
  tree: JSON.parse(readFileSync(join(FIXTURES, `covered-${name}.json`), 'utf8')) as Tree,
  png: readFileSync(join(FIXTURES, `covered-${name}.png`)),
});

const APP = 'dev.appdyno.fixture';

/** The fixture on a simulator, showing a recorded tree and its picture. */
class Simulator extends FakeDevice {
  shots = 0;
  constructor(
    public fixture: Tree,
    private readonly png: Buffer,
    screen = { w: 402, h: 874, model: 'iPhone 17' },
  ) {
    super('DC5E9228-0F8D-44E1-9657-97880485E857');
    Object.defineProperty(this, 'platform', { value: 'ios' });
    Object.defineProperty(this, 'platformScreen', { value: iosScreen });
    this.hello = {
      ...this.hello,
      platform: 'ios',
      osVersion: '27.2',
      model: screen.model,
      screen: { w: screen.w, h: screen.h, density: 3, rotation: 0 },
    };
    delete this.hello.sdk;
  }
  override screenshot(): ReturnType<Device['screenshot']> {
    this.shots++;
    const { width: w, height: h } = decodePng(this.png) ?? { width: 0, height: 0 };
    return Promise.resolve({
      meta: { w, h, format: 'png', bytes: this.png.length },
      data: this.png,
    });
  }
}

const on = async (name: string, screen?: ConstructorParameters<typeof Simulator>[2]) => {
  const { tree, png } = recorded(name);
  const d = new Simulator(tree, png, screen);
  return { d, ...(await connect(d, { defaults: { app: APP } })) };
};

const rows = (word: string, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, k) => `${word} ${String(from + k)}`);

describe('what a panel drawn over it covers, on iOS', () => {
  it('leaves out the rows of a list under a SwiftUI panel where its picture shows nothing of them', async () => {
    const { d, call } = await on('sheet');
    const r = await call('read_screen');
    // Results 6 and 7 under the panel's own words too: the picture shows those words there, and nothing of the rows
    for (const under of rows('Result', 6, 12)) expect(r.text).not.toContain(`"${under}"`);
    for (const shown of [...rows('Result', 1, 5), 'Now playing', 'Pause', 'Comments'])
      expect(r.text).toContain(`"${shown}"`);
    // one picture showed them blank, a second agreed; a read after asks none
    expect(d.shots).toBe(2);
    await call('read_screen');
    expect(d.shots).toBe(2);
  });

  it("leaves out the rows under a SwiftUI panel on a phone, where the panel's own words lie over them", async () => {
    const { call } = await on('sheet-phone', { w: 428, h: 926, model: 'iPhone 13 Pro Max' });
    const r = await call('read_screen');
    // under "Comments" Result 8 showed nothing else, and was listed. Result 6's words show only their tops above the
    // panel, 29 pixels in its box's 13361, and SwiftUI gives no box of its words to judge by, as a UIKit cell's text
    for (const under of rows('Result', 6, 12)) expect(r.text).not.toContain(`"${under}"`);
    for (const shown of [...rows('Result', 1, 5), 'Now playing', 'Pause', 'Comments'])
      expect(r.text).toContain(`"${shown}"`);
  });

  it('leaves out the rows under a UIKit view kept over a table, one whose words it hides, and keeps one seen above it', async () => {
    const { call } = await on('uikit');
    const r = await call('read_screen');
    for (const under of rows('Row', 7, 14)) expect(r.text).not.toContain(`"${under}"`);
    // Row 6's words show their top above the view: few pixels of its cell, but of its words' own box many
    for (const shown of [...rows('Row', 1, 6), 'Now playing', 'Pause'])
      expect(r.text).toContain(`"${shown}"`);
  });

  it(
    'refuses a selector, a ref and a swipe until a covered row, saying what covers it, as on Android',
    fakeTimed(async () => {
      const { d, call } = await on('sheet');
      await call('read_screen');
      const byText = await call('tap_screen', { selector: { text: 'Result 9' }, read: 'none' });
      expect(byText.text).toMatch(
        /^NOT_FOUND: text="Result 9" names @\w+ "Result 9", which is covered by @\w+ "Now playing", drawn over it: a touch there lands on that/,
      );
      // of the two rows of one id, the one under the panel is no copy to choose from
      const byId = await call('tap_screen', { selector: { id: 'probe' }, read: 'none' });
      expect(byId.error).toBe(false);
      const swipe = await call('swipe_screen', { until: { text: 'Result 11' }, direction: 'up' });
      expect(swipe.text).toMatch(
        /^NOT_FOUND: text="Result 11" names @\w+ "Result 11", which is covered by /,
      );
      const swipes = d.calls.filter(
        (c) => c.name === 'act' && (c.args[0] as ActParams).kind === 'swipe',
      );
      expect(swipes).toEqual([]);
    }),
  );

  it('keeps every row where no picture comes, and asks of none where no panel meets the list', () => {
    const { tree } = recorded('sheet');
    const s = buildScreen(tree, { port: iosScreen, appId: APP });
    expect(s.covered).toBeUndefined();
    expect(new Set(s.unsure?.map((u) => s.list.find((e) => e.ref === u.ref)?.label))).toEqual(
      new Set(rows('Result', 6, 12)),
    );
    const screens = readdirSync(FIXTURES).flatMap((f) =>
      f.endsWith('.json') && !f.startsWith('covered-') ? [f.slice(0, -5)] : [],
    );
    expect(screens.length).toBeGreaterThan(10);
    for (const name of screens) {
      const t = JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), 'utf8')) as Tree;
      const asked = buildScreen(t, { port: iosScreen }).unsure ?? [];
      // Safari's bar of its own is kept over the page's foot: the words under it, seen through it
      if (name.startsWith('safari-'))
        for (const u of asked) expect(u.rect.y + u.rect.height, name).toBeGreaterThan(776);
      else expect(asked, name).toEqual([]);
    }
  });
});
