import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { SCREENS } from '@appdyno/testing/fake-screens.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { describe, expect, it } from 'vitest';
import { FIRST_CONTENT_MS, NOTHING_LISTED } from '../src/noticed.js';
import { connect } from './truth-client.js';

// a window with nothing in it yet, as a React Native app's while its code loads, and a game's that draws it all itself
SCREENS.blank = [{ c: 'android.view.View', b: [0, 0, 1080, 2400] }];

/** A launch whose screen lists nothing, and its first content `lateMs` later, or never. */
class FillsLate extends FakeDevice {
  constructor(readonly lateMs: number | undefined) {
    super();
  }
  override launch(pkg: string) {
    return super.launch(pkg).then(() => {
      this.screen = 'blank';
      if (this.lateMs !== undefined) setTimeout(() => (this.screen = 'home'), this.lateMs);
    });
  }
}

describe('a launch whose screen lists nothing', () => {
  it(
    'answers with its first content, where it comes within the watch',
    fakeTimed(async () => {
      const { call } = await connect(new FillsLate(1_200));
      const r = await call('launch_app', { app: 'dev.app' });
      expect(r.text).toContain('"Ana sayfa"');
      expect(r.text).not.toContain(NOTHING_LISTED);
    }),
  );

  it(
    'says so once the watch is over, where nothing comes, as of a game: that watch is all it waits',
    fakeTimed(async () => {
      const { call } = await connect(new FillsLate(undefined));
      const started = Date.now();
      const r = await call('launch_app', { app: 'dev.app' });
      expect(r.text).toContain(NOTHING_LISTED);
      expect(r.text).toMatch(/^0 elements: /m);
      const took = Date.now() - started;
      expect(took).toBeGreaterThanOrEqual(FIRST_CONTENT_MS);
      expect(took).toBeLessThan(FIRST_CONTENT_MS + 4_000);
    }),
  );
});
