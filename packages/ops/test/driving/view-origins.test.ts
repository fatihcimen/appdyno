import type { NativeView, UiElement, ViewTree } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { connect } from './shared.js';

const SCREEN = { x: 0, y: 0, width: 402, height: 874 };
const swiftui = { origin: 'SwiftUI', from: 'swiftui' } as const;
/** A SwiftUI screen as a 1.5 probe is to give it, written to its rule and not recorded: a view, its modifier, its layer. */
const VIEWS: NativeView[] = [
  { class: 'UIWindow', rect: SCREEN, origin: 'UIKit', part: 'system' },
  {
    class: 'SwiftUI._UIHostingView<App.Root>',
    rect: SCREEN,
    parent: 0,
    origin: 'SwiftUI',
    part: 'host',
  },
  { class: 'SwiftUI._PaddingLayout', rect: SCREEN, parent: 1, part: 'modifier', ...swiftui },
  {
    class: 'SwiftUI.Button<SwiftUI.Text>',
    rect: { x: 16, y: 100, width: 120, height: 44 },
    parent: 2,
    part: 'view',
    label: 'Pay hunter2',
    modifiers: ['buttonStyle', 'padding'],
    order: 3,
    paints: false,
    ...swiftui,
  },
  {
    class: 'CGDrawingLayer',
    rect: { x: 16, y: 100, width: 120, height: 44 },
    parent: 1,
    origin: 'SwiftUI',
    part: 'layer',
    drawn: 3,
  },
  {
    class: 'UISwitch',
    rect: { x: 300, y: 200, width: 51, height: 31 },
    parent: 1,
    origin: 'SwiftUI',
    part: 'made',
    id: 'wifi',
  },
];
const TREE: ViewTree = { truncated: false, views: VIEWS };

function device() {
  const asked: [number | undefined, UiElement[] | undefined][] = [];
  const d = Object.assign(new FakeDevice(), {
    views: (at?: number, elements?: UiElement[]) => (
      asked.push([at, elements]),
      Promise.resolve(TREE)
    ),
  });
  Object.defineProperty(d, 'platform', { value: 'ios' });
  return { d, asked };
}

describe('the origins of the native views of a screen', () => {
  it('are counted in a line, tagged where they change, and given whole as data', async () => {
    const { d, asked } = device();
    const { call } = await connect(d, { policy: { secrets: ['hunter2'] } });
    const r = await call('read_screen', { views: true, raw: true });
    expect(r.text).toBe(
      [
        'framework: SwiftUI',
        'origins: 3 SwiftUI, 1 system',
        '[UIKit] UIWindow > [SwiftUI] SwiftUI._UIHostingView<…> host 0,0 402x874',
        ' SwiftUI.Button<…> "Pay •••" 16,100 120x44',
        ' UISwitch (made by SwiftUI) #wifi 300,200 51x31',
        '1 drawing layer and 1 modifier not listed: raw has them',
      ].join('\n'),
    );
    expect(r.data.views?.[3]).toMatchObject({
      origin: 'SwiftUI',
      part: 'view',
      from: 'swiftui',
      modifiers: ['buttonStyle', 'padding'],
      order: 3,
      paints: false,
    });
    expect(r.data.views?.[4]).toMatchObject({ part: 'layer', drawn: 3 });
    // the screen as it was just read goes to the device with the read of the views
    expect(asked).toHaveLength(1);
    expect(asked[0]?.[0]).toBeUndefined();
    expect(Array.isArray(asked[0]?.[1])).toBe(true);
  });

  it('answer a selector for a SwiftUI view with its modifiers and what places it, with no second read', async () => {
    const { d, asked } = device();
    const { call } = await connect(d);
    const r = await call('read_screen', { views: true, selector: { role: 'Button' } });
    expect(r.text).toBe(
      '[SwiftUI] SwiftUI.Button<…> "Pay hunter2" 16,100 120x44\n  modifiers: buttonStyle, padding\n  placed by SwiftUI: no constraints',
    );
    expect(r.data.views?.[0]?.constraints).toEqual(['placed by SwiftUI: no constraints']);
    expect(asked).toHaveLength(1);
    // a view of the platform's own walk is read again for its constraints, with the same elements
    await call('read_screen', { views: true, selector: { id: 'wifi' } }).catch(() => undefined);
    expect(asked.map(([at]) => at).slice(1)).toEqual([undefined, 5]);
    expect(asked[2]?.[1]).toBe(asked[1]?.[1]);
  });
});
