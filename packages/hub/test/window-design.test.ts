import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  encodePng,
  figmaWays,
  type DesignTold,
  type FigmaWays,
  type SecretTool,
} from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { SCREENS } from '@appdyno/testing/fake-screens.js';
import { asHost } from '@appdyno/testing/fake-host.js';
import { DESIGN_SAY, windowDesign } from '../src/window-design.js';

/** A login frame in dp: a title, a button whose words stand inside it, and a link under it. */
const FRAME = {
  frame: { name: 'Login', width: 360, height: 800 },
  nodes: [
    { id: '1:2', type: 'TEXT', x: 24, y: 100, w: 200, h: 34, text: 'Welcome' },
    { id: '1:4', name: 'Button', type: 'INSTANCE', x: 24, y: 610, w: 312, h: 50 },
    { id: '1:5', type: 'TEXT', x: 130, y: 624, w: 100, h: 22, text: 'Sign in' },
    { id: '1:6', type: 'TEXT', x: 24, y: 700, w: 200, h: 20, text: 'Forgot password?' },
  ],
};

// three pixels a dp, as density 480 has it: the button drawn 8 dp lower than designed, the texts around it in place
SCREENS['design-window'] = [
  { t: 'Welcome', b: [72, 300, 672, 402] },
  { c: 'android.widget.Button', t: 'Sign in', b: [72, 1854, 1008, 2004] },
  { t: 'Forgot password?', b: [72, 2100, 672, 2160] },
];

// a token is kept in a Mac's Keychain alone: the pane is the Mac's, wherever its test runs
asHost('darwin');

const KEY = 'AbCdEf1234567890';
const TOKEN = 'figd_test-token-of-this-window-0123456789';
const blank = (width: number, height: number, fill = 0) =>
  encodePng({ width, height, channels: 3, data: new Uint8Array(width * height * 3).fill(fill) });

/** A fake phone of density 480 on that screen, its picture black. */
function phone() {
  const d = new FakeDevice();
  d.screen = 'design-window';
  d.hello = { ...d.hello, screen: { ...d.hello.screen, density: 480 } };
  const png = blank(360, 800);
  d.screenshot = () =>
    Promise.resolve({ meta: { w: 360, h: 800, format: 'png', bytes: png.length }, data: png });
  return d;
}

/** The Mac's keychain tool, in memory, with Figma's token saved where given. */
const keychain =
  (saved?: string): SecretTool =>
  (_file, args) =>
    saved === undefined
      ? Promise.reject(Object.assign(new Error('not found'), { code: 44 }))
      : Promise.resolve(args.includes('-w') ? `${saved}\n` : 'attributes');

let was: FigmaWays;
let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'appdyno-window-design-'));
  vi.stubEnv('APPDYNO_STATE_DIR', join(folder, 'state'));
  was = figmaWays({ tool: keychain(), wait: () => Promise.resolve() });
});
afterEach(() => {
  figmaWays(was);
  vi.unstubAllEnvs();
  rmSync(folder, { recursive: true, force: true });
});

/** The pane of a window on that phone, and what it was told. */
function pane(measuring = false) {
  const told: Record<string, unknown>[] = [];
  const session = () => ({ tell: (m: Record<string, unknown>) => void told.push(m) });
  const design = windowDesign(new ServerContext(DEFAULT_POLICY, []), phone(), session, {
    measuring: () => measuring,
  });
  const send = (m: Record<string, unknown>) => design.onWindow({ op: 'control', ...m } as never);
  const answer = async () => {
    await expect.poll(() => told.some((m) => 'ok' in m), { timeout: 6_000 }).toBe(true);
    const found = told.find((m) => 'ok' in m) ?? {};
    told.length = 0;
    return found;
  };
  return { design, send, told, answer };
}

const frameFile = (withPicture: boolean) => {
  const file = join(folder, 'login.json');
  writeFileSync(file, JSON.stringify(FRAME));
  if (withPicture) writeFileSync(join(folder, 'login.png'), blank(720, 1_600, 255));
  return file;
};

describe("a window's Design pane", () => {
  it('lists every difference with where it stands, as parts of the screen, and the frame its picture and place', async () => {
    const { send, told, answer, design } = pane();
    expect(send({ name: 'designCompare', design: frameFile(true) })).toBe(true);
    const said = await answer();
    expect(told).toEqual([]);
    const compared = said.compared as DesignTold;
    expect(said).toMatchObject({ ok: true, name: 'design', text: compared.headline });
    expect(compared.headline).toMatch(/^Design "Login" 360×800 on Fake Phone 360×800 \(×1, /);
    expect(compared).toMatchObject({
      device: 'Fake Phone',
      unit: 'dp',
      compared: 4,
      matched: 4,
      below: 0,
    });
    // the answer's own line, as Copy copies it
    expect(compared.rows.map((r) => r.line)).toEqual([
      expect.stringMatching(/^≠ "Sign in" button: 8 dp lower\. Certain\. node 1:4, ref /),
    ]);
    expect(compared.rows.map(({ line: _, ...row }) => row)).toEqual([
      {
        kind: 'differs',
        label: 'Sign in',
        says: ['8 dp lower'],
        confidence: 'certain',
        node: { id: '1:4', type: 'INSTANCE', name: 'Button' },
        screen: { x: 24 / 360, y: 618 / 800, w: 312 / 360, h: 50 / 800 },
        design: { x: 24 / 360, y: 610 / 800, w: 312 / 360, h: 50 / 800 },
      },
    ]);
    expect(compared.place).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    // the frame's own picture, the person's to read alone
    const picture = compared.picture ?? '';
    expect(readFileSync(picture)).toEqual(blank(720, 1_600, 255));
    await design.end();
    expect(existsSync(picture)).toBe(false);
  });

  it('compares a frame that came with no picture, and says why there is none', async () => {
    const { send, answer } = pane();
    send({ name: 'designCompare', design: frameFile(false) });
    const compared = (await answer()).compared as DesignTold;
    expect(compared.rows).toHaveLength(1);
    expect(compared.picture).toBeUndefined();
    expect(compared.place).toBeUndefined();
    expect(compared.noPicture).toBe('no login.png beside the frame');
  });

  it('says how to add a token where a link is given with none saved, and reads no Figma', async () => {
    const { send, answer } = pane();
    send({ name: 'designCompare', design: `https://www.figma.com/design/${KEY}/App?node-id=1-1` });
    expect(await answer()).toEqual({
      op: 'answer',
      name: 'design',
      ok: false,
      text: DESIGN_SAY.noToken,
      hint: DESIGN_SAY.addToken,
    });
  });

  it('compares nothing while a measure runs', async () => {
    const { send, answer } = pane(true);
    send({ name: 'designCompare', design: frameFile(false) });
    expect(await answer()).toMatchObject({ ok: false, text: DESIGN_SAY.measuring });
  });

  it("posts a person's comment to the node chosen, pinned to its middle, once", async () => {
    const sent: { url: string; body: unknown }[] = [];
    figmaWays({
      tool: keychain(TOKEN),
      fetch: (url, init) => {
        sent.push({ url, body: JSON.parse(init.body as string) });
        return Promise.resolve(new Response(JSON.stringify({ id: '9' })));
      },
    });
    const { send, answer } = pane();
    send({ name: 'designCompare', design: frameFile(false) });
    await answer();
    const link = `https://www.figma.com/design/${KEY}/App?node-id=1-4`;
    send({ name: 'designComment', link, message: 'Sign in stands 8 dp lower.' });
    expect(await answer()).toMatchObject({ posted: true, ok: true, text: DESIGN_SAY.posted });
    expect(sent).toEqual([
      {
        url: `https://api.figma.com/v1/files/${KEY}/comments`,
        body: {
          message: 'Sign in stands 8 dp lower.',
          client_meta: { node_id: '1:4', node_offset: { x: 156, y: 25 } },
        },
      },
    ]);
  });

  it('posts nothing for a difference with no node, and says a refused token in words of its own', async () => {
    figmaWays({
      tool: keychain(TOKEN),
      fetch: () =>
        Promise.resolve(new Response(JSON.stringify({ err: 'Token expired' }), { status: 403 })),
    });
    const { send, answer } = pane();
    send({ name: 'designComment', link: `https://www.figma.com/design/${KEY}/App`, message: 'x' });
    expect(await answer()).toMatchObject({ posted: false, text: DESIGN_SAY.noNode });
    const link = `https://www.figma.com/design/${KEY}/App?node-id=1-4`;
    send({ name: 'designComment', link, message: 'Lower' });
    const said = await answer();
    expect(said).toMatchObject({ posted: false, ok: false, hint: DESIGN_SAY.newToken });
    expect(String(said.text)).toMatch(/^Figma refused the saved token \(403, "Token expired"\)/);
    expect(JSON.stringify(said)).not.toContain(TOKEN);
  });
});
