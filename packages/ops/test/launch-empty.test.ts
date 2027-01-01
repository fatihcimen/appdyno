import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { SCREENS } from '@appdyno/testing/fake-screens.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { describe, expect, it } from 'vitest';
import { FIRST_CONTENT_MS, NOTHING_LISTED, OPENING_MS, STILL_OPENING } from '../src/noticed.js';
import { connect } from './truth-client.js';

// a window with nothing in it yet, as a React Native app's while its code loads, and a game's that draws it all itself
SCREENS.blank = [{ c: 'android.view.View', b: [0, 0, 1080, 2400] }];

// a shop's opening screen on a phone: a line at its foot, and nothing that takes a touch
SCREENS.opening = [{ t: '© 2012-2027', b: [300, 2200, 780, 2260] }];
// a page with few words that is the app's own: one of them is a button
SCREENS.short = [
  { t: 'Hazır', b: [300, 600, 780, 660] },
  { c: 'android.widget.Button', t: 'Başla', b: [300, 2200, 780, 2260], f: 19 },
];

// the first page of an app that Xcode makes, and one whose field says that it takes text and not that it takes a touch
SCREENS.hello = [{ t: 'Hello, world!', b: [300, 1100, 780, 1160] }];
SCREENS.asks = [
  { t: 'Your name', b: [300, 600, 780, 660] },
  { c: 'android.widget.EditText', h: 'Name', b: [300, 700, 780, 800], f: 1 | 4 | 16 | 128 },
];

/** A start whose screen lists nothing, or what `first` does, and its first content `lateMs` later, or never. */
class FillsLate extends FakeDevice {
  override running = false;
  constructor(
    readonly lateMs: number | undefined,
    readonly first = 'blank',
  ) {
    super();
  }
  override launch(pkg: string) {
    return super.launch(pkg).then(() => {
      this.screen = this.first;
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

describe('a launch whose screen shows an opening page', () => {
  it(
    'answers with the page that comes after it, where it comes within the watch',
    fakeTimed(async () => {
      const { call } = await connect(new FillsLate(3_400, 'opening'));
      const r = await call('launch_app', { app: 'dev.app' });
      expect(r.text).toContain('"Ana sayfa"');
      expect(r.text).not.toContain('2012-2027');
      expect(r.text).not.toContain(STILL_OPENING);
    }),
  );

  it(
    'says that it may still be opening once the watch is over, with what it shows',
    fakeTimed(async () => {
      const { call } = await connect(new FillsLate(undefined, 'opening'));
      const started = Date.now();
      const r = await call('launch_app', { app: 'dev.app' });
      expect(r.text).toContain('2012-2027');
      expect(r.text).toContain(STILL_OPENING);
      const took = Date.now() - started;
      expect(took).toBeGreaterThanOrEqual(OPENING_MS);
      expect(took).toBeLessThan(OPENING_MS + 4_000);
    }),
  );

  it(
    'waits for nothing more where a page of few words has a button',
    fakeTimed(async () => {
      const { call } = await connect(new FillsLate(undefined, 'short'));
      const started = Date.now();
      const r = await call('launch_app', { app: 'dev.app' });
      expect(r.text).toContain('"Başla"');
      expect(r.text).not.toContain(STILL_OPENING);
      expect(Date.now() - started).toBeLessThan(FIRST_CONTENT_MS);
    }),
  );

  it(
    'waits for nothing more where a page of few words has a field to type in',
    fakeTimed(async () => {
      const { call } = await connect(new FillsLate(undefined, 'asks'));
      const started = Date.now();
      const r = await call('launch_app', { app: 'dev.app' });
      expect(r.text).toContain('textField');
      expect(r.text).not.toContain(STILL_OPENING);
      expect(Date.now() - started).toBeLessThan(FIRST_CONTENT_MS);
    }),
  );

  it(
    'waits for the page after it too where the screen listed nothing before it',
    fakeTimed(async () => {
      const device = new FillsLate(3_000);
      const launch = device.launch.bind(device);
      device.launch = (pkg) =>
        launch(pkg).then(() => void setTimeout(() => (device.screen = 'opening'), 1_000));
      const { call } = await connect(device);
      const r = await call('launch_app', { app: 'dev.app' });
      expect(r.text).toContain('"Ana sayfa"');
      expect(r.text).not.toContain(STILL_OPENING);
    }),
  );

  it(
    'waits so once for an app whose page is no more than that, and says no more of it at its next start',
    fakeTimed(async () => {
      const { call } = await connect(new FillsLate(undefined, 'hello'));
      const launched = async () => {
        const from = Date.now();
        const { text } = await call('launch_app', { app: 'dev.app' });
        expect(text).toContain('started dev.app');
        return { ms: Date.now() - from, opens: text.includes(STILL_OPENING) };
      };
      const first = await launched();
      expect(first.ms).toBeGreaterThanOrEqual(OPENING_MS);
      expect(first.opens).toBe(true);
      const next = await launched();
      expect(next.ms).toBeLessThan(FIRST_CONTENT_MS);
      expect(next.opens).toBe(false);
    }),
  );

  it(
    'waits for nothing where the app ran already and only came to the front',
    fakeTimed(async () => {
      const device = new FillsLate(undefined, 'hello');
      device.running = true;
      const { call } = await connect(device);
      const started = Date.now();
      const r = await call('launch_app', { app: 'dev.app' });
      expect(r.text).toContain('brought dev.app to the front');
      expect(r.text).toContain('Hello, world!');
      expect(r.text).not.toContain(STILL_OPENING);
      expect(Date.now() - started).toBeLessThan(FIRST_CONTENT_MS);
    }),
  );
});
