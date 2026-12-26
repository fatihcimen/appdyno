import type { Tree } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { tree } from '@appdyno/testing/fake-screens.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { act, connect } from './shared.js';

/**
 * The fake app on its home screen, whose first `away` reads are of the launcher, as the app in front, while the app is:
 * as an iPhone's runner named and read the home screen app a moment, and the next read had the app (iOS 27.2).
 */
class Lagging extends FakeDevice {
  reads = 0;
  constructor(private readonly away: number) {
    super();
  }
  override current(): Tree {
    const t = super.current();
    if (++this.reads > this.away) return t;
    return tree([{ t: 'Telefon', b: [0, 2000, 270, 2200] }], 'com.android.launcher');
  }
}

const tapForm = async (d: Lagging) => {
  const { call } = await connect(d);
  return call('tap_screen', { selector: { text: 'Form' } });
};

describe('a front app the reads name late', () => {
  it(
    'is read once more before a touch is refused for it, and the touch goes',
    fakeTimed(async () => {
      // the reads a refused touch makes, the last of them the screen its answer shows
      const away = new Lagging(Infinity);
      const refused = await tapForm(away);
      expect(refused.text).toMatch(
        /^NOT_FOUND: .*dev\.app is not in front \(com\.android\.launcher\)/,
      );
      expect(refused.text).not.toContain('foreground: dev.app');
      // the app named in front from that last read on
      const d = new Lagging(away.reads - 1);
      const r = await tapForm(d);
      expect(r.text).not.toMatch(/is not in front/);
      expect(r.error).toBe(false);
      expect(r.text.split('\n')[0]).toMatch(/^tapped @[\w-]+ "Form"$/);
      expect(act(d).at(-1)).toMatchObject({ kind: 'tap', x: 540, y: 350 });
    }),
  );
});
