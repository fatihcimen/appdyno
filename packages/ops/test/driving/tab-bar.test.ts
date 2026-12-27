import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { iosScreen } from '@appdyno/driver-apple';
import type { WireNode } from '@appdyno/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { wireTree } from '@appdyno/testing/fake-agent.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { act, connect } from './shared.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-driving-')));
});

const SHOWN = 1 | 16;
const all: WireNode['b'] = [0, 0, 428, 926];

/** A shop's results on an iPhone as its tree came: the pages, then the tab bar; a card and a row end under it. */
const shop = () => {
  const t = wireTree([
    { p: 0, c: 'Other', b: all, f: SHOWN },
    { p: 1, c: 'Other', b: all, f: SHOWN },
    { p: 1, c: 'TabBar', d: 'Tab Bar', b: [0, 843, 428, 926], f: SHOWN },
    { p: 2, c: 'CollectionView', b: [0, 91, 428, 843], f: SHOWN | 8 },
    { p: 4, c: 'Cell', d: 'Wireless headphones', b: [216, 738, 420, 1086], f: SHOWN | 2 },
    { p: 4, c: 'Cell', d: 'Gift card', b: [0, 810, 428, 900], f: SHOWN | 2 },
    { p: 4, c: 'Cell', d: 'Speaker', b: [8, 300, 212, 648], f: SHOWN | 2 },
    ...['Home', 'Cart', 'Mail'].map((d, n) => ({
      p: 3,
      c: 'Button',
      d,
      b: [2 + n * 171, 844, 84 + n * 171, 892] as WireNode['b'],
      f: SHOWN | 2,
    })),
  ]);
  for (const n of t.nodes) if (n.p === -1) n.b = all;
  return t;
};

class Phone extends FakeDevice {
  constructor() {
    super();
    Object.defineProperty(this, 'platform', { value: 'ios' });
    Object.defineProperty(this, 'platformScreen', { value: iosScreen });
    this.hello = {
      ...this.hello,
      platform: 'ios',
      screen: { w: 428, h: 926, density: 3, rotation: 0 },
    };
  }
  override current() {
    return shop();
  }
}

describe('a card half under the tab bar', () => {
  const tapped = async (text: string) => {
    const d = new Phone();
    const { call } = await connect(d);
    const read = await call('read_screen');
    const r = await call('tap_screen', { selector: { text } });
    return { at: act(d).at(-1), text: r.text, read: read.text };
  };

  it(
    'is listed at its middle and touched above the bar, which the answer says',
    fakeTimed(async () => {
      const r = await tapped('Wireless headphones');
      expect(r.read).toMatch(/"Wireless headphones" 318,912/);
      expect(r.at).toMatchObject({ kind: 'tap', x: 318, y: 791 });
      expect(r.text).toMatch(/at 318,791, above the bar of @\w+ "Mail"/);
    }),
  );

  it(
    "names the tab that stands at a row's middle, and says nothing of a card above the bar",
    fakeTimed(async () => {
      const over = await tapped('Gift card');
      expect(over.at).toMatchObject({ x: 214, y: 827 });
      expect(over.text).toMatch(/at 214,827, clear of @\w+ "Cart" at its middle/);
      const clear = await tapped('Speaker');
      expect(clear.at).toMatchObject({ x: 110, y: 474 });
      expect(clear.text).not.toMatch(/clear of|above the bar/);
    }),
  );
});
