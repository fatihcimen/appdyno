import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { must } from '../src/must.js';
import { PAGE_BASE } from '../src/html.js';

/** The viewer's colours are Objective-C and a page's are CSS: this is what keeps the dashboard wearing the hub's palette. */
const palette = readFileSync(join(import.meta.dirname, '../../../mac/Viewer/Palette.m'), 'utf8');

const side = (name: string) => {
  const from = palette.indexOf(`static const MVSide ${name} = {`);
  return palette.slice(from, palette.indexOf('\n};', from));
};
const one = (block: string, field: string) =>
  `#${must(/0x([0-9A-F]{6})/.exec(block.slice(block.indexOf(`.${field} = `)))?.[1], field).toLowerCase()}`;
const many = (block: string, field: string, count: number) =>
  [...block.slice(block.indexOf(`.${field} = `)).matchAll(/0x([0-9A-F]{6})/g)]
    .slice(0, count)
    .map((m) => `#${must(m[1], field).toLowerCase()}`);

const linear = (hex: string) =>
  [1, 3, 5].map((at) => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
const luminance = (hex: string) => {
  const [r, g, b] = linear(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
};
const oklab = (hex: string) => {
  const [r, g, b] = linear(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ] as [number, number, number];
};
/** How far apart two colours look, in OKLab, by 100. */
const distance = (a: string, b: string) => {
  const [p, q] = [oklab(a), oklab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) * 100;
};

const [light, dark] = PAGE_BASE.split('@media screen and (prefers-color-scheme:dark)') as [
  string,
  string,
];
const css = (rules: string, name: string) =>
  new RegExp(`--${name}:(#[0-9a-f]{6})`).exec(rules)?.[1];

/** One colour over another at an alpha, as the viewer draws a chip's ground. */
const over = (top: string, ground: string, alpha: number) =>
  `#${[1, 3, 5]
    .map((at) =>
      Math.round(
        Number.parseInt(top.slice(at, at + 2), 16) * alpha +
          Number.parseInt(ground.slice(at, at + 2), 16) * (1 - alpha),
      )
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

describe('the flat grounds a list and its words stand on', () => {
  for (const [look, block] of [
    ['light', side('kLight')],
    ['dark', side('kDark')],
  ] as const) {
    const states = ['accent', 'good', 'watch', 'bad', 'agent'] as const;

    it(`hold every ink at 4.5:1, on the ground and on its stripe, ${look}`, () => {
      const low = ['page', 'group'].flatMap((ground) =>
        ['ink', 'quiet', ...states]
          .filter((ink) => contrast(one(block, ink), one(block, ground)) < 4.5)
          .map((ink) => `${ink} on ${ground}`),
      );
      expect(low).toEqual([]);
    });

    it(`hold them on what floats over the stage too, which stands off a dark one, ${look}`, () => {
      const floats = one(block, 'floats');
      const low = ['ink', 'quiet', ...states].filter(
        (ink) => contrast(one(block, ink), floats) < 4.5,
      );
      expect(low).toEqual([]);
      // white on the light stage is told by its edge and its shadow
      if (look === 'dark') expect(contrast(floats, one(block, 'ground'))).toBeGreaterThan(1.25);
    });

    it(`hold a chip's word at 4.5:1 on its own hue at a tenth, ${look}`, () => {
      const page = one(block, 'page');
      const low = states.filter(
        (ink) => contrast(one(block, ink), over(one(block, ink), page, 0.1)) < 4.5,
      );
      expect(low).toEqual([]);
    });
  }
});

/** What the system's own controls wear beside ours, where a person chose no accent of their own. */
describe('the accent the system wears', () => {
  const file = '../../../mac/App/Accent.xcassets/AccentColor.colorset/Contents.json';
  const { colors } = JSON.parse(readFileSync(join(import.meta.dirname, file), 'utf8')) as {
    colors: { appearances?: unknown[]; color: { components: Record<string, string> } }[];
  };
  const worn = (isDark: boolean) => {
    const parts = must(
      colors.find((c) => Boolean(c.appearances) === isDark),
      'a colour for each look',
    ).color.components;
    return `#${['red', 'green', 'blue'].map((part) => must(parts[part], part).slice(2)).join('')}`.toLowerCase();
  };

  it('is the palette in light, and between the accent and the main button in dark', () => {
    expect(worn(false)).toBe(one(side('kLight'), 'accent'));
    const [mark, fill] = [one(side('kDark'), 'accent'), one(side('kDark'), 'fill')];
    expect(distance(worn(true), mark)).toBeLessThan(distance(fill, mark));
    expect(distance(worn(true), fill)).toBeLessThan(distance(fill, mark));
  });

  it('holds a white mark, and stands as one on a page and in the sidebar, at 3:1 in either look', () => {
    for (const isDark of [false, true]) {
      const block = side(isDark ? 'kDark' : 'kLight');
      for (const under of [
        '#ffffff',
        one(block, 'page'),
        one(block, 'ground'),
        one(block, 'surface'),
      ])
        expect(contrast(worn(isDark), under), under).toBeGreaterThanOrEqual(3);
    }
  });
});

/** All that a window's words stand on: behind a device, what lies over one, a page or a pane, and a group on it. */
const GROUNDS = ['ground', 'surface', 'page', 'group'];

describe('the page and the viewer', () => {
  for (const [look, block, rules] of [
    ['light', side('kLight'), light],
    ['dark', side('kDark'), dark],
  ] as const) {
    it(`wear one palette, ${look}`, () => {
      expect(css(rules, 'ink')).toBe(one(block, 'ink'));
      expect(css(rules, 'ink2')).toBe(one(block, 'quiet'));
      expect(css(rules, 'series')).toBe(one(block, 'accent'));
      expect(css(rules, 'plane')).toBe(one(block, 'ground'));
      expect(css(rules, 'good')).toBe(one(block, 'good'));
      expect(css(rules, 'warning')).toBe(one(block, 'watch'));
      expect(css(rules, 'critical')).toBe(one(block, 'bad'));
    });
  }

  it('sets the sidebar and the bar apart from the stage they float over, in either look', () => {
    // each has a shadow and an edge as well: the ground alone tells where one ends
    for (const block of [side('kLight'), side('kDark')])
      expect(contrast(one(block, 'group'), one(block, 'ground'))).toBeGreaterThanOrEqual(1.1);
  });

  for (const [look, block] of [
    ['light', side('kLight')],
    ['dark', side('kDark')],
  ] as const) {
    it(`keeps a state's colour apart from every colour that only decorates, ${look}`, () => {
      const decoration = [
        ...many(block, 'hues', 6),
        ...many(block, 'tiles', 6),
        ...['accent', 'fill', 'fillFrom', 'fillTo'].map((field) => one(block, field)),
      ];
      for (const state of ['good', 'watch', 'watchMark', 'bad'].map((field) => one(block, field)))
        for (const colour of decoration)
          expect(distance(state, colour), `${colour} beside ${state}`).toBeGreaterThanOrEqual(12);
    });

    it(`reads a state's colour at 4.5:1 on each ground under Increase Contrast, ${look}`, () => {
      // Increase Contrast brings a state's colour nearer the ink by kStrongMark
      expect(palette).toMatch(
        /MVSTATE\(MVGreen, good\)\nMVSTATE\(MVOrange, watch\)\nMVSTATE\(MVRed, bad\)/,
      );
      const mark = Number(must(/kStrongMark = ([0-9.]+)/.exec(palette)?.[1], 'kStrongMark'));
      const toward = (from: string, to: string) =>
        `#${[1, 3, 5]
          .map((at) => {
            const [f, t] = [from, to].map((c) => Number.parseInt(c.slice(at, at + 2), 16)) as [
              number,
              number,
            ];
            return Math.round(f * (1 - mark) + t * mark)
              .toString(16)
              .padStart(2, '0');
          })
          .join('')}`;
      for (const state of ['good', 'watch', 'bad'])
        for (const under of GROUNDS)
          expect(
            contrast(toward(one(block, state), one(block, 'ink')), one(block, under)),
            `${state} on the ${under}`,
          ).toBeGreaterThanOrEqual(4.5);
    });

    it(`reads each ink and each state's colour at 4.5:1 on each ground, ${look}`, () => {
      for (const text of ['good', 'watch', 'bad', 'agent', 'accent', 'quiet', 'ink'])
        for (const under of GROUNDS)
          expect(
            contrast(one(block, text), one(block, under)),
            `${text} on the ${under}`,
          ).toBeGreaterThanOrEqual(4.5);
    });

    it(`holds the amber of a mark at 3:1 on each ground, apart from failure's red, ${look}`, () => {
      const mark = one(block, 'watchMark');
      for (const under of GROUNDS)
        expect(contrast(mark, one(block, under)), under).toBeGreaterThanOrEqual(3);
      expect(distance(mark, one(block, 'bad'))).toBeGreaterThanOrEqual(12);
    });

    it(`stands text on grounds near neutral, ${look}`, () => {
      for (const field of GROUNDS)
        expect(Math.hypot(...oklab(one(block, field)).slice(1)), field).toBeLessThan(0.02);
    });

    it(`holds white words on the main button, ${look}`, () => {
      for (const end of ['fill', 'fillFrom', 'fillTo'])
        expect(contrast('#ffffff', one(block, end)), end).toBeGreaterThanOrEqual(4.5);
    });

    it(`holds a white symbol on every tile and on the accent's fill, ${look}`, () => {
      for (const colour of [
        ...many(block, 'tiles', 6),
        ...['fill', 'fillFrom', 'fillTo'].map((field) => one(block, field)),
      ])
        expect(contrast('#ffffff', colour), colour).toBeGreaterThanOrEqual(3);
    });
  }

  it('has the tiles for its series, in either look', () => {
    expect([1, 2, 3, 4, 5, 6].map((n) => css(light, `s${n}`))).toEqual(
      many(side('kLight'), 'tiles', 6),
    );
    expect(many(side('kDark'), 'tiles', 6)).toEqual(many(side('kLight'), 'tiles', 6));
  });
});
