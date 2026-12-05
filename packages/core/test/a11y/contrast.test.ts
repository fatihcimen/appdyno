import type { AuditIssue, AuditResult, Observed } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import {
  boundText,
  contrastShown,
  evaluate,
  judgeNonTextContrast,
  judgeTextContrast,
  linear,
  must,
  pictureOf,
  ratioOf,
  readContrast,
  screenContrast,
  type Declared,
  type UiElement,
} from '../../src/index.js';
import { cicp, iccp, displayP3, png16, png8 } from './pictures.js';
import { CONTEXT, el, OBSERVED } from './screen.js';

type Seen = Extract<Observed, { kind: 'contrast' }>;
const W = 120;
const H = 40;
const all = { x: 0, y: 0, w: W, h: H };
const grey = (v: number) => [v, v, v];
const mix = (a: readonly number[], b: readonly number[], t: number) =>
  a.map((v, k) => Math.round(t * v + (1 - t) * (b[k] ?? 0)));

/** Strokes of `fg` on `bg`, of each 12 columns 3 of ink and 2 of its blend with the background. */
const strokes = (fg: number[], bg: number[]) =>
  png8(W, H, (x) => (x % 12 < 3 ? fg : x % 12 < 5 ? mix(fg, bg, 0.5) : bg));

const read = (
  png: Buffer,
  o: { declared?: Declared; frame?: typeof all; region?: typeof all } = {},
) =>
  readContrast(must(pictureOf(png), 'a picture'), o.region ?? all, o.frame ?? all, {
    ...(o.declared && { declared: o.declared }),
  });
const seen = (m: ReturnType<typeof read>): Seen => {
  if (typeof m === 'string') throw new Error(`no contrast read: ${m}`);
  return m;
};
const outcome = (j: ReturnType<typeof judgeTextContrast>) =>
  j === 'passed' ? 'passed' : `${j.outcome} ${j.confidence}`;
const meets143 = (j: ReturnType<typeof judgeTextContrast>) =>
  j === 'passed' || !j.criteria?.includes('1.4.3');

describe('a solid text on a solid background (F1 to F7)', () => {
  const cases: [string, number, number, number][] = [
    ['F1', 0x6d, 0xef, 4.499948402271119],
    ['F2', 0x57, 0xcc, 4.499612814225531],
    ['F3', 0x76, 0xff, 4.542224959605253],
    ['F4', 0x77, 0xff, 4.478089453577214],
    ['F5', 0x95, 0xff, 2.9953461357088114],
    ['F6', 0x94, 0xff, 3.0334698257384747],
    ['F7', 0x00, 0xff, 21],
  ];

  it.each(cases)(
    '%s gives the whole ratio, its core’s colour and the background’s',
    (_, fg, bg, ratio) => {
      const m = seen(read(strokes(grey(fg), grey(bg))));
      expect(m.ratio).toBeCloseTo(ratio, 9);
      expect(m).toMatchObject({ colours: 'pixels', profile: 'untagged' });
      expect(m.fg).toBe(`#${fg.toString(16).padStart(2, '0').repeat(3).toUpperCase()}`);
      expect(m.bg).toBe(`#${bg.toString(16).repeat(3).toUpperCase()}`);
      expect(m.bgRange).toBeUndefined();
      expect(m.lowerBound).toBeUndefined();
    },
  );

  it('fails F1, printed 4.4999; passes F3 at 4.5; F5 fails even large, F6 only small', () => {
    const m = (fg: number, bg = 0xff) => seen(read(strokes(grey(fg), grey(bg))));
    const f1 = judgeTextContrast(m(0x6d, 0xef), 16);
    expect(f1).toMatchObject({ outcome: 'failed', confidence: 'likely' });
    expect(f1 !== 'passed' && f1.message).toMatch(/^4\.4999:1 #6D6D6D on #EFEFEF/);
    expect(outcome(judgeTextContrast(m(0x57, 0xcc), 16))).toBe('failed likely');
    expect(meets143(judgeTextContrast(m(0x76), 16))).toBe(true);
    expect(outcome(judgeTextContrast(m(0x77), 16))).toBe('failed likely');
    expect(outcome(judgeTextContrast({ ...m(0x95), textPt: 24 }))).toBe('failed likely');
    expect(meets143(judgeTextContrast({ ...m(0x94), textPt: 24 }))).toBe(true);
    expect(outcome(judgeTextContrast(m(0x94), 16))).toBe('failed likely');
    expect(judgeTextContrast(m(0x00), 16)).toBe('passed');
  });
});

describe('a stroke drawn with antialiasing (F8, F9)', () => {
  it('F8: is its core’s colour, where the mean of its pixels would have failed', () => {
    const fg = grey(0x76);
    const blend = mix(fg, grey(255), 0.5);
    const png = png8(W, H, (x) => [blend, fg, fg, blend][x % 10] ?? grey(255));
    const m = seen(read(png));
    expect(Math.abs(m.ratio - 4.5422)).toBeLessThan(0.001);
    expect(m.lowerBound).toBeUndefined();
    const y = (v: number) => linear(v / 255);
    const mean = (y(0x76) + y(must(blend[0], 'a byte'))) / 2;
    expect(ratioOf(mean, 1)).toBeLessThan(4.5);
  });

  it('F9: one too thin to reach its colour is a lower bound, for a person', () => {
    // each stroke a pixel wide, downsampled: no two peaks reach the same shade
    const peaks = [0.7, 0.62, 0.56, 0.5, 0.45, 0.4, 0.35, 0.3];
    const png = png8(96, H, (x) => {
      const peak = must(peaks[Math.floor(x / 6) % 8], 'a peak');
      const a = [0.6 * peak, peak, 0.6 * peak][x % 6] ?? 0;
      return mix(grey(0x59), grey(255), a);
    });
    const m = seen(
      read(png, { region: { x: 0, y: 0, w: 96, h: H }, frame: { x: 0, y: 0, w: 96, h: H } }),
    );
    expect(m.lowerBound).toBe(true);
    const j = judgeTextContrast(m, 16);
    expect(outcome(j)).toBe('cantTell needs-human');
    expect(j !== 'passed' && j.message).toContain('at least');
  });
});

describe("a contrast as the Mac app's person reads it", () => {
  const seenAs = (over: object) =>
    ({
      kind: 'contrast',
      ratio: 6.39885,
      fg: '#54595D',
      bg: '#F3F3F2',
      colours: 'pixels',
      ...over,
    }) as Parameters<typeof judgeTextContrast>[0];
  const shown = (j: ReturnType<typeof judgeTextContrast>) =>
    j !== 'passed' && j.measured?.kind === 'contrast'
      ? contrastShown(j.message, j.measured)
      : undefined;

  it('says each ratio to one place, never rounded up onto what it falls short of, what it needs, and a range in words', () => {
    const range = judgeTextContrast(seenAs({ bgRange: [2.563, 6.4457] }), 16);
    // the tool's own words keep their four places
    expect(range !== 'passed' && range.message).toBe(
      '6.3988:1 #54595D on #F3F3F2, 2.563 to 6.4457:1 over its background',
    );
    expect(shown(range)).toBe(
      '6.4:1 #54595D on #F3F3F2, needs 4.5:1; 2.6:1 to 6.4:1 over what is behind it',
    );
    // 4.4999 is under 4.5, and reads so, as 2.96 is under 3; 5.46 rounds as a person rounds it
    expect(shown(judgeTextContrast(seenAs({ ratio: 4.4999 }), 16))).toMatch(
      /^4\.4:1 #54595D on #F3F3F2, needs 4\.5:1(;|$)/,
    );
    expect(shown(judgeTextContrast(seenAs({ ratio: 5.46, bgRange: [2.04, 5.46] }), 16))).toBe(
      '5.5:1 #54595D on #F3F3F2, needs 4.5:1; 2:1 to 5.5:1 over what is behind it',
    );
    expect(shown(judgeNonTextContrast(seenAs({ ratio: 2.96 })))).toBe(
      'icon 2.9:1 #54595D on #F3F3F2, needs 3:1',
    );
    // what follows the measure stays as it was
    expect(shown(judgeTextContrast(seenAs({ ratio: 4.2, profile: 'unknown' }), 16))).toBe(
      "4.2:1 #54595D on #F3F3F2, needs 4.5:1, the picture's colour profile is not one appdyno reads",
    );
    expect(shown(judgeNonTextContrast(seenAs({ ratio: 2.1 })))).toBe(
      'icon 2.1:1 #54595D on #F3F3F2, needs 3:1',
    );
  });
});

describe('a background of more than one colour (F10)', () => {
  /**
   * A text of `fg` over the middle half of a frame 80 tall, its background from `top` down to `bottom`: its strokes
   * fewer than the pixels of any one shade, as the background is the region's most common colour.
   */
  const over = (fg: number, top: number, bottom: number) =>
    seen(
      read(
        png8(200, 80, (x, y) =>
          y >= 20 && y < 60 && x % 16 < 2
            ? grey(fg)
            : grey(Math.round(top + ((bottom - top) * y) / 79)),
        ),
        { region: { x: 0, y: 20, w: 200, h: 40 }, frame: { x: 0, y: 0, w: 200, h: 80 } },
      ),
    );

  it('is a person’s where only its worst is under the need, and fails where even its best is', () => {
    const range = over(0x59, 0xff, 0xbb);
    const [lo, hi] = must(range.bgRange, 'a range');
    expect(lo).toBeLessThan(4.5);
    expect(hi).toBeGreaterThanOrEqual(4.5);
    expect(outcome(judgeTextContrast(range, 16))).toBe('cantTell needs-human');
    // its whole range under 3:1, from 1.3685 to 1.4974 (review 13: it had none, and failed by its one ratio)
    const under = over(0x76, 0x88, 0x99);
    expect(must(under.bgRange, 'a range')[0]).toBeCloseTo(1.3685, 3);
    expect(must(under.bgRange, 'a range')[1]).toBeCloseTo(1.4974, 3);
    expect(outcome(judgeTextContrast(under, 16))).toBe('failed likely');
    // a range whose best is under the need fails
    expect(outcome(judgeTextContrast({ ...range, bgRange: [2.1, 4.2] }, 16))).toBe('failed likely');
  });
});

describe("a picture's profile (F11 to F16)", () => {
  const p3 = (fg: [number, number, number], extra: Buffer[]) =>
    seen(
      read(
        png16(W, H, (x) => (x % 12 < 3 ? fg : [65535, 65535, 65535]), extra),
        {
          frame: all,
        },
      ),
    );
  const violet: [number, number, number] = [180 * 257, 0, 65535];
  const green: [number, number, number] = [0, 140 * 257, 0];

  it('F11, F12: reads Display P3 through its matrix, which turns one pass and one fail around', () => {
    const f11 = p3(violet, [iccp(displayP3())]);
    expect(f11.profile).toBe('Display P3');
    expect(f11.ratio).toBeCloseTo(4.491413860684723, 6);
    expect(outcome(judgeTextContrast(f11, 16))).toBe('failed likely');
    expect(p3(violet, []).ratio).toBeCloseTo(4.789425309559583, 6);
    const f12 = p3(green, [iccp(displayP3())]);
    expect(f12.ratio).toBeCloseTo(4.537213234437945, 6);
    expect(meets143(judgeTextContrast(f12, 16))).toBe(true);
    expect(p3(green, []).ratio).toBeCloseTo(4.419904940168463, 6);
  });

  it('F13, F14: takes cICP as the profile, and one it does not read is not measured', () => {
    expect(p3(violet, [cicp(12, 13, 0, 1)]).ratio).toBeCloseTo(4.491413860684723, 6);
    const white: [number, number, number] = [65535, 65535, 65535];
    const pq = png16(W, H, (x) => (x % 12 < 3 ? violet : white), [cicp(9, 16, 0, 1)]);
    expect(read(pq)).toBe('colours-unknown');
    // an observation of such a picture is a person's, an icon's too, which passed at 3:1 (review 6)
    const unknown: Seen = { ...p3(violet, []), profile: 'unknown' };
    const j = judgeTextContrast(unknown, 16);
    expect(outcome(j)).toBe('cantTell needs-human');
    expect(j !== 'passed' && j.message).toContain(
      "the picture's colour profile is not one appdyno reads",
    );
    expect(outcome(judgeNonTextContrast(unknown))).toBe('cantTell needs-human');
  });

  it('F15: an untagged picture is read as sRGB and says so', () => {
    expect(seen(read(strokes(grey(0x77), grey(0xff))))).toMatchObject({
      profile: 'untagged',
      ratio: expect.closeTo(4.478089453577214, 9) as number,
    });
  });

  it('F16: a 16-bit grey keeps its low byte and is linear by 0.04045', () => {
    for (const c of [0.0393, 0.04, 0.0404]) {
      const v = Math.round(c * 65535);
      const dark = seen(read(png16(W, H, (x) => (x % 12 < 3 ? [65535, 65535, 65535] : [v, v, v]))));
      expect(dark.ratio).toBeCloseTo(1.05 / (v / 65535 / 12.92 + 0.05), 9);
      // the high byte alone would read it darker
      expect(Math.abs(dark.ratio - 1.05 / (linear((v >> 8) / 255) + 0.05))).toBeGreaterThan(0.001);
    }
  });
});

describe('declared colours (F17)', () => {
  const declared: Declared = { text: 0xff777777, bg: 0xffffffff, colours: 'declared' };

  it('fail for certain where the picture agrees at a known size, and are a person’s under a scrim', () => {
    const m = seen(read(strokes(grey(0x77), grey(0xff)), { declared }));
    expect(m).toMatchObject({ colours: 'declared', fg: '#777777', bg: '#FFFFFF' });
    expect(m.ratio).toBeCloseTo(4.478089453577214, 9);
    expect(m.pixels?.bg).toBe('#FFFFFF');
    expect(outcome(judgeTextContrast({ ...m, textPt: 16 }))).toBe('failed certain');
    // a frame's bound is no size: only likely (review 8)
    expect(outcome(judgeTextContrast(m, 16))).toBe('failed likely');
    // a 50 % black scrim over it
    const scrim = seen(read(strokes(grey(0x3c), grey(0x80)), { declared }));
    const j = judgeTextContrast(scrim, 16);
    expect(outcome(j)).toBe('cantTell needs-human');
    expect(j !== 'passed' && j.message).toContain('not the declared ones');
    // an ancestor's background is only likely
    expect(outcome(judgeTextContrast({ ...m, colours: 'declared-text' }, 16))).toBe(
      'failed likely',
    );
  });

  it('are a person’s where the picture is across a threshold from them (review 7)', () => {
    const across = (ratio: number, pixels: number): Seen => ({
      kind: 'contrast',
      ratio,
      fg: '#777777',
      bg: '#FFFFFF',
      colours: 'declared',
      pixels: { ratio: pixels, bg: '#FFFFFF' },
    });
    // failed certain and passed 1.4.3 before
    expect(outcome(judgeTextContrast(across(4.4781, 4.674), 16))).toBe('cantTell needs-human');
    expect(outcome(judgeTextContrast(across(4.5422, 3.9494), 16))).toBe('cantTell needs-human');
    // a frame's bound is no size: at 3:1 or more it fails only likely, where it was certain (review 8)
    expect(outcome(judgeTextContrast(across(3.5, 3.5), 16))).toBe('failed likely');
    expect(outcome(judgeTextContrast(across(2.5, 2.5), 16))).toBe('failed certain');
  });
});

describe('the size a text is judged at (F18 to F21)', () => {
  const m: Seen = { kind: 'contrast', ratio: 3.5, fg: '#888888', bg: '#FFFFFF', colours: 'pixels' };

  it('F18: 18 sp fails by WCAG2ICT, with the platforms’ readings that pass it', () => {
    expect(judgeTextContrast({ ...m, textPt: 18 })).toMatchObject({
      outcome: 'failed',
      readings: expect.arrayContaining([
        expect.objectContaining({ name: 'android-checks', outcome: 'passed' }),
      ]) as unknown,
    });
    const declared = (ratio: number) =>
      ({ ...m, ratio, colours: 'declared', pixels: { ratio, bg: '#FFFFFF' }, textPt: 18 }) as const;
    expect(outcome(judgeTextContrast(declared(3.5)))).toBe('failed likely');
    expect(outcome(judgeTextContrast(declared(2.9)))).toBe('failed certain');
  });

  it('F19 to F21: 20 sp is the weight’s, a frame under 18.662 bounds it, and one over says nothing', () => {
    const band = judgeTextContrast({ ...m, textPt: 20 });
    expect(outcome(band)).toBe('cantTell needs-human');
    // its size is known, its weight not (review 20)
    expect(band !== 'passed' && band.message).toContain('its weight not known');
    expect(judgeTextContrast(m, 17)).toMatchObject({
      outcome: 'failed',
      confidence: 'likely',
      measured: { textSize: 'bounded', need: 4.5 },
    });
    expect(outcome(judgeTextContrast(m, 30))).toBe('cantTell needs-human');
  });

  it('a field’s hint under 4.5 is a person’s; an icon of a range or a thin stroke too', () => {
    const j = judgeTextContrast({ ...m, ratio: 4 }, 16, true);
    expect(outcome(j)).toBe('cantTell needs-human');
    expect(j !== 'passed' && j.message).toContain('hint');
    expect(outcome(judgeNonTextContrast({ ...m, ratio: 2, bgRange: [2, 3.5] }))).toBe(
      'cantTell needs-human',
    );
    expect(outcome(judgeNonTextContrast({ ...m, ratio: 2, lowerBound: true }))).toBe(
      'cantTell needs-human',
    );
    expect(outcome(judgeNonTextContrast({ ...m, ratio: 2 }))).toBe('failed likely');
  });

  it('takes no bound where the device draws text under its default size', async () => {
    const issues = [{ type: 'contrast', measured: { ...m } } as AuditIssue];
    await boundText(issues, () => Promise.resolve(true));
    expect(issues[0]?.measured).toMatchObject({ textSize: 'unknown' });
    expect(outcome(judgeTextContrast(issues[0]?.measured as Seen, 16))).toBe(
      'cantTell needs-human',
    );
  });
});

describe("a screen's contrast", () => {
  // white with faint text at the top, a black block (a secure window's) below
  const png = png8(200, 200, (x, y) =>
    y >= 100 && y < 140 ? grey(0) : y >= 10 && y < 30 && x % 12 < 3 ? grey(0xc8) : grey(255),
  );
  const pic = must(pictureOf(png), 'a picture');
  const text = (y: number, more = {}) =>
    el('TextView', [0, y, 200, 20], { text: 'Words', ...more });

  it('observes what is under 7:1, counting what it could not measure by rule and why', () => {
    const els = [
      text(10),
      text(10, { enabled: false }),
      text(110),
      text(300),
      el('TextView', [0, 10, 10, 20], { text: 'x' }),
      text(10),
    ];
    const r = screenContrast(els, pic, {
      px: 1,
      scale: 1,
      skip: (i) => (i === 5 ? 'cut' : undefined),
    });
    expect(r.issues).toHaveLength(1);
    expect(r.issues[0]).toMatchObject({
      type: 'contrast',
      rule: 'text-contrast',
      source: 'appdyno',
      b: [0, 10, 200, 30],
      measured: { ratio: expect.closeTo(1.6730922959950039, 9) as number },
    });
    expect(r.notMeasured).toEqual(
      expect.arrayContaining([
        { rule: 'text-contrast', why: 'secure', count: 1 },
        { rule: 'text-contrast', why: 'off-screen', count: 1 },
        { rule: 'text-contrast', why: 'too-small', count: 1 },
        { rule: 'text-contrast', why: 'cut', count: 1 },
      ]),
    );
    expect(r.notMeasured).toHaveLength(4);
  });

  it('counts what it reads nothing of, and takes as targets only what it reads (review 1)', () => {
    const faint = png8(200, 60, (x, y) =>
      y >= 10 && y < 30 && x % 12 < 3 ? grey(0xee) : grey(255),
    );
    const els = [
      must(CONTEXT.elements[0], 'the root'),
      text(10),
      el('TextView', [0, 30, 200, 20], { text: 'Skip', notImportant: true }),
    ];
    const r = screenContrast(els, must(pictureOf(faint), 'a picture'), { px: 1, scale: 1 });
    expect(r).toEqual({
      issues: [],
      notMeasured: [{ rule: 'text-contrast', why: 'unread', count: 1 }],
    });
    const scan = evaluate(
      { ...OBSERVED, issues: [], notMeasured: r.notMeasured },
      { ...CONTEXT, elements: els },
    ).scan;
    expect(scan.rules.find((x) => x.rule === 'text-contrast')).toMatchObject({
      targets: 1,
      passed: 0,
      notMeasured: 1,
    });
  });

  it('counts as targets only the words a platform says an element draws (review 9)', () => {
    const els = [
      must(CONTEXT.elements[0], 'the root'),
      el('StaticText', [40, 100, 200, 20], { label: 'Wi-Fi' }),
      // a switch's value, its state
      el('Switch', [40, 140, 51, 31], { label: 'Wi-Fi', text: '1' }),
    ];
    const ios = { ...CONTEXT, platform: 'ios' as const, unit: 'pt' as const, elements: els };
    const r: AuditResult = {
      engine: 'platform',
      issues: [],
      truncated: false,
      elapsedMs: 1,
      alsoRan: ['text-contrast'],
    };
    const targets = (words?: (e: UiElement) => string | undefined) => {
      const { rules } = evaluate(r, { ...ios, ...(words && { words }) }).scan;
      return ['text-contrast', 'apple:contrast'].map(
        (id) => rules.find((x) => x.rule === id)?.targets,
      );
    };
    expect(targets((e) => (e.type === 'StaticText' ? e.label : undefined))).toEqual([1, 1]);
    // with none, the switch's value is read as its text
    expect(targets()).toEqual([2, 2]);
  });

  it('counts the unmeasured out of the passes, a disabled text inapplicable, the host’s rules beside', () => {
    const off = el('android.widget.TextView', [40, 900, 200, 40], { text: 'Off', enabled: false });
    const ctx = { ...CONTEXT, elements: [...CONTEXT.elements, off] };
    const plain = evaluate(OBSERVED, ctx).scan;
    const cut = evaluate(
      { ...OBSERVED, notMeasured: [{ rule: 'text-contrast', why: 'cut', count: 2 }] },
      ctx,
    ).scan;
    const rule = (s: typeof plain) => s.rules.find((r) => r.rule === 'text-contrast');
    expect(rule(plain)).toMatchObject({ inapplicable: 1, notMeasured: 0 });
    expect(rule(cut)).toMatchObject({
      notMeasured: 2,
      passed: must(rule(plain), 'a rule').passed - 2,
    });
    expect(cut.notMeasured).toEqual([{ why: 'cut', count: 2 }]);
    const ios = evaluate(
      {
        engine: 'platform',
        issues: [],
        truncated: false,
        elapsedMs: 1,
        alsoRan: ['text-contrast'],
      },
      { ...CONTEXT, platform: 'ios', unit: 'pt' },
    ).scan;
    expect(rule(ios)).toMatchObject({ ran: true });
  });

  it("leaves Apple's contrast finding to its own where its own decides, and to a person where not", () => {
    const apple = (measured?: Seen): AuditIssue => ({
      type: 'contrast',
      rule: 'XCUIAccessibilityAuditType.contrast',
      message: 'Contrast nearly passed',
      source: 'apple-audit',
      b: [40, 100, 440, 116],
      ...(measured && { measured }),
    });
    const ctx = { ...CONTEXT, platform: 'ios' as const, unit: 'pt' as const };
    const found = (i: AuditIssue) =>
      evaluate(
        { engine: 'platform', issues: [i], truncated: false, elapsedMs: 1 },
        ctx,
      ).scan.issues.filter((f) => f.rule === 'apple:contrast');
    const m: Seen = { kind: 'contrast', ratio: 2, fg: '#C8C8C8', bg: '#FFFFFF', colours: 'pixels' };
    expect(found(apple(m))).toEqual([]);
    expect(found(apple())).toMatchObject([{ outcome: 'cantTell' }]);
    // a pass of its own does not drop Apple's word: a person's (review 11)
    expect(found(apple({ ...m, ratio: 21, fg: '#000000' }))).toMatchObject([
      { outcome: 'cantTell' },
    ]);
  });

  it('takes a frame in whole points as up to a point taller (review 15)', () => {
    const at = (height: number) =>
      evaluate(
        {
          engine: 'platform',
          issues: [
            {
              type: 'contrast',
              rule: 'text-contrast',
              message: 'text contrast',
              source: 'appdyno',
              b: [40, 100, 440, 100 + height],
              measured: {
                kind: 'contrast',
                ratio: 3.5,
                fg: '#888888',
                bg: '#FFFFFF',
                colours: 'pixels',
              },
            },
          ],
          truncated: false,
          elapsedMs: 1,
          alsoRan: ['text-contrast'],
        },
        { ...CONTEXT, platform: 'ios', unit: 'pt' },
      ).scan.issues.find((f) => f.rule === 'text-contrast');
    // 18 pt may be 18.9: no bound; 17 is under 18.662 whatever it was
    expect(at(18)).toMatchObject({ outcome: 'cantTell' });
    expect(at(17)).toMatchObject({ outcome: 'failed', confidence: 'likely' });
  });
});
