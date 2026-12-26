/**
 * The app's icon is Dyno, the dragon: its face, rendered by scripts/render-dragon.py, on the night it flies in.
 * The mark, a device cut by the curve a dyno pull draws, stays where a picture cannot go: the menu bar's template,
 * the favicon, a page's header and the MCP server's icon, each a few hundred bytes of vector.
 * Every picture the project shows comes from here, through scripts/build-icons.mjs.
 *
 * Two crops of one face. From 128 px up, the head and the top of the chest; at 64 px and below, the head alone,
 * as the chest turns to a smudge there. On macOS 26 and later the system draws mac/App/appdyno.icon at every size.
 */

/** The accents are the hub's, from mac/Viewer/Palette.m, as `brand.test.ts` holds them. */
const BLUE = '#3F6BFF';
const VIOLET = '#7A3DF0';
const PINK = '#FF7FD0';
/** The night and the type on it are the pictures' own: a window stands on a near neutral ground, as it holds text. */
const NIGHT = '#0A0E2E';
const SURFACE = '#1A2460';
const INK = '#12163A';
const PALE = '#F4F6FF';
const QUIET = '#D0D6F2';
const MIST = '#D9DFFF';
const WHITE = '#FFFFFF';

const SVG = 'xmlns="http://www.w3.org/2000/svg"';
/** @param {number} v */
const n = (v) => +v.toFixed(2);

/**
 * A continuous corner. At r = 217 on an 824 body it fits a Mac's own icons to within a pixel.
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {number} r
 */
function rounded(x, y, w, h, r) {
  const [a, b, c, d, e, f, g] = [
    1.528665 * r,
    1.08849 * r,
    0.86841 * r,
    0.63149 * r,
    0.07491 * r,
    0.37282 * r,
    0.16906 * r,
  ];
  const X = x + w;
  const Y = y + h;
  /** @param {...number} v */
  const P = (...v) => v.map(n).join(' ');
  return [
    `M${P(x + a, y)}H${n(X - a)}C${P(X - b, y, X - c, y, X - d, y + e)}`,
    `C${P(X - f, y + g, X - g, y + f, X - e, y + d)}C${P(X, y + c, X, y + b, X, y + a)}`,
    `V${n(Y - a)}C${P(X, Y - b, X, Y - c, X - e, Y - d)}`,
    `C${P(X - g, Y - f, X - f, Y - g, X - d, Y - e)}C${P(X - c, Y, X - b, Y, X - a, Y)}`,
    `H${n(x + a)}C${P(x + b, Y, x + c, Y, x + d, Y - e)}`,
    `C${P(x + f, Y - g, x + g, Y - f, x + e, Y - d)}C${P(x, Y - c, x, Y - b, x, Y - a)}`,
    `V${n(y + a)}C${P(x, y + b, x, y + c, x + e, y + d)}`,
    `C${P(x + g, y + f, x + f, y + g, x + d, y + e)}C${P(x + c, y, x + b, y, x + a, y)}Z`,
  ].join('');
}

/**
 * @param {string} id
 * @param {[number, string, number?][]} stops
 */
const gradient = (id, stops, attributes = 'x1="0" y1="0" x2="0" y2="1"') =>
  `<linearGradient id="${id}" ${attributes}>${stops
    .map(
      ([at, color, alpha = 1]) =>
        `<stop offset="${at}" stop-color="${color}" stop-opacity="${alpha}"/>`,
    )
    .join('')}</linearGradient>`;

const FULL = '<rect width="1024" height="1024" fill="url(#';
const GLOW = `<radialGradient id="glow" cx="1" cy="1" r=".95"><stop offset="0" stop-color="${PINK}"/><stop offset="1" stop-color="${PINK}" stop-opacity="0"/></radialGradient>`;
const NIGHT_FILL = `<radialGradient id="night" cx=".5" cy=".3" r=".85"><stop offset="0" stop-color="${SURFACE}"/><stop offset="1" stop-color="${NIGHT}"/></radialGradient>`;

/**
 * The face on the night, with the ground's pink coming up in a corner.
 * @param {string} face the render, a PNG as base64
 */
const dyno = (face) =>
  `<defs>${NIGHT_FILL}${GLOW}</defs>${FULL}night)"/>${FULL}glow)" opacity=".4"/>` +
  `<image width="1024" height="1024" href="data:image/png;base64,${face}"/>`;

/** The fixture's launcher's curve, heavier as the pixels get fewer. */
const CUT = 'M-20 700C260 700 380 610 480 450C570 310 680 262 1044 256';
/** @type {Record<number, number>} */
const RIBBON = { 64: 54, 32: 72, 16: 96 };

/** The body on a Mac's canvas, as this Mac's own icons have it: 824 at an inset of 100. */
const BODY = rounded(100, 100, 824, 824, 217);
const IN_BODY = 'translate(100 100) scale(.8046875)';

/**
 * Drawn at exactly `px`, never scaled from a bigger picture.
 * @param {number} px
 * @param {{ face: string, tight: string }} faces the two renders, PNGs as base64
 */
export function macIcon(px, faces) {
  const large_ = px > 64;
  const shadow = large_
    ? `<path d="${BODY}" transform="translate(0 12)" fill="#000" opacity=".3" filter="url(#drop)"/>`
    : '';
  const rim = large_
    ? `<path d="${BODY}" fill="none" stroke="url(#rim)" stroke-width="6" clip-path="url(#mask)"/>`
    : '';
  return (
    `<svg ${SVG} width="${px}" height="${px}" viewBox="0 0 1024 1024"><defs>` +
    `<clipPath id="mask"><path d="${BODY}"/></clipPath>` +
    '<filter id="drop" x="-10%" y="-10%" width="120%" height="125%"><feGaussianBlur stdDeviation="16"/></filter>' +
    gradient('rim', [
      [0, WHITE, 0.55],
      [0.5, WHITE, 0.08],
      [1, WHITE, 0.2],
    ]) +
    `</defs>${shadow}<g clip-path="url(#mask)"><g transform="${IN_BODY}">` +
    `${dyno(large_ ? faces.face : faces.tight)}</g></g>${rim}</svg>`
  );
}

/**
 * Full bleed: iOS masks it.
 * @param {number} px
 * @param {string} face the large render, a PNG as base64
 */
export const iosIcon = (px, face) =>
  `<svg ${SVG} width="${px}" height="${px}" viewBox="0 0 1024 1024">${dyno(face)}</svg>`;

/**
 * The curve as two closed parts with a gap, so a mark needs no mask and works in any colour.
 * @param {number} r
 * @param {number} gap
 */
const upper = (r, gap) =>
  `M0 ${700 - gap}C260 ${700 - gap} 380 ${610 - gap} 480 ${450 - gap}C570 ${310 - gap} 680 ${262 - gap} 1024 ${256 - gap}` +
  `V${r}A${r} ${r} 0 0 0 ${1024 - r} 0H${r}A${r} ${r} 0 0 0 0 ${r}Z`;
/**
 * @param {number} r
 * @param {number} gap
 */
const lower = (r, gap) =>
  `M0 ${700 + gap}C260 ${700 + gap} 380 ${610 + gap} 480 ${450 + gap}C570 ${310 + gap} 680 ${262 + gap} 1024 ${256 + gap}` +
  `V${1024 - r}A${r} ${r} 0 0 1 ${1024 - r} 1024H${r}A${r} ${r} 0 0 1 0 ${1024 - r}Z`;
const MARK_UPPER = upper(240, 66);
const MARK_LOWER = lower(240, 66);

/**
 * @param {string} top
 * @param {string} bottom
 */
const mark = (top, bottom, attributes = '') =>
  `<svg ${attributes}viewBox="0 0 1024 1024"><path d="${MARK_UPPER}" fill="${top}"/><path d="${MARK_LOWER}" fill="${bottom}"/></svg>`;

/**
 * The menu bar's glyph: only its shape counts, as a template image.
 * @param {number} px
 */
export const menuGlyph = (px) =>
  mark('#000', '#000', `${SVG} width="${px}" height="${px}" `).replace(
    'viewBox="0 0 1024 1024"',
    'viewBox="-48 -48 1120 1120"',
  );

/** Follows the page's ink and accent, so it holds in light and in dark, and on paper. */
export const PAGE_MARK = mark('currentColor', 'var(--series)', 'class="mark" aria-hidden="true" ');
/** Stands alone, so it brings its own colours. */
export const SERVER_ICON = mark(BLUE, VIOLET, `${SVG} `);

/**
 * Letters from a ring and a stem, so that a logo depends on no font.
 * @param {number} x
 * @param {number} baseline
 * @param {number} height
 * @param {string} stroke
 */
function wordmark(x, baseline, height, stroke) {
  const r = height / 2;
  const width = height * 0.2;
  const top = baseline - height;
  const middle = baseline - r;
  const reach = height * 0.62;
  /** @param {number} at */
  const ring = (at) => `<circle cx="${n(at + r)}" cy="${n(middle)}" r="${n(r - width / 2)}"/>`;
  /** @param {string} d */
  const line = (d) => `<path d="${d}"/>`;
  /** @type {Record<'a' | 'p' | 'd' | 'y' | 'n' | 'o', (at: number) => string>} */
  const letters = {
    a: (at) => ring(at) + line(`M${n(at + height - width / 2)} ${n(top + width / 2)}V${baseline}`),
    p: (at) =>
      ring(at) + line(`M${n(at + width / 2)} ${n(top + width / 2)}V${n(baseline + reach)}`),
    d: (at) => ring(at) + line(`M${n(at + height - width / 2)} ${n(top - reach)}V${baseline}`),
    y: (at) =>
      line(`M${n(at + width / 2)} ${n(top + width / 2)}L${n(at + r)} ${baseline}`) +
      line(
        `M${n(at + height - width / 2)} ${n(top + width / 2)}L${n(at + height * 0.25)} ${n(baseline + reach)}`,
      ),
    n: (at) =>
      line(
        `M${n(at + width / 2)} ${baseline}V${n(middle)}a${n(r - width / 2)} ${n(r - width / 2)} 0 0 1 ${n(height - width)} 0V${baseline}`,
      ),
    o: ring,
  };
  const advance = height + height * 0.28;
  /** @type {(keyof typeof letters)[]} */
  const word = ['a', 'p', 'p', 'd', 'y', 'n', 'o'];
  const drawn = word.map((letter, i) => letters[letter](x + i * advance)).join('');
  return {
    width: 7 * advance - height * 0.28,
    svg: `<g class="word" fill="none" stroke="${stroke}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round">${drawn}</g>`,
  };
}

/**
 * For the README, one for each theme: the README's <picture> picks by GitHub's theme, where a media query in the SVG
 * would follow the system's, light letters on a light page. The mark holds on both.
 */
export function logo(letters = INK) {
  const word = wordmark(176, 134, 76, letters);
  const width = Math.ceil(176 + word.width + 8);
  return (
    `<svg ${SVG} width="${width}" height="192" viewBox="0 0 ${width} 192" role="img" aria-label="appdyno">` +
    `<g transform="translate(16 36) scale(.1171875)"><path d="${MARK_UPPER}" fill="${BLUE}"/><path d="${MARK_LOWER}" fill="${VIOLET}"/></g>` +
    `${word.svg}</svg>\n`
  );
}

/** A repository's preview, 1280 by 640, with the README's line: what a shared link shows first. */
/**
 * The hub's picture on the social card: its stage and Inspector, past the sidebar's edge at 267, in pixels of
 * docs/images/hub.webp.
 */
const SHOT = { from: 270, width: 1240, height: 820, x: 628, y: 64, shown: 612 };

/** The README's first line, as the card breaks it. */
const FIRST_LINE = ['Let an AI agent drive, test and', 'measure your iOS and Android app.'];

/**
 * GitHub's card for a link to the repository: the mark, the name and the README's first line, beside the hub at work.
 * The site's cards are the same with their own lines, under the part of the site each is of.
 * @param {string} hub docs/images/hub.webp as a PNG, base64
 * @param {{ face: string, tight: string }} faces the app icon's two renders, PNGs as base64
 * @param {readonly string[]} [said] the lines under the name
 * @param {string} [kind] the part of the site, said over the lines
 */
export function social(hub, faces, said = FIRST_LINE, kind = '') {
  const [w, h] = [1280, 640];
  const blooms = BLOOMS.map(
    ([x, y, reach, strength, color], i) =>
      `<radialGradient id="s${String(i)}" gradientUnits="userSpaceOnUse" cx="${n(x * w)}" cy="${n(y * h)}" r="${n(reach * w)}">` +
      `<stop offset="0" stop-color="${color}" stop-opacity="${n(strength * 0.8)}"/>` +
      `<stop offset=".5" stop-color="${color}" stop-opacity="${n(strength * 0.25)}"/>` +
      `<stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`,
  );
  const word = wordmark(72, 336, 58, PALE);
  // a text each, as sips draws no tspan where it is placed
  const line = (/** @type {number} */ y, /** @type {string} */ text, look = `fill="${QUIET}"`) =>
    `<text x="72" y="${y}" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="30" ${look}>${text}</text>`;
  const lines = [
    // sips draws a bold weight as the condensed black face: the name is told apart by its colour
    ...(kind ? [line(430, kind, `fill="${PALE}"`)] : []),
    ...said.map((text, i) => line(430 + 42 * (i + (kind ? 1 : 0)), text)),
  ];
  const scale = SHOT.shown / (SHOT.width - SHOT.from);
  const shown = { w: SHOT.shown, h: n(SHOT.height * scale) };
  const frame = `x="${SHOT.x}" y="${SHOT.y}" width="${shown.w}" height="${shown.h}" rx="18"`;
  return (
    `<svg ${SVG} width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${blooms.join('')}` +
    `<clipPath id="shot"><rect ${frame}/></clipPath>` +
    `<filter id="lift" x="-10%" y="-10%" width="120%" height="130%"><feGaussianBlur stdDeviation="18"/></filter></defs>` +
    `<rect width="${w}" height="${h}" fill="${NIGHT}"/>` +
    blooms.map((_, i) => `<rect width="${w}" height="${h}" fill="url(#s${String(i)})"/>`).join('') +
    `<g transform="translate(72 96) scale(.1171875)">${macIcon(1024, faces).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>` +
    `${word.svg}${lines.join('')}` +
    `<rect ${frame} fill="${NIGHT}" opacity=".7" filter="url(#lift)" transform="translate(0 14)"/>` +
    `<image x="${n(SHOT.x - SHOT.from * scale)}" y="${SHOT.y}" width="${n(SHOT.width * scale)}" height="${shown.h}" ` +
    `clip-path="url(#shot)" href="data:image/png;base64,${hub}"/>` +
    `<rect ${frame} fill="none" stroke="${PALE}" stroke-opacity=".22" stroke-width="1.5"/></svg>\n`
  );
}

/** The ground of the hub in dark (mac/Viewer/Palette.m): where each bloom is, as shares of the window, its reach and strength. */
const BLOOMS = /** @type {const} */ ([
  [0.98, 0.04, 0.34, 0.86, '#1F3FD6'],
  [0, 1, 0.36, 0.86, '#5B1FC4'],
  [0.94, 1.04, 0.24, 0.66, '#B81C68'],
  [0.02, 0, 0.2, 0.5, '#0B6DBD'],
]);
/** The same in light, which the disk image wears as the site does. */
const LIGHT_BLOOMS = /** @type {const} */ ([
  [0.98, 0.04, 0.42, 1, '#A6B8FF'],
  [0, 1, 0.44, 1, '#D3AFFF'],
  [0.94, 1.04, 0.3, 0.92, '#FFB3D1'],
  [0.02, 0, 0.26, 0.8, '#A8DEFF'],
]);
const GROUND = '#EEF0FF';
const ACCENT_FROM = '#2F52F0';
const ACCENT_TO = '#7A2EE0';

/** @param {string} body */
const layer = (body) =>
  `<svg ${SVG} width="1024" height="1024" viewBox="0 0 1024 1024">${body}</svg>\n`;

/** The fixture's launcher, in Android's vector form: no picture to go stale. */
const androidArt = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="1024"
    android:viewportHeight="1024">
    <path android:fillColor="${SURFACE}" android:pathData="M0 0H1024V1024H0Z" />
    <path android:fillColor="${BLUE}" android:pathData="${CUT}L1044 1044L-20 1044Z" />
    <path android:strokeColor="${WHITE}" android:strokeWidth="${String(RIBBON[16])}" android:pathData="${CUT}" />
</vector>
`;

/** Every generated text in the repository, by path, so that a test can hold them to this file. */
export const GENERATED = {
  'docs/images/logo.svg': logo(),
  'docs/images/logo.dark.svg': logo(PALE),
  'mac/App/appdyno.icon/Assets/glow.svg': layer(
    `<defs>${GLOW}</defs><rect width="1024" height="1024" fill="url(#glow)" opacity=".4"/>`,
  ),
  'mac/App/appdyno.icon/icon.json': `${JSON.stringify(
    {
      fill: {
        'linear-gradient': [
          'extended-srgb:0.10196,0.14118,0.37647,1.00000',
          'extended-srgb:0.03922,0.05490,0.18039,1.00000',
        ],
        orientation: { start: { x: 0.5, y: 0 }, stop: { x: 0.5, y: 1 } },
      },
      groups: [
        {
          // the face, scripts/render-dragon.py's: a picture of its own light, no glass over it
          layers: [{ 'image-name': 'dyno-face.png', name: 'dyno', glass: false }],
          shadow: { kind: 'neutral', opacity: 0.35 },
          translucency: { enabled: false, value: 0.5 },
        },
        {
          layers: [
            {
              'image-name': 'glow.svg',
              name: 'glow',
              glass: false,
              'hidden-specializations': [{ appearance: 'dark', value: true }],
            },
          ],
        },
      ],
      'supported-platforms': { squares: ['macOS'] },
    },
    null,
    2,
  )}\n`,
  'android/fixture/src/main/res/drawable/ic_launcher_art.xml': androidArt,
  'android/fixture/src/main/res/drawable/ic_launcher.xml': `<?xml version="1.0" encoding="utf-8"?>
<inset xmlns:android="http://schemas.android.com/apk/res/android" android:drawable="@drawable/ic_launcher_art" />
`,
  'android/fixture/src/main/res/drawable-anydpi-v26/ic_launcher.xml': `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_art" />
    <foreground android:drawable="@android:color/transparent" />
</adaptive-icon>
`,
  'packages/core/src/mark.ts': `// Generated by scripts/build-icons.mjs from scripts/icon-art.mjs.

/** The mark every page shows: drawn inline, as a page loads nothing. */
export const PAGE_MARK =
  '${PAGE_MARK}';

/** The mark on its own, as a client shows it for the server. */
export const SERVER_ICON_SVG =
  '${SERVER_ICON}';
`,
};

// what scripts/dmg-art.mjs draws the disk image's window with: held here, where `brand.test.ts` holds each colour to the hub's
export { ACCENT_FROM, ACCENT_TO, GROUND, INK, LIGHT_BLOOMS, MIST, PINK, SVG, WHITE, gradient, n };
