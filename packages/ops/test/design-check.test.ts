import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodePng } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { toolStep } from '../src/flow/tool-steps.js';
import { connect, withScreen } from './driving/shared.js';

/** A login frame in dp: a title, a subtitle, and a button whose words stand inside it. */
const FRAME = {
  frame: { name: 'Login', width: 360, height: 800 },
  nodes: [
    { id: '1:2', type: 'TEXT', x: 24, y: 100, w: 200, h: 34, text: 'Welcome' },
    { id: '1:3', type: 'TEXT', x: 24, y: 150, w: 200, h: 20, text: 'Sign in to go on' },
    { id: '1:4', name: 'Button', type: 'INSTANCE', x: 24, y: 610, w: 312, h: 50 },
    { id: '1:5', type: 'TEXT', x: 130, y: 624, w: 100, h: 22, text: 'Sign in' },
  ],
};

// three pixels a dp, as density 480 has it: the button drawn 8 dp lower than designed
withScreen('design-login', [
  { t: 'Welcome', b: [72, 300, 672, 402] },
  { t: 'Sign in to go on', b: [72, 450, 672, 510] },
  { c: 'android.widget.Button', t: 'Sign in', b: [72, 1854, 1008, 2004] },
]);

/** A fake phone of density 480 on that screen, its picture black: no colour is read from it. */
function phone() {
  const d = new FakeDevice();
  d.screen = 'design-login';
  d.hello = { ...d.hello, screen: { ...d.hello.screen, density: 480 } };
  const png = encodePng({ width: 360, height: 800, channels: 3, data: new Uint8Array(864_000) });
  d.screenshot = () =>
    Promise.resolve({ meta: { w: 360, h: 800, format: 'png', bytes: png.length }, data: png });
  return d;
}

const designFile = (value: unknown) => {
  const file = join(mkdtempSync(join(tmpdir(), 'appdyno-design-')), 'login.json');
  writeFileSync(file, JSON.stringify(value));
  return file;
};

describe('check_screen design', () => {
  it("compares an Android screen in dp, as its design is drawn, and says the button's place", async () => {
    const { call } = await connect(phone());
    const r = await call('check_screen', { check: 'design', design: designFile(FRAME) });
    expect(r.error, r.text).toBe(false);
    const [headline, line] = r.text.split('\n');
    expect(headline).toMatch(/^Design "Login" 360×800 on Fake Phone 360×800 \(×1, /);
    expect(line).toMatch(/^≠ "Sign in" button: 8 dp lower\. Certain\. node 1:4, ref \S+$/);
    expect(r.data).toMatchObject({
      same: false,
      differences: [{ kind: 'differs', label: 'Sign in', says: ['8 dp lower'] }],
    });
  });

  it('leaves out what a mask names, and finds the screen then as designed', async () => {
    const { call } = await connect(phone());
    const r = await call('check_screen', {
      check: 'design',
      design: designFile(FRAME),
      masks: [{ text: 'Sign in' }],
    });
    expect(r.data).toMatchObject({ same: true, differences: [] });
  });

  it('refuses a link, and a design check with no design', async () => {
    const { call } = await connect(phone());
    const link = await call('check_screen', {
      check: 'design',
      design: 'https://www.figma.com/design/AbCdEf1234567890/App?node-id=1-2',
    });
    expect(link.text).toMatch(/^INVALID_ARGUMENT: a link is not read/);
    const none = await call('check_screen', { check: 'design' });
    expect(none.data.code, none.text).toBe('INVALID_ARGUMENT');
  });

  it('is no step of a recorded flow: it only looks', () => {
    expect(toolStep('check_screen')({ check: 'design', design: '/tmp/login.json' }, {})).toBe(
      undefined,
    );
  });
});
