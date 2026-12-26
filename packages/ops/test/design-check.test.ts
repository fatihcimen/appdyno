import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodePng, encodePng, figmaWays, type SecretTool } from '@appdyno/core';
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

/** A frame's picture as Figma draws it, white, at two pixels a dp. */
const WHITE = encodePng({
  width: 720,
  height: 1_600,
  channels: 3,
  data: new Uint8Array(720 * 1_600 * 3).fill(255),
});

/** The run's own ways, which refuse the Keychain and the network: put back after each test. */
const refusing = figmaWays({});
figmaWays(refusing);
/** A state folder of the test's own, where what Figma gave is kept. */
const ownState = () =>
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-state-')));
afterEach(() => {
  figmaWays(refusing);
  vi.unstubAllEnvs();
});

/** Figma's API as a test answers it, each call kept by its path's last part, the images call's by `images`. */
function fakeFigma(images: () => Response) {
  const asked: string[] = [];
  const fetch = (link: string) => {
    const url = new URL(link);
    const kind = url.hostname === 'api.figma.com' ? (url.pathname.split('/').at(-1) ?? '') : 'png';
    asked.push(kind === KEY ? 'images' : kind);
    if (kind === KEY) asked.push(`scale ${String(url.searchParams.get('scale'))}`);
    const answer =
      kind === 'meta'
        ? new Response(JSON.stringify({ file: { version: '9' } }))
        : kind === 'nodes'
          ? new Response(JSON.stringify(REST))
          : kind === 'png'
            ? new Response(WHITE)
            : images();
    return Promise.resolve(answer);
  };
  return { fetch, asked };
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

  it('keeps in dir the screen with each difference outlined and numbered, the frame laid half over it, and the differences', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'appdyno-design-'));
    const design = join(folder, 'login.json');
    writeFileSync(design, JSON.stringify(FRAME));
    // the frame's picture beside it, as an agent's own Figma tool saves one
    writeFileSync(join(folder, 'login.png'), WHITE);
    const dir = join(folder, 'out');
    const { call } = await connect(phone());
    const r = await call('check_screen', { check: 'design', design, dir });
    expect(r.error, r.text).toBe(false);
    expect(r.text.split('\n').at(-1)).toBe(`in ${dir}: overlay.png, onion.png, diff.json`);
    expect(r.data).toMatchObject({ files: ['overlay.png', 'onion.png', 'diff.json'] });
    // where each stands is diff.json's alone
    expect((r.data.differences as object[]).map((d) => 'boxes' in d)).toEqual([false]);
    const diff = JSON.parse(readFileSync(join(dir, 'diff.json'), 'utf8')) as {
      differences: { boxes: unknown }[];
    };
    expect(diff.differences.map((d) => d.boxes)).toEqual([
      { design: { x: 24, y: 610, w: 312, h: 50 }, screen: { x: 24, y: 618, w: 312, h: 50 } },
    ]);
    // a pixel a dp: the button's top edge in blue where the design has it, in red where the screen has it
    const overlay = decodePng(readFileSync(join(dir, 'overlay.png')));
    const at = (x: number, y: number) =>
      overlay
        ? [...overlay.data.subarray((y * overlay.width + x) * 3, (y * overlay.width + x) * 3 + 3)]
        : [];
    expect([at(100, 610), at(100, 619), at(100, 640)]).toEqual([
      [30, 110, 230],
      [214, 40, 40],
      [0, 0, 0],
    ]);
    // the white frame half over the black screen
    expect(decodePng(readFileSync(join(dir, 'onion.png')))?.data.subarray(0, 3)).toEqual(
      new Uint8Array([128, 128, 128]),
    );
    // with no picture beside the frame, no onion, and the answer says why
    const bare = designFile(FRAME);
    const none = await call('check_screen', {
      check: 'design',
      design: bare,
      dir: join(folder, 'two'),
    });
    expect(none.text).toContain('no picture of the frame: no login.png beside the frame');
    expect(none.data).toMatchObject({ files: ['overlay.png', 'diff.json'] });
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

  it("reads a Figma link with the saved token, its picture at the device's scale where the frame gives no colours, and compares as with a file", () =>
    onHost('darwin', async () => {
      ownState();
      const drew = () => new Response(JSON.stringify({ err: null, images: { '1:1': null } }));
      const figma = fakeFigma(drew);
      figmaWays({ tool: keychain(TOKEN), fetch: figma.fetch });
      const { call } = await connect(phone());
      const r = await call('check_screen', { check: 'design', design: LINK });
      expect(r.error, r.text).toBe(false);
      expect(r.text).not.toContain(TOKEN);
      expect(r.text.split('\n')[1]).toMatch(
        /^≠ "Sign in" button: 8 dp lower\. Certain\. node 1:4, /,
      );
      // three pixels a dp, as density 480 has it
      expect(figma.asked).toEqual(['meta', 'nodes', 'images', 'scale 3']);
      expect(r.text).toContain('no picture of the frame: Figma drew no picture of node 1:1 (');
    }));

  it("asks a kept frame's picture of the images call alone, and goes on without it where Figma refuses", () =>
    onHost('darwin', async () => {
      ownState();
      let images = () =>
        new Response(JSON.stringify({ status: 429, err: 'Rate limit exceeded' }), {
          status: 429,
          headers: { 'Retry-After': '600' },
        });
      const figma = fakeFigma(() => images());
      figmaWays({ tool: keychain(TOKEN), fetch: figma.fetch });
      const { call } = await connect(phone());
      const refused = await call('check_screen', { check: 'design', design: LINK });
      expect(refused.error, refused.text).toBe(false);
      expect(figma.asked).toEqual(['meta', 'nodes', 'images', 'scale 3']);
      expect(refused.text).toContain(
        "no picture of the frame: Figma limits this token's reads: try again in 10 minutes (or give check_screen the frame as a file",
      );
      expect(refused.text).toContain('≠ "Sign in" button: 8 dp lower');
      // the next reads the kept frame by its meta, and asks its picture alone, never the nodes again
      figma.asked.length = 0;
      images = () =>
        new Response(
          JSON.stringify({
            images: { '1:1': 'https://figma-alpha-api.s3.us-west-2.amazonaws.com/a' },
          }),
        );
      const drawn = await call('check_screen', { check: 'design', design: LINK });
      expect(figma.asked).toEqual(['meta', 'images', 'scale 3', 'png']);
      expect(drawn.text).not.toContain('no picture');
      expect(drawn.text).not.toContain('colours: the design gives none');
      // and the one after by its meta alone, the picture kept beside the frame
      figma.asked.length = 0;
      await call('check_screen', { check: 'design', design: LINK });
      expect(figma.asked).toEqual(['meta']);
    }));

  it('is no step of a recorded flow: it only looks', () => {
    expect(toolStep('check_screen')({ check: 'design', design: '/tmp/login.json' }, {})).toBe(
      undefined,
    );
  });
});
