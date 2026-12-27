import { describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { act, connect, withScreen } from './shared.js';

/** Visible and enabled, as a layout that takes no touch is. */
const PLAIN = 1 | 16;
const id = (name: string) => `dev.app:id/${name}`;

/** A page of an Android app: its layout with an id and no words, a card in it, and one that has been put away. */
const page = (name: string) => {
  withScreen(name, [
    { c: 'android.widget.LinearLayout', id: id('loaded'), b: [0, 200, 1080, 1400], f: PLAIN },
    { p: 1, c: 'android.widget.Button', t: 'Result 1', b: [0, 200, 1080, 300], f: PLAIN | 2 },
    { p: 1, c: 'android.widget.FrameLayout', id: id('card'), b: [0, 400, 1080, 800], f: PLAIN },
    { p: 3, t: 'Total', b: [0, 420, 1080, 480] },
    { c: 'android.widget.FrameLayout', id: id('gone_by'), b: [0, 1500, 1080, 1700], f: 16 },
    { c: 'android.widget.FrameLayout', id: id('below'), b: [0, 2500, 1080, 2900], f: PLAIN },
    // a list's own layout, longer than the screen it is on
    { c: 'android.widget.LinearLayout', id: id('long'), b: [0, 900, 1080, 9000], f: PLAIN },
  ]);
  const d = new FakeDevice();
  d.screen = name;
  return d;
};

describe('a view named by its id alone', () => {
  it('is on the screen to a check, a wait and a read by selector, though no list holds it', async () => {
    const { call } = await connect(page('by-id-checks'));
    const listed = await call('read_screen');
    expect(listed.text).not.toContain('loaded');
    for (const name of ['loaded', 'card', 'long']) {
      const selector = { id: name };
      expect((await call('check_element', { selector })).text).toMatch(/^check passed: /);
      const gone = await call('check_element', { selector, check: 'absent' });
      expect(gone.data.code).toBe('CHECK_FAILED');
      expect(gone.text).toContain(`id="${name}" is on the screen: `);
      expect((await call('check_element', { selector, timeoutMs: 300 })).error).toBe(false);
    }
    const read = await call('read_screen', { selector: { id: 'card' } });
    expect(read.data.matches).toMatchObject([
      { id: 'card', label: '', bounds: { x: 0, y: 400, w: 1080, h: 400 } },
    ]);
  });

  it('is not there once it is put away, or off the screen', async () => {
    const { call } = await connect(page('by-id-gone'));
    for (const name of ['gone_by', 'below', 'none_such']) {
      const selector = { id: name };
      expect((await call('check_element', { selector, check: 'absent' })).error).toBe(false);
      expect((await call('check_element', { selector })).data.code).toBe('CHECK_FAILED');
    }
  });

  it('is touched at a place of its own, as one named by its ref is', async () => {
    const d = page('by-id-touch');
    const { call } = await connect(d);
    expect((await call('tap_screen', { selector: { id: 'card' } })).error).toBe(false);
    expect(act(d).at(-1)).toMatchObject({ kind: 'tap', x: 540, y: 600 });
  });

  it('gives way to what the list holds by that id', async () => {
    withScreen('by-id-both', [
      { c: 'android.widget.FrameLayout', id: id('name'), b: [0, 200, 1080, 600], f: PLAIN },
      { p: 1, c: 'android.widget.EditText', id: id('name'), b: [0, 300, 1080, 400], f: PLAIN | 4 },
    ]);
    const d = new FakeDevice();
    d.screen = 'by-id-both';
    const { call } = await connect(d);
    const read = await call('read_screen', { selector: { id: 'name' } });
    expect(read.data.matches).toMatchObject([{ role: 'textField' }]);
  });

  it('is recorded by its id', async () => {
    const { call } = await connect(page('by-id-record'));
    await call('run_flow', { action: 'record' });
    await call('check_element', { selector: { id: 'loaded' } });
    await call('check_element', { selector: { id: 'card' }, timeoutMs: 300 });
    await call('tap_screen', { selector: { id: 'card' } });
    const shown = await call('run_flow', { action: 'stop' });
    expect(shown.text).toContain('assert id=loaded');
    expect(shown.text).toContain('wait_for id=card');
    expect(shown.text).toContain('tap id=card');
  });
});
