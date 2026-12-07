/**
 * The window a disk image opens: where its items stand, the picture behind them, and what dmgbuild is told of both.
 * One composition about the window's middle: the app on the left, Applications on the right, the site's dragon between
 * them looking where the app goes, and the way there in one stroke over its head. Finder moves nothing in such a
 * window, so the picture is still. scripts/build-icons.mjs draws it, and scripts/build-dmg.mjs builds the image.
 */
import { basename } from 'node:path';
import {
  ACCENT_FROM,
  ACCENT_TO,
  GROUND,
  INK,
  LIGHT_BLOOMS,
  MIST,
  PINK,
  SVG,
  WHITE,
  gradient,
  n,
} from './icon-art.mjs';

/**
 * The window in points, from its top left: the room under its title bar, and where the app and Applications stand, each
 * the centre of its icon, as far from the middle as the other. `hidden` is where the two files Finder hides stand, the
 * dragon's place: Finder lays out a hidden file as any other, and one placed below the room is room to scroll to.
 * `dmgSettings` writes the same into the image's .DS_Store, the window `title` taller than `size` as macOS 26 draws its
 * title bar.
 * @type {{ size: [number, number]; title: number; icon: number; text: number; app: [number, number]; applications: [number, number]; hidden: [number, number] }}
 */
export const DMG = {
  size: [720, 400],
  title: 32,
  icon: 128,
  text: 13,
  app: [190, 214],
  applications: [530, 214],
  hidden: [360, 214],
};
/** Below the room, as an older Finder's title bar is shorter: the ground, never white. */
const BLEED = 40;
const FONT = 'font-family="Helvetica Neue, Helvetica, Arial, sans-serif" text-anchor="middle"';
/** A name's plate: as wide as the longer of the two names, the app's with its `.app` where a person shows every extension. */
const PLATE_WIDE = 104;
/** The dragon on the floor, in points: mac/App/dragon.png is 378 by 440, drawn here at under a third, so sharp at twice the scale. */
const DRAGON = { wide: n((112 * 378) / 440), tall: 112 };
/** How far over its ends the way's stroke is pulled: it clears the dragon's head at half of this. */
const LIFT = 110;

/** @param {string} color */
const rgb = (color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
/**
 * WCAG's relative luminance.
 * @param {string} color
 */
export function luminance(color) {
  const linear = (/** @type {number} */ v) =>
    v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
  const [r = 0, g = 0, b = 0] = rgb(color).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * The plate under an icon's name. Finder writes a name in black or in white, by the person's light or dark, whatever the
 * picture, so both must read on it, which only a narrow band of luminance around 0.179 allows: the accent's violet,
 * lightened to the middle of it. `brand.test.ts` holds the picture sips draws to 4.5:1 for each.
 */
export const PLATE = (() => {
  const middle = Math.sqrt(1.05 * 0.05) - 0.05;
  const toward = (/** @type {number} */ t) =>
    `#${rgb(ACCENT_TO)
      .map((v) =>
        Math.round(v + (255 - v) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')}`;
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 20; i += 1) {
    const t = (lo + hi) / 2;
    if (luminance(toward(t)) < middle) lo = t;
    else hi = t;
  }
  return toward(lo);
})();

/**
 * The way from the app to Applications: one stroke of the accent from beside the app, over the dragon, down to beside
 * Applications, with a head where it lands. Its ends are above the icons' middles, so the head points into the folder.
 * @returns {{ path: string; head: string }}
 */
function way() {
  const half = DMG.icon / 2;
  const [x0, x1, y] = [DMG.app[0] + half + 14, DMG.applications[0] - half - 16, DMG.app[1] - 34];
  // the way it lands: along the line from the curve's control point to its end
  const angle = Math.atan2(LIFT, (x1 - x0) / 2);
  const tip = (/** @type {number} */ turn) =>
    `${n(x1 - 15 * Math.cos(angle + turn))} ${n(y - 15 * Math.sin(angle + turn))}`;
  return {
    path: `M${x0} ${y}Q${(x0 + x1) / 2} ${y - LIFT} ${x1} ${y}`,
    head: `M${tip(0.6)}L${x1} ${y}L${tip(-0.6)}`,
  };
}

/**
 * The disk image's background, `scale` pixels to a point: the house's light ground, which a name's plate makes read in
 * Finder's light and dark alike, the two icons' places, the dragon between them and the way over it. `dragon` is
 * scripts/render-dragon.py's still, mac/App/dragon.png, as base64: it looks to its right, where Applications is.
 * @param {number} scale
 * @param {string} dragon
 */
export function dmgBackground(scale, dragon) {
  const [w, h] = DMG.size;
  const H = h + BLEED;
  const half = DMG.icon / 2;
  const blooms = LIGHT_BLOOMS.map(
    ([x, y, reach, strength, color], i) =>
      `<radialGradient id="b${String(i)}" gradientUnits="userSpaceOnUse" cx="${n(x * w)}" cy="${n(y * h)}" r="${n(reach * w * 1.5)}">` +
      `<stop offset="0" stop-color="${color}" stop-opacity="${String(strength)}"/>` +
      `<stop offset=".5" stop-color="${color}" stop-opacity="${n(strength * 0.35)}"/>` +
      `<stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`,
  );
  /** Where an icon stands: a pool of light behind it, its shadow on the floor, and the plate its name is read on. */
  const stand = (/** @type {[number, number]} */ [x, y]) => {
    const plate = `x="${x - PLATE_WIDE / 2}" y="${y + half + 1}" width="${PLATE_WIDE}" height="24" rx="12"`;
    return (
      `<circle cx="${x}" cy="${y}" r="${half + 34}" fill="url(#pool)"/>` +
      `<ellipse cx="${x}" cy="${y + half - 2}" rx="${half - 6}" ry="12" fill="url(#shade)"/>` +
      `<rect ${plate} fill="${PLATE}"/><rect ${plate} fill="none" stroke="${WHITE}" stroke-opacity=".5"/>`
    );
  };
  const { path, head } = way();
  // its feet on the floor the icons stand on, its middle the window's
  const [dx, feet] = [n(DMG.hidden[0] - DRAGON.wide / 2), DMG.app[1] + half - 2];
  return (
    `<svg ${SVG} width="${w * scale}" height="${H * scale}" viewBox="0 0 ${w} ${H}"><defs>${blooms.join('')}` +
    gradient('floor', [
      [0, GROUND],
      [1, MIST],
    ]) +
    gradient(
      'lit',
      [
        [0, ACCENT_FROM],
        [0.6, ACCENT_TO],
        [1, PINK],
      ],
      'x1="0" y1="0" x2="1" y2="0"',
    ) +
    `<radialGradient id="pool"><stop offset="0" stop-color="${WHITE}" stop-opacity=".95"/><stop offset=".55" stop-color="${WHITE}" stop-opacity=".5"/><stop offset="1" stop-color="${WHITE}" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="shade"><stop offset="0" stop-color="${ACCENT_TO}" stop-opacity=".28"/><stop offset="1" stop-color="${ACCENT_TO}" stop-opacity="0"/></radialGradient>` +
    '<filter id="soft" x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="6"/></filter></defs>' +
    `<rect width="${w}" height="${H}" fill="url(#floor)"/>` +
    blooms.map((_, i) => `<rect width="${w}" height="${H}" fill="url(#b${String(i)})"/>`).join('') +
    `<text x="${w / 2}" y="62" ${FONT} font-size="22" font-weight="600" fill="${INK}">Drag Appdyno to Applications</text>` +
    stand(DMG.app) +
    stand(DMG.applications) +
    `<ellipse cx="${DMG.hidden[0]}" cy="${feet}" rx="76" ry="14" fill="${WHITE}" opacity=".6" filter="url(#soft)"/>` +
    `<ellipse cx="${DMG.hidden[0]}" cy="${feet - 2}" rx="34" ry="6" fill="${ACCENT_TO}" opacity=".22" filter="url(#soft)"/>` +
    `<image x="${dx}" y="${feet - DRAGON.tall}" width="${DRAGON.wide}" height="${DRAGON.tall}" href="data:image/png;base64,${dragon}"/>` +
    `<path d="${path}" fill="none" stroke="url(#lit)" stroke-width="10" stroke-linecap="round" opacity=".25" filter="url(#soft)"/>` +
    `<path d="${path}${head}" fill="none" stroke="url(#lit)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>` +
    '</svg>\n'
  );
}

/**
 * What dmgbuild is told: the app and the way to Applications, each at its place over the picture, in a window as large
 * as the picture. Finder leaves `.app` off an app's name by itself, and shows it to a person who asked for every
 * extension, whatever an image says: no flag is set for it, and the name's plate is as wide as the name whole.
 * @param {{ app: string; icon: string; background: string }} files the built app, the volume's icon, the picture
 */
export function dmgSettings({ app, icon, background }) {
  const name = basename(app);
  return {
    format: 'ULMO',
    // what dmgbuild's alias to the background says the volume is, whatever it is
    filesystem: 'HFS+',
    files: [app],
    symlinks: { Applications: '/Applications' },
    icon,
    background,
    icon_size: DMG.icon,
    text_size: DMG.text,
    window_rect: [
      [200, 120],
      [DMG.size[0], DMG.size[1] + DMG.title],
    ],
    icon_locations: {
      [name]: DMG.app,
      Applications: DMG.applications,
      '.background.tiff': DMG.hidden,
      '.VolumeIcon.icns': DMG.hidden,
    },
  };
}
