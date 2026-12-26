import { assert, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { NODE_FLAGS, type AuditType, type Tree, type WireNode } from '@appdyno/protocol';
import {
  decodePng,
  elementsOf,
  evaluate,
  must,
  pictureOf,
  scanSummary,
  type Image,
} from '@appdyno/core';
import type { Adb } from '../src/adb.js';
import { auditAndroid } from '../src/audit.js';
import { AndroidDevice } from '../src/device.js';

/** A 1080×2400 screen at 2.625 px/dp (420 dpi), white, every pixel `fill` until painted. */
const W = 1080;
const H = 2400;
const SCALE = 420 / 160;
const canvas = (): Image => ({
  width: W,
  height: H,
  channels: 4,
  data: new Uint8Array(W * H * 4).fill(255),
});
type Box = [number, number, number, number];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function paint(img: Image, [l, t, r, b]: Box, hex: string) {
  const colour = [...rgb(hex), 255];
  for (let y = t; y < b; y++)
    for (let x = l; x < r; x++) img.data.set(colour, (y * img.width + x) * 4);
}
/** Text-like strokes of `hex` inside a box: 3 px bars every 12 px, the middle half of its height. */
function strokes(img: Image, [l, t, r, b]: Box, hex: string) {
  const h = b - t;
  for (let x = l + 4; x + 3 <= r - 4; x += 12) paint(img, [x, t + h / 4, x + 3, b - h / 4], hex);
}
/** PNG of an RGBA image, every row filter 1 (Sub), as a device's encoder may write it. */
function encodePng(img: Image): Buffer {
  const stride = img.width * 4;
  const raw = Buffer.alloc(img.height * (stride + 1));
  for (let y = 0; y < img.height; y++) {
    raw[y * (stride + 1)] = 1;
    for (let x = 0; x < stride; x++) {
      const v = must(img.data[y * stride + x], 'a byte');
      const left = x >= 4 ? must(img.data[y * stride + x - 4], 'a byte') : 0;
      raw[y * (stride + 1) + 1 + x] = (v - left) & 255;
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.width, 0);
  ihdr.writeUInt32BE(img.height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const F = NODE_FLAGS;
const V = F.visible | F.enabled;
const C = V | F.clickable | F.focusable;
type N = Partial<WireNode> & { b: [number, number, number, number] };
/** The app's window with a full-screen root (node 0) and `nodes` under it (parent 0 unless given). */
const tree = (...nodes: N[]): Tree => ({
  windows: [
    { type: 1, pkg: 'com.example', layer: 0, b: [0, 0, W, H], active: true, focused: true },
  ],
  nodes: [
    { p: -1, w: 0, c: 'android.widget.FrameLayout', b: [0, 0, W, H], f: V },
    ...nodes.map((n) => ({ p: 0, w: 0, c: 'android.widget.TextView', f: V, ...n })),
  ],
  truncated: false,
  elapsedMs: 1,
  hash: 'h',
});
/** The picture of an image, as a screenshot's PNG decodes. */
const picture = (img: Image) => pictureOf(encodePng(img));
const audit = (
  t: Tree,
  img: Image | null = null,
  clips?: { n: number; chars: number; hidden: number }[],
) =>
  auditAndroid(t, img && picture(img), { scale: SCALE, ...(clips && { clips }) }).issues.map(
    (i) => [i.type, i.rule, i.element?.id ?? i.element?.d ?? i.element?.t],
  );

describe('android accessibility checks', () => {
  it('a control under 48×48 dp is a small touch target; its clickable child of the same box is not counted twice', () => {
    const t = tree(
      { c: 'android.widget.Button', id: 'small', d: 'Küçük', b: [100, 100, 163, 163], f: C },
      { p: 1, c: 'android.view.View', b: [100, 100, 163, 163], f: C },
      { c: 'android.widget.Button', id: 'big', t: 'Devam', b: [100, 300, 1000, 440], f: C },
    );
    expect(audit(t)).toEqual([['hitRegion', 'target-size', 'small']]);
  });

  it('names a filled field with no label of its own by its hint, as a read names it, not by what it holds', () => {
    const t = tree({
      c: 'android.widget.EditText',
      h: 'Find a stop',
      t: 'Harbour Road',
      b: [100, 100, 163, 163],
      f: C | F.editable,
    });
    const [issue] = auditAndroid(t, null, { scale: SCALE }).issues;
    expect(issue?.element).toMatchObject({ d: 'Find a stop', t: 'Harbour Road' });
  });

  it('a target cut by a scrolling list or the screen edge is not measured', () => {
    const t = tree(
      { c: 'androidx.recyclerview.widget.RecyclerView', b: [0, 500, W, 1500], f: V | F.scrollable },
      { p: 1, c: 'android.widget.Button', t: 'Ekle', b: [100, 1460, 400, 1500], f: C },
      { c: 'android.widget.Button', t: 'Kapat', b: [0, 2380, 300, H], f: C },
    );
    expect(audit(t)).toEqual([]);
  });

  it('an unnamed icon button, a field without label or hint, and a clickable row without text', () => {
    const t = tree(
      { c: 'android.widget.ImageButton', id: 'icon', b: [100, 100, 247, 247], f: C },
      { c: 'android.widget.EditText', id: 'field', b: [100, 300, 1000, 440], f: C | F.editable },
      {
        c: 'android.widget.EditText',
        id: 'hinted',
        h: 'Adınız',
        b: [100, 500, 1000, 640],
        f: C | F.editable,
      },
      { c: 'android.widget.LinearLayout', id: 'row', b: [0, 700, W, 900], f: C },
      { c: 'android.widget.LinearLayout', id: 'named', b: [0, 900, W, 1100], f: C },
      { p: 5, c: 'android.widget.TextView', t: 'Adresler', b: [40, 950, 600, 1050], f: V },
    );
    expect(audit(t)).toEqual([
      ['sufficientElementDescription', 'name', 'icon'],
      ['sufficientElementDescription', 'field-label', 'field'],
      ['sufficientElementDescription', 'name', 'row'],
    ]);
  });

  it('a node a screen reader skips (not important) is not checked', () => {
    const t = tree({
      c: 'android.widget.ImageButton',
      id: 'icon',
      b: [100, 100, 247, 247],
      f: C | F.notImportant,
    });
    expect(audit(t)).toEqual([]);
  });

  it('observes a text under 7:1 with its ratio and colours unrounded, for the rules to judge; dark text is not', () => {
    const img = canvas();
    const faint: [number, number, number, number] = [100, 100, 700, 160];
    const dark: [number, number, number, number] = [100, 300, 700, 360];
    const large: [number, number, number, number] = [100, 500, 900, 600];
    strokes(img, faint, '#C8C8C8');
    strokes(img, dark, '#222222');
    strokes(img, large, '#8C8C8C');
    const t = tree(
      { id: 'faint', t: 'Soluk metin', b: faint },
      { id: 'dark', t: 'Koyu metin', b: dark },
      { id: 'large', t: 'Büyük başlık', b: large },
    );
    const r = auditAndroid(t, picture(img), { scale: SCALE });
    expect(r.issues.map((i) => [i.type, i.rule, i.element?.id])).toEqual([
      ['contrast', 'text-contrast', 'faint'],
      ['contrast', 'text-contrast', 'large'],
    ]);
    expect(r.issues[0]?.measured).toMatchObject({ kind: 'contrast', colours: 'pixels' });
    expect((r.issues[0]?.measured as { fg: string } | undefined)?.fg).toMatch(/^#C[0-9A-F]{5}$/);
    const ratio = (i: number) =>
      (must(r.issues[i], 'an issue').measured as { ratio: number }).ratio;
    expect(ratio(0)).toBeLessThan(2);
    // a whole double: no rounding before the rule
    expect(ratio(1)).toBeGreaterThan(3);
    expect(ratio(1)).toBeLessThan(4.5);
  });

  it('counts a text under a window above or at an edge as not measured, never as found', () => {
    const img = canvas();
    for (const box of [
      [100, 100, 700, 160],
      [0, 300, 700, 360],
    ] as const)
      strokes(img, [...box], '#C8C8C8');
    const t = tree(
      { id: 'under', t: 'Altta', b: [100, 100, 700, 160] },
      { id: 'edge', t: 'Kenar', b: [0, 300, 700, 360] },
    );
    // the status bar's window, drawn over the top of the first
    t.windows.push({
      type: 3,
      pkg: 'com.android.systemui',
      layer: 1,
      b: [0, 0, W, 136],
      active: false,
      focused: false,
    });
    const r = auditAndroid(t, picture(img), { scale: SCALE });
    expect(r.issues).toEqual([]);
    expect(r.notMeasured).toEqual([
      { rule: 'text-contrast', why: 'covered', count: 1 },
      { rule: 'text-contrast', why: 'cut', count: 1 },
    ]);
  });

  it('takes the colours an app declared where they are drawn, and an sp size at the default scale', () => {
    const img = canvas();
    const box: Box = [100, 100, 700, 160];
    paint(img, box, '#EFEFEF');
    strokes(img, box, '#6D6D6D');
    strokes(img, [100, 300, 700, 360], '#777777');
    const t = tree(
      { id: 'own', t: 'Kendi', b: box },
      { id: 'faded', t: 'Soluk', b: [100, 300, 700, 360] },
    );
    const argb = (hex: string) => parseInt(`FF${hex.slice(1)}`, 16) | 0;
    const rendering = [
      { n: 0, alpha: 1 },
      { n: 1, px: 42, unit: 2, text: argb('#6D6D6D'), bg: argb('#EFEFEF'), alpha: 1 },
      // drawn at half its opacity: the picture's to read
      { n: 2, px: 42, unit: 2, text: argb('#777777'), bg: argb('#FFFFFF'), alpha: 0.5 },
    ];
    const at = (textScale?: string) =>
      auditAndroid(t, picture(img), {
        scale: SCALE,
        rendering,
        ...(textScale && { textScale }),
      }).issues.map((i) => i.measured);
    expect(at('default')).toMatchObject([
      {
        colours: 'declared',
        ratio: expect.closeTo(4.499948402271119, 9) as number,
        textPt: 16,
        pixels: { bg: '#EFEFEF' },
      },
      { colours: 'pixels', textPt: 16 },
    ]);
    // at another text scale an sp size says nothing of the size delivered
    expect(at('1.3')[0]).not.toHaveProperty('textPt');
    // nor does a size of no unit, at any scale (review 17: taken as delivered)
    const plain = auditAndroid(t, picture(img), {
      scale: SCALE,
      rendering: rendering.map((r) => (r.n === 1 ? { ...r, unit: undefined } : r)),
      textScale: 'default',
    }).issues[0]?.measured;
    expect(plain).toMatchObject({ colours: 'declared' });
    expect(plain).not.toHaveProperty('textPt');
  });

  it("a button's transparent inset (the page around its fill) is not taken for its text colour", () => {
    // Material's button: a grey fill 16 px in from its box, dark text in the middle (live: 1.42:1 filed)
    const img = canvas();
    const b: [number, number, number, number] = [32, 558, 1048, 684];
    paint(img, [b[0] + 10, b[1] + 16, b[2] - 10, b[3] - 16], '#D6D7D7');
    strokes(img, [440, 600, 640, 642], '#212121');
    const t = tree({ c: 'android.widget.Button', id: 'add', t: 'EKLE', b, f: C });
    expect(auditAndroid(t, picture(img), { scale: SCALE }).issues).toEqual([]);
  });

  it('a faint icon a person taps is low contrast; a photo and a decoration are not measured', () => {
    const img = canvas();
    paint(img, [140, 140, 200, 200], '#E2E2E2');
    paint(img, [140, 340, 200, 400], '#E2E2E2');
    // a photo: many colours
    for (let y = 500; y < 640; y += 4)
      for (let x = 100; x < 240; x += 4)
        paint(
          img,
          [x, y, x + 4, y + 4],
          `#${((x * 7 + y * 13) % 0xffffff).toString(16).padStart(6, '0')}`,
        );
    const t = tree(
      {
        c: 'android.widget.ImageView',
        id: 'faint_icon',
        d: 'Soluk simge',
        b: [100, 100, 240, 240],
        f: C,
      },
      { c: 'android.widget.ImageView', id: 'decoration', b: [100, 300, 240, 440], f: V },
      { c: 'android.widget.ImageView', id: 'photo', d: 'Ürün', b: [100, 500, 240, 640], f: C },
    );
    expect(audit(t, img)).toEqual([['imageContrast', 'nontext-contrast', 'faint_icon']]);
  });

  it('text with hidden characters is clipped, unless a scrolling list cuts it', () => {
    const t = tree(
      { id: 'cut', t: 'Uzun bir metin', b: [100, 100, 400, 160] },
      { id: 'whole', t: 'Kısa', b: [100, 200, 400, 260] },
      { c: 'android.widget.ScrollView', b: [0, 300, W, 1000], f: V | F.scrollable },
      { p: 3, id: 'scrolled', t: 'Kaydırılmış metin', b: [100, 940, 400, 1000] },
    );
    const clips = [
      { n: 1, chars: 14, hidden: 6 },
      { n: 2, chars: 4, hidden: 0 },
      { n: 4, chars: 17, hidden: 5 },
    ];
    expect(audit(t, null, clips)).toEqual([['textClipped', 'text-clipped', 'cut']]);
  });

  it('two controls read alike are one duplicate-label issue', () => {
    const t = tree(
      { c: 'android.widget.Button', id: 'add_1', t: 'Ekle', b: [100, 100, 1000, 240], f: C },
      { c: 'android.widget.Button', id: 'add_2', t: 'ekle', b: [100, 300, 1000, 440], f: C },
      { c: 'android.widget.Button', id: 'other', t: 'Sil', b: [100, 500, 1000, 640], f: C },
    );
    const r = auditAndroid(t, null, { scale: SCALE });
    expect(r.issues.map((i) => [i.type, i.element?.id, i.message])).toEqual([
      ['duplicateLabel', 'add_1', '2 controls are read as "ekle"'],
    ]);
  });

  it('keeps at most maxIssues and says it cut the list', () => {
    const t = tree(
      ...Array.from({ length: 5 }, (_, k): N => ({
        c: 'android.widget.ImageButton',
        id: `i${k}`,
        b: [100, 100 + k * 200, 247, 247 + k * 200],
        f: C,
      })),
    );
    const r = auditAndroid(t, null, { scale: SCALE, maxIssues: 3 });
    expect([r.engine, r.issues.length, r.truncated]).toEqual(['rules', 3, true]);
  });

  describe('asked for some types', () => {
    const t = tree(
      { c: 'android.widget.Button', id: 'small', d: 'Küçük', b: [100, 100, 163, 163], f: C },
      { c: 'android.widget.Button', id: 'one', t: 'Aynı', b: [100, 300, 1000, 440], f: C },
      { c: 'android.widget.Button', id: 'two', t: 'Aynı', b: [100, 500, 1000, 640], f: C },
    );
    const types = (r: { issues: { type: string }[] }) => r.issues.map((i) => i.type);

    it('keeps to them, and counts only them against the limit', () => {
      const of = (asked: AuditType[], maxIssues?: number) =>
        auditAndroid(t, null, { scale: SCALE, types: asked, ...(maxIssues && { maxIssues }) });
      expect(types(of(['hitRegion']))).toEqual(['hitRegion']);
      expect(types(of(['duplicateLabel']))).toEqual(['duplicateLabel']);
      expect(types(of(['contrast']))).toEqual([]);
      expect(of(['duplicateLabel'], 1).truncated).toBe(false);
    });

    it('refuses a type it has no check for, where none found would read as none there', async () => {
      const d = new AndroidDevice('emulator-5640', {} as Adb);
      let read = 0;
      Object.assign(d, {
        open: () => Promise.resolve({ screen: { density: 420 } }),
        call: () => Promise.resolve((read++, { result: { tree: t, clips: [], traversal: [] } })),
        screenshot: () => Promise.resolve({ data: encodePng(canvas()) }),
      });
      for (const lacking of ['dynamicType', 'trait', 'elementDetection'] as const)
        await expect(d.audit({ types: ['hitRegion', lacking] })).rejects.toMatchObject({
          code: 'UNSUPPORTED',
          message: `the Android accessibility checks have no ${lacking}`,
        });
      // said before the screen is read
      expect(read).toBe(0);
      expect(() => auditAndroid(t, null, { scale: SCALE, types: ['trait'] })).toThrow(
        'the Android accessibility checks have no trait',
      );
    });

    it("takes them from the device's audit", async () => {
      const d = new AndroidDevice('emulator-5640', {} as Adb);
      Object.assign(d, {
        open: () => Promise.resolve({ screen: { density: 420 } }),
        call: () => Promise.resolve({ result: { tree: t, clips: [], traversal: [] } }),
        screenshot: () => Promise.resolve({ data: encodePng(canvas()) }),
      });
      expect(types(await d.audit({ types: ['duplicateLabel'] }))).toEqual(['duplicateLabel']);
    });

    it('refuses contrast on a picture it cannot decode, and checks the rest with none', async () => {
      const d = new AndroidDevice('emulator-5640', {} as Adb);
      Object.assign(d, {
        open: () => Promise.resolve({ screen: { density: 420 } }),
        call: () => Promise.resolve({ result: { tree: t, clips: [], traversal: [] } }),
        screenshot: () => Promise.resolve({ data: Buffer.from('not a png') }),
      });
      await expect(d.audit()).rejects.toThrow('so contrast could not be checked');
      await expect(d.audit({ types: ['imageContrast'] })).rejects.toThrow('could not be decoded');
      expect(types(await d.audit({ types: ['duplicateLabel'] }))).toEqual(['duplicateLabel']);
    });
  });

  it('decodes every PNG row filter it may meet and refuses what it cannot', () => {
    const img = canvas();
    paint(img, [10, 10, 50, 50], '#123456');
    const back = decodePng(encodePng(img));
    assert(back);
    expect([back.width, back.height, back.channels]).toEqual([W, H, 4]);
    expect(Array.from(back.data.subarray((20 * W + 20) * 4, (20 * W + 20) * 4 + 4))).toEqual([
      0x12, 0x34, 0x56, 255,
    ]);
    expect(decodePng(Buffer.from('not a png'))).toBeNull();
  });

  it("the fixture app's accessibility screen as an emulator read it: each known problem, nothing on the clean parts", () => {
    // fixtures/android-a11y: one a11y.read and the screenshot after it (Pixel 7 emulator, Android 15)
    const dir = join(import.meta.dirname, 'fixtures/android-a11y');
    const read = JSON.parse(readFileSync(join(dir, 'read.json'), 'utf8')) as {
      density: number;
      tree: Tree;
      clips: { n: number; chars: number; hidden: number }[];
    };
    const img = pictureOf(readFileSync(join(dir, 'screen.png')));
    expect(img).not.toBeNull();
    const r = auditAndroid(read.tree, img, { scale: read.density / 160, clips: read.clips });
    const of = (id: string) =>
      r.issues
        .filter((i) => i.element?.id === `dev.appdyno.fixture:id/${id}`)
        .map((i) => i.rule)
        .sort();
    expect(of('a11y_faint')).toEqual(['text-contrast']);
    expect(of('a11y_small')).toEqual(['target-size']);
    expect(of('a11y_icon')).toContain('name');
    expect(of('a11y_faint_icon')).toEqual(['nontext-contrast']);
    expect(of('a11y_add_1')).toEqual(['duplicate-name']);
    expect(of('a11y_cut')).toEqual(['text-clipped']);
    expect(of('a11y_ellipsized')).toEqual(['text-clipped']);
    // a text under 7:1 is observed for 1.4.6, but none of the clean parts is under 4.5:1
    for (const id of ['title', 'a11y_ok', 'a11y_add_2', 'a11y_name', 'a11y_price'])
      for (const i of r.issues.filter((x) => x.element?.id === `dev.appdyno.fixture:id/${id}`)) {
        expect(i.rule, id).toBe('text-contrast');
        expect((i.measured as { ratio: number }).ratio, id).toBeGreaterThanOrEqual(4.5);
      }
  });

  it('the same screen judged by the rules: each WCAG failure by its criterion, the clean parts with none', () => {
    const dir = join(import.meta.dirname, 'fixtures/android-a11y');
    const read = JSON.parse(readFileSync(join(dir, 'read.json'), 'utf8')) as {
      density: number;
      tree: Tree;
      clips: { n: number; chars: number; hidden: number }[];
    };
    const img = pictureOf(readFileSync(join(dir, 'screen.png')));
    const scale = read.density / 160;
    const r = auditAndroid(read.tree, img, { scale, clips: read.clips });
    const { scan } = evaluate(
      { engine: 'rules', truncated: false, elapsedMs: 1, issues: r.issues },
      {
        platform: 'android',
        device: { serial: 'emulator-5554', os: '15', virtual: true },
        unit: 'dp',
        scale,
        elements: elementsOf(read.tree),
        app: { id: 'dev.appdyno.fixture' },
        at: '2026-11-29T10:00:00.000Z',
      },
    );
    const of = (id: string) =>
      scan.issues
        .filter((f) => f.key?.kind === 'id' && f.key.value === id)
        .map((f) => `${f.class} ${f.outcome} ${f.criteria.join(',')}`);
    expect(of('a11y_faint')).toEqual(['wcag failed 1.4.3']);
    // its size may be the platform's finding too
    expect(of('a11y_icon')).toContain('wcag failed 1.1.1,4.1.2');
    expect(of('a11y_faint_icon')).toEqual(['wcag failed 1.4.11']);
    expect(of('a11y_add_1')).toEqual(['wcag cantTell 2.4.6']);
    expect(of('a11y_cut')).toEqual(['bestPractice failed ']);
    for (const id of ['title', 'a11y_ok', 'a11y_add_2', 'a11y_name', 'a11y_price'])
      expect(of(id), id).toEqual([]);
    // what ran is tested, and the rest of WCAG 2.2 AA's 55 is listed as not
    expect(scan.tested.length + scan.untested.length).toBe(55);
    // the views' own: no node is Compose's, no engine's class is there, and each id is a layout's
    const icon = scan.issues.find((f) => f.rule === 'name' && f.key?.value === 'a11y_icon');
    expect([icon?.origin, icon?.fix]).toEqual([
      { framework: 'Android views', by: 'class' },
      {
        api: 'android:contentDescription or setContentDescription',
        framework: 'Android views',
        grep: '@+id/a11y_icon or R.id.a11y_icon',
      },
    ]);
    expect(new Set(scan.issues.map((f) => f.origin?.framework))).toEqual(
      new Set(['Android views']),
    );
    // in words: the finding's line ends with its key, and the rule's API is one line of its own
    const lines = scanSummary(scan, { unit: 'dp', app: 'dev.appdyno.fixture' });
    const line = lines.find((l) => l.startsWith(`F ${must(icon, 'the icon').id} `));
    expect(line).toMatch(/^F \w+ 1\.1\.1,4\.1\.2 \w+ image control, no name id\/a11y_icon$/);
    expect(lines).toContain(
      'fix name: Android views android:contentDescription or setContentDescription',
    );
  });
});
