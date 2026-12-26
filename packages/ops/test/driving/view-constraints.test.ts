import { must, type NativeView, type ViewTree } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { connect } from './shared.js';

const WINDOW = { x: 0, y: 0, width: 402, height: 874 };
const BADGE: NativeView = {
  class: 'UIView',
  rect: { x: 342, y: 794, width: 44, height: 22 },
  id: 'uikit_badge',
  parent: 0,
};
const LINES = [
  'width = 44 @750',
  'height = width * 0.5 @1000',
  'leading >= #hunter2_box.trailing @1000',
];
const TREE: ViewTree = {
  truncated: false,
  views: [
    { class: 'UIWindow', rect: WINDOW },
    BADGE,
    { class: 'UILabel', rect: { x: 16, y: 116, width: 370, height: 20 }, text: 'Total', parent: 0 },
    { class: 'UILabel', rect: { x: 16, y: 140, width: 370, height: 20 }, text: 'Tax', parent: 0 },
  ],
};

/**
 * A simulator's probe as a fake: the whole tree, and the view a read names with `placed` as its constraints; `moves`
 * gives the trees of the reads that ask for one, in turn, as a screen that changes between them.
 */
function simulator(placed: string[] | null = LINES, moves: ViewTree[] = []) {
  const asked: (number | undefined)[] = [];
  const views = (at?: number) => {
    asked.push(at);
    const tree = at === undefined ? TREE : (moves.shift() ?? TREE);
    return Promise.resolve({
      ...tree,
      views: tree.views.map((v, i) => (i === at && placed ? { ...v, constraints: placed } : v)),
    });
  };
  const d = Object.assign(new FakeDevice(), { views });
  Object.defineProperty(d, 'platform', { value: 'ios' });
  return { d, asked };
}

describe('one native view and the constraints that place it', () => {
  it('names the view a selector names, reads it again with its constraints, and cleans both', async () => {
    const { d, asked } = simulator();
    const { call } = await connect(d, { policy: { secrets: ['hunter2'] } });
    const r = await call('read_screen', { views: true, selector: { id: 'uikit_badge' } });
    expect(r.text).toBe(
      'UIView #uikit_badge 342,794 44x22\n  width = 44 @750\n  height = width * 0.5 @1000\n  leading >= #•••_box.trailing @1000',
    );
    expect(asked).toEqual([undefined, 1]);
    expect(r.data).toMatchObject({ elements: 1, views: [{ id: 'uikit_badge', parent: 0 }] });
    expect(r.data.views?.[0]?.constraints?.[2]).toBe('leading >= #•••_box.trailing @1000');
  });

  it('lists each view that matches with the index that names it, and reads none of their constraints', async () => {
    const { d, asked } = simulator();
    const { call } = await connect(d);
    const r = await call('read_screen', { views: true, selector: { role: 'UILabel' } });
    expect(r.text).toBe(
      '2 views match: selector index names one, with its constraints\n0: UILabel "Total" 16,116 370x20\n1: UILabel "Tax" 16,140 370x20',
    );
    expect(asked).toEqual([undefined]);
    const second = await call('read_screen', {
      views: true,
      selector: { role: 'UILabel', index: 1 },
    });
    expect(second.text.split('\n')[0]).toBe('UILabel "Tax" 16,140 370x20');
    expect(asked).toEqual([undefined, undefined, 3]);
    expect((await call('read_screen', { views: true, selector: { text: 'none' } })).text).toBe(
      'not found (4 views)',
    );
  });

  it('follows a view the screen moved between the reads, once, and says a screen that keeps moving', async () => {
    const moved = (y: number): ViewTree => ({
      ...TREE,
      views: [must(TREE.views[0], 'the window'), { ...BADGE, rect: { ...BADGE.rect, y } }],
    });
    const once = simulator(LINES, [moved(700), moved(700)]);
    const r = await (
      await connect(once.d)
    ).call('read_screen', { views: true, selector: { id: 'uikit_badge' } });
    expect(r.text.split('\n')[0]).toBe('UIView #uikit_badge 342,700 44x22');
    expect(once.asked).toEqual([undefined, 1, 1]);
    const keeps = simulator(LINES, [moved(700), moved(600)]);
    expect(
      (
        await (
          await connect(keeps.d)
        ).call('read_screen', { views: true, selector: { id: 'uikit_badge' } })
      ).text,
    ).toBe(
      'STALE: the screen changed as its views were read\nhint: read_screen views, then ask again',
    );
  });

  it("says a probe of an earlier version's reads no constraints, and what puts this one in", async () => {
    const { d } = simulator(null);
    const r = await (
      await connect(d)
    ).call('read_screen', {
      views: true,
      selector: { id: 'uikit_badge' },
    });
    expect(r.text).toBe(
      "UNSUPPORTED: the view probe in this app is an earlier version's, which reads no constraints\nhint: launch_app restart:true probe:true puts this one in",
    );
  });

  it('leaves a selector without views to the elements, as before', async () => {
    const { call } = await connect(new FakeDevice());
    const r = await call('read_screen', { selector: { text: 'nothing here' } });
    expect(r.text).toMatch(/^not found \(\d+ elements\)$/);
  });
});
