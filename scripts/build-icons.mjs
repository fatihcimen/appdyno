#!/usr/bin/env node
/**
 * Regenerates every icon, logo and mark from scripts/icon-art.mjs, and compiles the Icon Composer file
 * to prove it. The app's icons, menu glyph and disk image background are built with the app; see scripts/build-app.mjs.
 *
 *   node scripts/build-icons.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dmgBackground } from './dmg-art.mjs';
import { GENERATED, iosIcon, macIcon, menuGlyph, social } from './icon-art.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Dyno's face, as scripts/render-dragon.py's `icon` and `icon-tight` left it: the large in the glass icon, which
 * takes it as a layer, the head alone beside it.
 * @returns {{ face: string, tight: string }}
 */
export const faces = () => ({
  face: readFileSync(join(repo, 'mac/App/appdyno.icon/Assets/dyno-face.png')).toString('base64'),
  tight: readFileSync(join(repo, 'mac/App/dyno-face-tight.png')).toString('base64'),
});
/**
 * @param {string} command
 * @param {...string} args
 */
const sh = (command, ...args) => execFileSync(command, args, { stdio: 'pipe', encoding: 'utf8' });

/**
 * Through the same tool at every size: it draws an SVG at the size the file declares.
 * @param {string} svg
 * @param {string} out
 */
export function render(svg, out) {
  const made = mkdtempSync(join(tmpdir(), 'appdyno-icon-'));
  const source = join(made, 'art.svg');
  writeFileSync(source, svg);
  mkdirSync(dirname(out), { recursive: true });
  sh('sips', '-s', 'format', 'png', source, '--out', out);
  rmSync(made, { recursive: true, force: true });
}

/**
 * The Mac's sizes, each drawn for itself. macOS 27 sets the two 1x sizes below 64 px on a grey plate,
 * on a 1x display only. Left out, it scales the large drawing down there, which is worse: a letter.
 */
/** @type {[string, number][]} */
const ICONSET = [
  ['16x16', 16],
  ['16x16@2x', 32],
  ['32x32', 32],
  ['32x32@2x', 64],
  ['128x128', 128],
  ['128x128@2x', 256],
  ['256x256', 256],
  ['256x256@2x', 512],
  ['512x512', 512],
  ['512x512@2x', 1024],
];

/**
 * The app's icon, through iconutil.
 * @param {string} out
 */
export function buildIcns(out) {
  const made = mkdtempSync(join(tmpdir(), 'appdyno-iconset-'));
  const set = join(made, 'appdyno.iconset');
  mkdirSync(set);
  const drawn = faces();
  for (const [name, px] of ICONSET) render(macIcon(px, drawn), join(set, `icon_${name}.png`));
  sh('iconutil', '-c', 'icns', set, '-o', out);
  rmSync(made, { recursive: true, force: true });
}

/**
 * The menu bar's template image at 18 pt; the name is what makes AppKit take it as a template.
 * @param {string} dir
 */
export function buildMenuGlyph(dir) {
  render(menuGlyph(18), join(dir, 'menuTemplate.png'));
  render(menuGlyph(36), join(dir, 'menuTemplate@2x.png'));
}

/**
 * The disk image's background, by its name and at twice its size beside it, as dmgbuild takes and joins them.
 * @param {string} dir
 */
export function buildDmgBackground(dir) {
  const dragon = readFileSync(join(repo, 'mac/App/dragon.png')).toString('base64');
  render(dmgBackground(1, dragon), join(dir, 'background.png'));
  render(dmgBackground(2, dragon), join(dir, 'background@2x.png'));
}

/** The accent's name in its catalog: what the system's own controls wear beside the app's, the same blue. */
export const ACCENT = 'AccentColor';
const accent = [join(repo, 'mac/App/Accent.xcassets'), '--accent-color', ACCENT];

/**
 * The glass icon for macOS 26 and later and the accent, compiled by the tool Xcode uses into an Assets.car. actool
 * writes an .icns beside it, scaled from the large drawing: `buildIcns` after it puts the drawn one in its place.
 * @param {string} dir
 * @param {string} minimum
 */
export function buildGlassIcon(dir, minimum) {
  compile(dir, minimum, [join(repo, 'mac/App/appdyno.icon'), '--app-icon', 'appdyno', ...accent]);
}

/**
 * The accent alone, for the window's app, whose icon is an .icns.
 * @param {string} dir
 * @param {string} minimum
 */
export function buildAccent(dir, minimum) {
  compile(dir, minimum, accent);
}

/**
 * @param {string} dir
 * @param {string} minimum
 * @param {string[]} what
 */
function compile(dir, minimum, what) {
  const made = mkdtempSync(join(tmpdir(), 'appdyno-assets-'));
  const said = sh(
    'xcrun',
    'actool',
    ...what,
    '--compile',
    dir,
    '--platform',
    'macosx',
    '--minimum-deployment-target',
    minimum,
    '--output-partial-info-plist',
    join(made, 'partial.plist'),
    '--errors',
    '--warnings',
  );
  rmSync(made, { recursive: true, force: true });
  if (!existsSync(join(dir, 'Assets.car')) || /error:|warning:/i.test(said))
    throw new Error(`actool refused the catalog: ${said}`);
}

function main() {
  for (const [path, text] of Object.entries(GENERATED)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  }
  const drawn = faces();
  render(iosIcon(120, drawn.face), join(repo, 'ios/Branding/AppIcon60x60@2x.png'));
  render(iosIcon(180, drawn.face), join(repo, 'ios/Branding/AppIcon60x60@3x.png'));
  render(macIcon(256, drawn), join(repo, 'mac/Viewer/tile.png'));
  // the card shows the hub as the README does, from its picture
  const shot = join(mkdtempSync(join(tmpdir(), 'appdyno-shot-')), 'hub.png');
  sh('sips', '-s', 'format', 'png', join(repo, 'docs/images/hub.webp'), '--out', shot);
  render(
    social(readFileSync(shot).toString('base64'), drawn),
    join(repo, 'docs/images/social.png'),
  );
  rmSync(dirname(shot), { recursive: true, force: true });
  const proof = mkdtempSync(join(tmpdir(), 'appdyno-proof-'));
  buildGlassIcon(proof, '14.0');
  buildAccent(proof, '14.0');
  rmSync(proof, { recursive: true, force: true });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
