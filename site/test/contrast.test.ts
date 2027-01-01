import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

/** A sheet's custom properties, as `--name` to its value. */
const propsOf = (css: string) =>
  Object.fromEntries([...css.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));

/** A sheet's two sets: what it says first, and that with what follows `at` laid over it. */
const setsOf = (file: string, at: string) => {
  const css = readFileSync(new URL(`../src/styles/${file}`, import.meta.url), 'utf8');
  const [first = '', second = ''] = css.split(at);
  assert.ok(second, `${file} has no ${at}`);
  return [propsOf(first), { ...propsOf(first), ...propsOf(second) }] as const;
};

const luminance = (hex: string) => {
  assert.match(hex, /^#[0-9a-f]{6}$/, `${hex} is not a plain colour`);
  const [r = 0, g = 0, b = 0] = [1, 3, 5]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG's contrast ratio of two colours. */
const ratio = (a: string, b: string) => {
  const [dark = 0, light = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};

/** A sheet's two sets where each colour that differs is `light-dark(bright, dark)`. */
const schemesOf = (file: string) => {
  const props = propsOf(readFileSync(new URL(`../src/styles/${file}`, import.meta.url), 'utf8'));
  const pick = (which: 1 | 2): Record<string, string> =>
    Object.fromEntries(
      Object.entries(props).map(([name, said]) => {
        const value = String(said);
        return [
          name,
          /^light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\)$/.exec(value)?.[which] ?? value,
        ];
      }),
    );
  assert.notDeepEqual(pick(1), pick(2), `${file} has one set only`);
  return [pick(1), pick(2)] as const;
};

/** Holds each text colour to AA's 4.5:1 on each ground it is written on, in both sets of a sheet. */
const holds = (file: string, written: Record<string, string[]>) => {
  const [light, dark] = schemesOf(file);
  const failed = [light, dark].flatMap((set, i) =>
    Object.entries(written).flatMap(([text, grounds]) =>
      grounds.flatMap((ground) => {
        const is = ratio(set[text] ?? text, set[ground] ?? ground);
        return is < 4.5
          ? [`${i ? 'second' : 'first'} set: ${text} on ${ground} is ${is.toFixed(2)}`]
          : [];
      }),
    ),
  );
  assert.deepEqual(failed, []);
};

test('the ratio is the one WCAG gives', () => {
  assert.equal(ratio('#000000', '#ffffff'), 21);
  assert.equal(ratio('#777777', '#ffffff').toFixed(2), '4.48');
});

test('every text of the site has 4.5:1 on its ground, light and dark', () => {
  const grounds = ['--bg', '--surface', '--sunken'];
  holds('tokens.css', {
    // headings, body text, notes and provenance, and links, on the page and what sits on it
    '--ink': [...grounds, '--paper'],
    '--ink-2': [...grounds, '--paper'],
    '--ink-3': grounds,
    '--link': grounds,
    // a button's words, at rest and under the pointer
    '--on-action': ['--action', '--action-hover'],
    // a verdict's word on its own tint
    '--info': ['--info-tint'],
    '--ok': ['--ok-tint'],
    '--bad': ['--bad-tint'],
    '--expected': ['--expected-tint'],
    '--warn': ['--warn-tint'],
    '--none': ['--none-tint'],
    // the shop's front, its counter, and the papers on them
    '--shop-ink': ['--shop'],
    '--shop-ink-2': ['--shop'],
    '--shop-link': ['--shop'],
    '--slip-ink': ['--slip'],
    '--slip-ink-2': ['--slip'],
    '--slip-link': ['--slip'],
    '--slip-bad': ['--slip'],
    '#ffffff': ['--slip-ink', '--night'],
    // the clock: its words, and what is written on its marks
    '--counter-ink': ['--counter', '--rail'],
    '--on-mark': ['--by-agent', '--by-you', '--broke'],
    // a terminal's lines, and a verdict inside one
    '--term-ink': ['--term', '--term-raised', '--night'],
    '--term-dim': ['--term', '--term-raised', '--night'],
    '--term-call': ['--term', '--term-raised', '--night'],
    '--term-time': ['--term'],
    '--broke': ['--term', '--term-raised'],
    '--term-ok': ['--term', '--term-ok-tint'],
    '--term-bad': ['--term', '--term-bad-tint'],
    '--term-ask': ['--term', '--term-ask-tint'],
    // the example app on the phone
    '--app-ink': ['--app', '--app-card'],
    '--app-muted': ['--app', '--app-card'],
    '--app-tint': ['--app-card'],
  });
});

test('the ring round what has the focus is seen on every ground: 3:1', () => {
  const [light, dark] = schemesOf('tokens.css');
  // each ring and the grounds it is drawn on: a dark block has one of its own, in either look
  const rings = {
    '--focus': ['--bg', '--surface', '--sunken', '--paper'],
    '--shop-link': ['--shop'],
    '--slip-link': ['--slip'],
    '--term-call': ['--term', '--term-raised', '--night'],
    '--by-you': ['--counter', '--rail'],
  };
  const failed = [light, dark].flatMap((set) =>
    Object.entries(rings).flatMap(([ring, grounds]) =>
      grounds
        .filter((ground) => ratio(set[ring] ?? '', set[ground] ?? '') < 3)
        .map((ground) => `${ring} on ${ground}`),
    ),
  );
  assert.deepEqual(failed, []);
});

test("every text of the docs has 4.5:1 on its ground, in Starlight's dark and light", () => {
  const text = ['--sl-color-white', '--sl-color-gray-1', '--sl-color-gray-2', '--sl-color-gray-3'];
  const [dark, light] = setsOf('docs.css', ":root[data-theme='light']");
  // Starlight's dark set is the first of the sheet: page and sidebar, with inline code on gray-5
  const grounds = [
    [
      dark,
      ['--sl-color-black', '--sl-color-gray-6'],
      '--sl-color-gray-5',
      '--sl-color-accent-high',
      '--sl-color-accent-low',
    ],
    [
      light,
      ['--sl-color-black', '--sl-color-gray-7'],
      '--sl-color-gray-6',
      '--sl-color-accent',
      '--sl-color-black',
    ],
  ] as const;
  for (const [set, pages, code, accent, onAccent] of grounds) {
    const is = (a: string, b: string) => ratio(set[a] ?? '', set[b] ?? '');
    for (const ground of pages) {
      for (const name of text) assert.ok(is(name, ground) >= 4.5, `${name} on ${ground}`);
      assert.ok(is(accent, ground) >= 4.5, `a link on ${ground}`);
    }
    assert.ok(is('--sl-color-white', code) >= 4.5, 'inline code');
    assert.ok(is(onAccent, accent) >= 4.5, 'the page of the sidebar that is open');
  }
});
