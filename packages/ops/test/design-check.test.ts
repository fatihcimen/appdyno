import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodePng, figmaWays, type SecretTool } from '@appdyno/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { onHost } from '@appdyno/testing/fake-host.js';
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

const KEY = 'AbCdEf1234567890';
const LINK = `https://www.figma.com/design/${KEY}/App?node-id=1-1`;
const TOKEN = 'figd_test-token-of-this-file-0123456789';

/** The frame as Figma's nodes answer gives it. */
const REST = {
  nodes: {
    '1:1': {
      document: {
        id: '1:1',
        name: 'Login',
        type: 'FRAME',
        absoluteBoundingBox: { x: 0, y: 0, width: 360, height: 800 },
        children: FRAME.nodes.map(({ x, y, w, h, text, ...n }) => ({
          ...n,
          ...(text && { characters: text }),
          absoluteBoundingBox: { x, y, width: w, height: h },
        })),
      },
    },
  },
};

/** The Mac's keychain tool, in memory, with `saved` as Figma's token where given. */
const keychain =
  (saved?: string): SecretTool =>
  (_file, args) =>
    saved === undefined
      ? Promise.reject(Object.assign(new Error('not found'), { code: 44 }))
      : Promise.resolve(args.includes('-w') ? `${saved}\n` : 'attributes');

const noNetwork = () => Promise.reject(new Error('a test reaches no network'));

/** The run's own ways, which refuse the Keychain and the network: put back after each test. */
const refusing = figmaWays({});
figmaWays(refusing);
afterEach(() => {
  figmaWays(refusing);
});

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

  it('refuses a Figma link where no token is saved, saying how to save one, and a design check with no design', () =>
    onHost('darwin', async () => {
      figmaWays({ tool: keychain(), fetch: noNetwork });
      const { call } = await connect(phone());
      const link = await call('check_screen', { check: 'design', design: LINK });
      expect(link.text).toMatch(/^INVALID_ARGUMENT: a link is not read: no Figma token is saved/);
      expect(link.data.hint).toMatch(
        /^save one with appdyno figma token, which reads it from standard input/,
      );
      const none = await call('check_screen', { check: 'design' });
      expect(none.data.code, none.text).toBe('INVALID_ARGUMENT');
    }));

  it('refuses any link but a Figma one, and reads nothing', async () => {
    const fetch = vi.fn(noNetwork);
    figmaWays({ tool: keychain(TOKEN), fetch });
    const { call } = await connect(phone());
    for (const design of [
      'https://example.com/login.json',
      'http://www.figma.com/design/AbCdEf1234567890/App',
    ])
      expect((await call('check_screen', { check: 'design', design })).text).toMatch(
        /^INVALID_ARGUMENT: a link is not read, but a Figma frame's/,
      );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reads a Figma link with the saved token, at the device's scale, and compares as with a file", () =>
    onHost('darwin', async () => {
      const asked: URL[] = [];
      const fetch = (link: string) => {
        const url = new URL(link);
        asked.push(url);
        const answer = url.pathname.endsWith('/meta')
          ? { file: { version: '9' } }
          : url.pathname.endsWith('/nodes')
            ? REST
            : { images: { '1:1': null } };
        return Promise.resolve(new Response(JSON.stringify(answer)));
      };
      figmaWays({ tool: keychain(TOKEN), fetch });
      const { call } = await connect(phone());
      const r = await call('check_screen', { check: 'design', design: LINK });
      expect(r.error, r.text).toBe(false);
      expect(r.text).not.toContain(TOKEN);
      expect(r.text.split('\n')[1]).toMatch(
        /^≠ "Sign in" button: 8 dp lower\. Certain\. node 1:4, /,
      );
      expect(asked.map((u) => u.pathname.split('/').at(-1))).toEqual(['meta', 'nodes', KEY]);
      // three pixels a dp, as density 480 has it
      expect(asked[2]?.searchParams.get('scale')).toBe('3');
    }));

  it('is no step of a recorded flow: it only looks', () => {
    expect(toolStep('check_screen')({ check: 'design', design: '/tmp/login.json' }, {})).toBe(
      undefined,
    );
  });
});
