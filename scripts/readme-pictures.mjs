#!/usr/bin/env node
// Takes the Mac app's pictures again, from the app as it is, for a release: none of them is of a window on a screen.
//   pnpm build && node scripts/readme-pictures.mjs <folder> [step…]
//
// The steps, in this order where none is named:
//   build     the iOS runner and fixture (ios/.derived) and the shop example (<folder>/shop-build)
//   device    an iPhone 17 Pro simulator of its own, named "iPhone 17 Pro" as the hub's sidebar shows it, booted with
//             no window, its clock at 9:41, the fixture and the shop installed; its id kept in <folder>/udid
//   hub       device-tests/readme-pictures.test.ts in English and Turkish: an AI client's checkout has crashed the
//             shop in the hub, which shows the screen at the tap that did it (docs/images/hub.webp). Take the second
//             language 5 minutes after the first, or its window lists that one's crash too
//   windows   the same: a device's own window, light with the fixture's push on the home screen (window.webp), dark
//             with the push filled in its Send panel (window-push.webp)
//   checkout  the same: the shop's checkout to its crash, filmed in the hub (docs/images/checkout.webp)
//   app       the same of a real app, Wikipedia's, on the emulator APPDYNO_PICTURES_EMULATOR names, by its serial, from
//             the package APPDYNO_PICTURES_APK names, installed anew (docs/images/wikipedia.webp): only where both are
//             given
//   cut       each picture cut into docs/images, each film made with a strip of its calls drawn under it
//   site      the site's pictures of the Network window (site/src/components/mac/pictures.ts), from the viewer's own
//             sweep: from APPDYNO_SWEEP_LOOK where it names one already made, else made into <folder>/sweep
//   social    the repository's card and the site's share cards, drawn from the new hub picture
//   delete    the simulator the device step made in this same run, by the id simctl gave it: one an earlier run made
//             is kept, and its id said
// Each step that starts a device or builds goes through the Mac's heavy slot where there is one. A picture taken over
// a 1-minute load of 8 is taken again; the load each was taken at is in its JSON. What changes then is read by eye: the
// READMEs' alt text, the site's words for the hub and the shop's calls (site/src/shop.ts, which the cut step prints),
// and the dates in pictures.ts.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render } from './build-icons.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const [folder = '', ...asked] = process.argv.slice(2);
const STEPS = [
  'build',
  'device',
  'hub',
  'windows',
  'checkout',
  'app',
  'cut',
  'site',
  'social',
  'delete',
];
if (!folder || asked.some((s) => !STEPS.includes(s))) {
  console.error(`usage: readme-pictures.mjs <folder> [${STEPS.join('|')}…]`);
  process.exit(2);
}
const steps = asked.length ? asked : STEPS;
mkdirSync(folder, { recursive: true });
/** The languages taken, all by default: APPDYNO_PICTURES_LANGS takes one again alone. */
const LANGS = (process.env.APPDYNO_PICTURES_LANGS ?? 'en,tr').split(',');
const NAME = 'iPhone 17 Pro';
const TYPE = 'com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro';
const RUNTIME = 'com.apple.CoreSimulator.SimRuntime.iOS-27-2';
const FIXTURE = join(repo, 'ios/.derived/Build/Products/Debug-iphonesimulator/Fixture.app');
const SHOP = join(folder, 'shop-build/Build/Products/Debug-iphonesimulator/Shop.app');
const images = join(repo, 'docs/images');

/**
 * @param {string} command
 * @param {string[]} args
 * @param {object} [o]
 * @param {string} [o.cwd]
 * @param {Record<string, string>} [o.env]
 */
const run = (command, args, o = {}) =>
  execFileSync(command, args, {
    cwd: o.cwd ?? repo,
    env: { ...process.env, ...o.env },
    stdio: ['ignore', 'pipe', 'inherit'],
    encoding: 'utf8',
  });
const udidFile = join(folder, 'udid');
const udid = () => readFileSync(udidFile, 'utf8').trim();

/** @param {string} name @param {string} lang */
const ofLang = (name, lang) => (lang === 'en' ? `${name}.webp` : `${name}.${lang}.webp`);

/** The device suite's file, on our simulator, for `part` in `lang`. @param {string} part @param {string} lang */
function suite(part, lang) {
  execFileSync(
    'pnpm',
    [
      'exec',
      'vitest',
      'run',
      '--config',
      'vitest.device.config.ts',
      'device-tests/readme-pictures.test.ts',
    ],
    {
      cwd: repo,
      stdio: 'inherit',
      env: {
        ...process.env,
        APPDYNO_PICTURES: folder,
        APPDYNO_PICTURES_SIM: udid(),
        APPDYNO_PICTURES_PART: part,
        APPDYNO_HUB_LANGUAGE: lang,
      },
    },
  );
}

function realApp() {
  const { APPDYNO_PICTURES_EMULATOR: serial = '', APPDYNO_PICTURES_APK: apk = '' } = process.env;
  if (!serial || !apk) {
    console.log('no emulator and package named: its film stays as it is');
    return;
  }
  const adb = (/** @type {string[]} */ ...args) => run('adb', ['-s', serial, ...args]);
  // not there where it was never installed, which says so and is no fault
  spawnSync('adb', ['-s', serial, 'uninstall', 'org.wikipedia'], { stdio: 'ignore' });
  adb('install', apk);
  // the clock and the signs of every picture here
  const demo = (/** @type {string[]} */ ...extras) =>
    adb('shell', 'am', 'broadcast', '-a', 'com.android.systemui.demo', '-e', 'command', ...extras);
  adb('shell', 'settings', 'put', 'global', 'sysui_demo_allowed', '1');
  demo('enter');
  demo('clock', '-e', 'hhmm', '0941');
  demo('network', '-e', 'wifi', 'show', '-e', 'level', '4', '-e', 'fully', 'true');
  demo('battery', '-e', 'level', '100', '-e', 'plugged', 'false');
  demo('notifications', '-e', 'visible', 'false');
  suite('app', 'en');
}

function build() {
  run(
    'xcodebuild',
    [
      ...['build-for-testing', '-project', 'Appdyno.xcodeproj', '-scheme', 'Runner'],
      ...[
        '-destination',
        'generic/platform=iOS Simulator',
        '-derivedDataPath',
        '.derived',
        '-quiet',
      ],
    ],
    { cwd: join(repo, 'ios') },
  );
  run('xcodebuild', [
    ...[
      '-project',
      'docs/examples/shop/Shop.xcodeproj',
      '-scheme',
      'Shop',
      '-sdk',
      'iphonesimulator',
    ],
    ...['-derivedDataPath', join(folder, 'shop-build'), '-quiet', 'build'],
  ]);
}

/** The simulator this run made: the one alone its delete step deletes. */
let made = '';

function device() {
  if (!existsSync(udidFile)) {
    made = run('xcrun', ['simctl', 'create', NAME, TYPE, RUNTIME]).trim();
    writeFileSync(udidFile, made);
  }
  const id = udid();
  const state = run('xcrun', ['simctl', 'list', 'devices', id]);
  if (!state.includes('(Booted)')) run('xcrun', ['simctl', 'boot', id]);
  run('xcrun', ['simctl', 'bootstatus', id, '-b']);
  run('xcrun', [
    ...['simctl', 'status_bar', id, 'override', '--time', '9:41', '--dataNetwork', 'wifi'],
    ...[
      '--wifiMode',
      'active',
      '--wifiBars',
      '3',
      '--cellularMode',
      'active',
      '--cellularBars',
      '4',
    ],
    ...['--batteryState', 'charged', '--batteryLevel', '100'],
  ]);
  run('xcrun', ['simctl', 'ui', id, 'appearance', 'light']);
  for (const app of [FIXTURE, SHOP]) run('xcrun', ['simctl', 'install', id, app]);
  console.log(`${NAME}: ${id}`);
}

/**
 * A PNG at half its size, as the README shows a window: its pictures are taken at twice their size.
 * @param {string} png
 * @param {string} webp
 * @param {number} width
 */
const halved = (png, webp, width) =>
  run('cwebp', ['-quiet', '-q', '80', '-resize', String(width), '0', png, '-o', webp]);

/** @param {string} png */
const sizeOf = (png) => {
  const said = run('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', png]);
  const [w = 0, h = 0] = [...said.matchAll(/pixel\w+: (\d+)/g)].map((m) => Number(m[1]));
  return { w, h };
};
/** @param {string} png */
const inline = (png) => `data:image/png;base64,${readFileSync(png).toString('base64')}`;

/**
 * The window and its Send panel as they stand, the panel beside the window's right edge by its gap, tops level.
 * @param {string} lang
 */
function windowAndPanel(lang) {
  const window = join(folder, `window-push-${lang}.png`);
  const panel = join(folder, `window-push-${lang}-send.png`);
  const [a, b] = [sizeOf(window), sizeOf(panel)];
  // SendPanel.m's kGap, 8 pt, at twice the size
  const gap = 16;
  const [w, h] = [a.w + gap + b.w, Math.max(a.h, b.h)];
  const both = join(folder, `window-push-${lang}-both.png`);
  render(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
      `<image x="0" y="0" width="${a.w}" height="${a.h}" href="${inline(window)}"/>` +
      `<image x="${a.w + gap}" y="0" width="${b.w}" height="${b.h}" href="${inline(panel)}"/></svg>\n`,
    both,
  );
  halved(both, join(images, ofLang('window-push', lang)), Math.round(w / 2));
}

/** @typedef {{ name: string, args: Record<string, unknown>, at: number, ms: number, error: boolean, text: string }} Called */

/** @param {string} s */
const esc = (s) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
/** What a refusal said, short enough for its line: its first clause, and the log line that says why. @param {Called} c */
const said = (c) => {
  const lines = c.text.split('\n');
  const fatal = lines.find((l) => l.includes('Fatal error'));
  // the tap's own words are the line above it
  // and the crash report's file, on the Mac that took the picture, is of no use to who sees it, and takes the line's end
  const first = ((lines[0] ?? '').split(',')[0] ?? '')
    .replace(/tapped @\S+ "[^"]*"; /, '')
    .replace(/ \(\/[^)]*\)/, '');
  return fatal ? `${first} · ${fatal.replace(/^.*Fatal error/, 'Fatal error')}` : first;
};

const STRIP = { w: 1240, h: 150, lines: 5, size: 17, line: 24.5, left: 26, bottom: 18 };
/** Menlo's advance at the strip's size: the time stands at the right edge by its length. */
const ADVANCE = STRIP.size * 0.602;

/**
 * The strip drawn under the film at a moment: each call as it started, its time once it came back, and what a refusal said.
 * @param {Called[]} calls
 * @param {number} at
 */
function strip(calls, at) {
  /** @type {{ left: string, args?: string, right?: string, tone: string, rightTone?: string }[]} */
  const rows = calls
    .filter((c) => c.at <= at)
    .flatMap((c) => {
      const back = c.at + c.ms <= at;
      const args = Object.keys(c.args).length ? JSON.stringify(c.args) : '';
      const time = back ? `${c.ms.toLocaleString('en-US')} ms` : '...';
      const tone = back ? (c.error ? '#FF7FD0' : '#5FD0F7') : '#FF7FD0';
      return [
        { left: c.name, args, right: time, tone: '#7EA2FF', rightTone: tone },
        ...(back && c.error ? [{ left: `  ${said(c)}`, tone: '#FF7FD0' }] : []),
      ];
    })
    .slice(-STRIP.lines);
  const y0 = STRIP.h - STRIP.bottom - (rows.length - 1) * STRIP.line;
  const font = `font-family="Menlo, monospace" font-size="${STRIP.size}"`;
  return rows
    .map((r, i) => {
      const y = (y0 + i * STRIP.line).toFixed(1);
      const name = `<text x="${STRIP.left}" y="${y}" ${font} fill="${r.tone}">${esc(r.left)}</text>`;
      const after = (STRIP.left + (r.left.length + 1) * ADVANCE).toFixed(1);
      const args = r.args
        ? `<text x="${after}" y="${y}" ${font} fill="#B9C3EA">${esc(r.args)}</text>`
        : '';
      const end = r.right ? (STRIP.w - STRIP.left - r.right.length * ADVANCE).toFixed(1) : '';
      const right = r.right
        ? `<text x="${end}" y="${y}" ${font} fill="${r.rightTone ?? ''}">${esc(r.right)}</text>`
        : '';
      return name + args + right;
    })
    .join('');
}

/**
 * The hub's frames over a strip drawn of the calls really made, on the clock they were made on, into one animated file.
 * @param {string} name
 * @param {string} webp
 */
function film(name, webp) {
  const dir = join(folder, name);
  /** @type {unknown} */
  const read = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8'));
  const { frames, calls } =
    /** @type {{ frames: { file: string, at: number }[], calls: Called[] }} */ (read);
  const out = join(dir, 'composed');
  mkdirSync(out, { recursive: true });
  const [hubW, hubH] = [1240, 820];
  const args = ['-loop', '0', '-lossy', '-q', '80', '-m', '4'];
  frames.forEach((f, i) => {
    const small = join(out, `hub${String(i).padStart(5, '0')}.png`);
    run('sips', ['-Z', String(hubW), f.file, '--out', small]);
    const h = hubH + STRIP.h;
    const png = join(out, `c${String(i).padStart(5, '0')}.png`);
    render(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${hubW}" height="${h}" viewBox="0 0 ${hubW} ${h}">` +
        `<rect width="${hubW}" height="${h}" fill="#0A0E2E"/>` +
        `<image x="0" y="0" width="${hubW}" height="${hubH}" href="${inline(small)}"/>` +
        `<g transform="translate(0 ${hubH})">${strip(calls, f.at)}</g></svg>\n`,
      png,
    );
    // its time on screen is the time to the next; the last stands a moment longer
    const next = frames[i + 1];
    args.push('-d', String(next ? next.at - f.at : 1_500), png);
  });
  run('img2webp', [...args, '-o', join(images, webp)]);
  const recorded = calls.map((c) => ({
    tool: c.name,
    args: Object.keys(c.args).length ? JSON.stringify(c.args) : '',
    ms: c.ms,
  }));
  const died = calls.find((c) => c.error);
  console.log(
    name === 'checkout' ? 'site/src/shop.ts RECORDED:' : `${name}:`,
    JSON.stringify({ calls: recorded, died: died && said(died) }, null, 2),
  );
}

/** What was taken, each into its place: a step taken again alone is cut again alone. */
function cut() {
  const taken = (name = '') => existsSync(join(folder, name));
  for (const lang of LANGS) {
    if (taken(`hub-${lang}.png`))
      halved(join(folder, `hub-${lang}.png`), join(images, ofLang('hub', lang)), 1240);
    const window = join(folder, `window-${lang}.png`);
    if (taken(`window-${lang}.png`))
      halved(window, join(images, ofLang('window', lang)), sizeOf(window).w / 2);
    if (taken(`window-push-${lang}-send.png`)) windowAndPanel(lang);
  }
  if (taken('checkout/run.json')) film('checkout', 'checkout.webp');
  if (taken('app/run.json')) film('app', 'wikipedia.webp');
}

/** Each of pictures.ts's, cut from the sweep's picture of its surface as `crop` says. */
function site() {
  const sweep = process.env.APPDYNO_SWEEP_LOOK ?? join(folder, 'sweep');
  if (!process.env.APPDYNO_SWEEP_LOOK) {
    const binary = run('node', [
      '-e',
      "import('./packages/core/dist/index.js').then(async (m) => console.log(await m.viewerTestBinary()))",
    ]).trim();
    mkdirSync(sweep, { recursive: true });
    const tested = spawnSync(binary, ['--selftest', join(repo, 'mac/Viewer/fixtures')], {
      env: { ...process.env, APPDYNO_SWEEP_LOOK: sweep },
      stdio: ['ignore', 'pipe', 'inherit'],
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
    });
    if (tested.status !== 0) {
      // the whole self test runs before the sweep: what fails in it is said, not its thousands of lines
      const lines = tested.stdout.trim().split('\n');
      const failed = lines.filter((l) => l.includes('"ok":false'));
      throw new Error(
        `the viewer's self test failed, its pictures are in ${sweep}:\n${(failed.length ? failed : lines.slice(-5)).join('\n')}`,
      );
    }
  }
  const source = readFileSync(join(repo, 'site/src/components/mac/pictures.ts'), 'utf8');
  const kept = readdirSync(sweep);
  for (const [, key, surface, crop] of source.matchAll(
    /(\w+): \{\s+surface: '([^']+)',\s+taken: '[^']+',\s+crop: (\d+),/g,
  ))
    for (const lang of LANGS) {
      const file = `${String(surface).replace(': ', '-').replaceAll(' ', '-')}-${lang}-dark-1240.png`;
      if (!kept.includes(file)) throw new Error(`the sweep has no ${file}`);
      run('cwebp', [
        ...['-quiet', '-q', '80', '-crop', '0', '0', '2480', String(crop), join(sweep, file)],
        ...['-o', join(repo, `site/src/assets/mac/network-${String(key)}.${lang}.webp`)],
      ]);
    }
}

function social() {
  run('node', ['scripts/build-icons.mjs']);
  // the cards are pictures of the built site's own page
  run('pnpm', ['--filter', '@appdyno/site', 'build']);
  run('pnpm', ['--filter', '@appdyno/site', 'share']);
}

function remove() {
  if (!made || made !== udid()) {
    console.log(`kept ${udid()}: an earlier run made it, not this one`);
    return;
  }
  // shut down already, where a step ended so
  const booted = run('xcrun', ['simctl', 'list', 'devices', 'booted']).includes(made);
  if (booted) run('xcrun', ['simctl', 'shutdown', made]);
  run('xcrun', ['simctl', 'delete', made]);
  unlinkSync(udidFile);
  console.log(`deleted ${made}`);
}

/** @type {Record<string, () => void>} */
const DO = {
  build,
  device,
  hub: () => LANGS.forEach((lang) => suite('hub', lang)),
  windows: () => LANGS.forEach((lang) => suite('windows', lang)),
  checkout: () => suite('checkout', 'en'),
  app: realApp,
  cut,
  site,
  social,
  delete: remove,
};
for (const step of steps) {
  console.log(`== ${step}`);
  DO[step]?.();
}
