#!/usr/bin/env node
// Appdyno.app and its disk image, from what `pnpm build` made. Everything lands in `.app-build`:
//   pnpm build && node scripts/build-app.mjs [--release]
// The disk image is scripts/build-dmg.mjs's, by dmgbuild, which uvx runs: uv is in .mise.toml.
//
// It signs and notarizes as scripts/signing.mjs says: with no identity ad hoc, and a person has to open it by hand once.
//   APPDYNO_UPDATE_KEY        an Ed25519 private key, PEM: writes the signed appcast, and puts its public half in the app
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDiskImage } from './build-dmg.mjs';
import { ACCENT, buildAccent, buildGlassIcon, buildIcns, buildMenuGlyph } from './build-icons.mjs';
import { download } from './download.mjs';
import { infoPlist } from './info-plist.mjs';
import { codesign, identity, MIN_MACOS, notary, notarytool, sh } from './signing.mjs';
import { wholeMain } from '../packages/appdyno/scripts/bundling.mjs';

/** The runtime, as nodejs.org publishes its digest: the long-term release in active support, which asks no newer macOS. */
const NODE = {
  version: 'v26.15.1',
  sha256: '6c0bb15defe2f5ce840456c1fbb47a9e53a5783ae6a6da0014b73bb81f0d2d20',
};
const NAME = 'Appdyno';
const WINDOW = 'Appdyno Window';
/** The icon's name in its catalog, as actool compiles mac/App/appdyno.icon: a bundle looks it up by exact case. */
const ICON = 'appdyno';

const { APPDYNO_UPDATE_KEY: updateKey } = process.env;

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = join(repo, 'packages/appdyno');
const out = join(repo, '.app-build');
const app = join(out, `${NAME}.app`);
const contents = join(app, 'Contents');
const macos = join(contents, 'MacOS');
const resources = join(contents, 'Resources');
const helper = join(contents, 'Helpers', `${WINDOW}.app`);
const helpers = join(helper, 'Contents/MacOS');
const traceProcessor = join(helpers, 'trace_processor_shell');

if (!['agent.apk', 'netprobe.dex'].every((f) => existsSync(join(pkg, 'agents/android', f))))
  throw new Error(
    'no Android agent or network probe: run ./gradlew :agent:assembleDebug :netprobe:assembleRelease in android/, then pnpm build',
  );

/** @type {unknown} */
const parsed = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8'));
const manifest =
  /** @type {{ name: string; version: string; type: string; repository: { url: string } }} */ (
    parsed
  );
const { version } = manifest;
const repository = manifest.repository.url.replace(/^git\+/, '').replace(/\.git$/, '');
const image = `${NAME}-${version}-arm64.dmg`;

/** @param {string} file */
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
/** @param {number} bytes */
const mb = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;

/**
 * @param {string} path
 * @returns {number}
 */
function sizeOf(path) {
  if (!statSync(path, { throwIfNoEntry: false })?.isDirectory()) return statSync(path).size;
  return readdirSync(path).reduce((sum, f) => sum + sizeOf(join(path, f)), 0);
}

/** The pinned runtime, stripped: its symbols are a fifth of it, and nothing here reads them. */
async function runtime() {
  const name = `node-${NODE.version}-darwin-arm64`;
  const archive = join(out, 'cache', `${name}.tar.xz`);
  if (!existsSync(archive)) {
    mkdirSync(dirname(archive), { recursive: true });
    const url = `https://nodejs.org/dist/${NODE.version}/${name}.tar.xz`;
    await download(url, archive);
  }
  if (sha256(archive) !== NODE.sha256) throw new Error(`${archive} is not the pinned runtime`);
  const unpacked = mkdtempSync(join(tmpdir(), 'appdyno-node-'));
  sh('tar', '-xJf', archive, '-C', unpacked, `${name}/bin/node`, `${name}/LICENSE`);
  copyFileSync(join(unpacked, name, 'bin/node'), join(macos, 'node'));
  copyFileSync(join(unpacked, name, 'LICENSE'), join(resources, 'licenses/node.txt'));
  rmSync(unpacked, { recursive: true, force: true });
  sh('strip', '-x', join(macos, 'node'));
}

/** The helpers, as the npm package has them, for the one kind of Mac this app is for. */
async function helperBinaries() {
  const { builtHelpers } = await import('./build-helpers.mjs');
  const { folder, names } = await builtHelpers();
  for (const f of names) sh('lipo', join(folder, f), '-thin', 'arm64', '-output', join(helpers, f));
}

/**
 * Perfetto's trace processor, which Android's traces are read with, by the pin and digest a download of it is held to,
 * and its license. Beside the helpers, where the app's appdyno looks first; Perfetto's release has no NOTICE.
 */
async function traceProcessorBinary() {
  const { PERFETTO } = await import('@appdyno/driver-android');
  const asset = PERFETTO.assets['darwin-arm64'];
  if (!asset) throw new Error('no pinned Perfetto build for darwin-arm64');
  const folder = asset.name.replace(/\.zip$/, '');
  const archive = join(out, 'cache', `perfetto-${PERFETTO.version}-${asset.name}`);
  if (!existsSync(archive)) {
    mkdirSync(dirname(archive), { recursive: true });
    const url = `https://github.com/google/perfetto/releases/download/${PERFETTO.version}/${asset.name}`;
    await download(url, archive);
  }
  if (sha256(archive) !== asset.sha256) throw new Error(`${archive} is not the pinned release`);
  const unpacked = mkdtempSync(join(tmpdir(), 'appdyno-perfetto-'));
  sh(
    'unzip',
    '-q',
    archive,
    `${folder}/trace_processor_shell`,
    `${folder}/LICENSE`,
    '-d',
    unpacked,
  );
  copyFileSync(join(unpacked, folder, 'trace_processor_shell'), traceProcessor);
  chmodSync(traceProcessor, 0o755);
  copyFileSync(join(unpacked, folder, 'LICENSE'), join(resources, 'licenses/perfetto.txt'));
  rmSync(unpacked, { recursive: true, force: true });
}

/** The app's icon, accent and menu glyph, and the same icon and accent for the helper, whose windows a person sees. */
function icon() {
  buildGlassIcon(resources, MIN_MACOS);
  buildIcns(join(resources, `${ICON}.icns`));
  buildMenuGlyph(resources);
  mkdirSync(join(helper, 'Contents/Resources'), { recursive: true });
  buildAccent(join(helper, 'Contents/Resources'), MIN_MACOS);
  copyFileSync(join(resources, `${ICON}.icns`), join(helper, 'Contents/Resources', `${ICON}.icns`));
}

/**
 * What runs a package: its command line built whole in one file, as the app loads it, and nothing of its types or its
 * library, which no Mac app reads.
 */
async function thePackage() {
  const to = join(resources, 'app');
  /** @param {string} f */
  const needed = (f) =>
    !f.endsWith('.d.ts') && !f.endsWith('dist/types') && !/\/dist\/[^/]+\.js$/.test(f);
  cpSync(join(pkg, 'dist'), join(to, 'dist'), { recursive: true, filter: needed });
  await wholeMain(join(to, 'dist/main.js'));
  const { NATIVE_PARTS } = await import('@appdyno/core');
  const agents = join(pkg, 'agents');
  // but the package's helpers, as the app has its own, and the sample app for a simulator: Apple's scan unpacks what an
  // app holds and asks a Developer ID signature of each program, so that one is fetched from the release, by its hash
  const left = [
    join(agents, NATIVE_PARTS.helpers.packaged),
    join(agents, NATIVE_PARTS.samples.packaged, 'appdyno-shop-simulator.zip'),
  ];
  cpSync(agents, join(to, 'agents'), { recursive: true, filter: (f) => !left.includes(f) });
  const { name, type } = manifest;
  const kept = { name, version, type, repository: manifest.repository };
  writeFileSync(join(to, 'package.json'), `${JSON.stringify(kept, null, 2)}\n`);
  if (updateKey) {
    const key = createPublicKey(createPrivateKey(updateKey));
    writeFileSync(join(to, 'update-key.pem'), key.export({ type: 'spki', format: 'pem' }));
  }
}

function assemble() {
  rmSync(app, { recursive: true, force: true });
  for (const d of [macos, helpers, join(resources, 'bin'), join(resources, 'no-tools')])
    mkdirSync(d, { recursive: true });
  mkdirSync(join(resources, 'licenses'));
  const about = { name: NAME, version, icon: ICON, minMacos: MIN_MACOS, accent: ACCENT };
  infoPlist(contents, { ...about, identifier: 'dev.appdyno.app', executable: NAME });
  const window = { identifier: 'dev.appdyno.window', executable: 'appdyno-viewer', folder: WINDOW };
  infoPlist(join(helper, 'Contents'), { ...about, ...window });
  copyFileSync(join(repo, 'THIRD_PARTY_NOTICES'), join(resources, 'licenses/third-party.txt'));
  copyFileSync(join(repo, 'mac/App/appdyno'), join(resources, 'bin/appdyno'));
  for (const tool of ['xcrun', 'xcodebuild']) {
    copyFileSync(join(repo, 'mac/App/no-tool'), join(resources, 'no-tools', tool));
    chmodSync(join(resources, 'no-tools', tool), 0o755);
  }
  const sdk = `-mmacosx-version-min=${MIN_MACOS}`;
  const menu = join(macos, NAME);
  // the menu says the window's words, and puts what a look for a release found as the window does
  const viewer = join(repo, 'mac/Viewer');
  const own = readdirSync(join(repo, 'mac/App')).filter((f) => f.endsWith('.m'));
  const shared = readdirSync(viewer)
    .filter((f) => /^(Words\w*|Updates|Defaults)\.m$/.test(f))
    .map((f) => join(viewer, f));
  sh(
    'xcrun',
    'clang',
    '-fobjc-arc',
    '-O2',
    sdk,
    '-framework',
    'AppKit',
    '-o',
    menu,
    ...own.map((f) => join(repo, 'mac/App', f)),
    ...shared,
  );
  sh('strip', '-x', menu);
}

/** From the inside out, as each signature covers what is in it. */
function signAll() {
  const jit = ['--entitlements', join(repo, 'mac/App/entitlements.plist')];
  for (const f of readdirSync(helpers)) if (f !== 'appdyno-viewer') codesign(join(helpers, f));
  codesign(join(helpers, 'appdyno-viewer'));
  codesign(helper);
  codesign(join(macos, 'node'), ...jit);
  codesign(app);
  sh('codesign', '--verify', '--deep', '--strict', app);
}

/**
 * Apple's scan and its ticket, stapled on, so that a Mac with no network opens it too.
 * @param {string} path
 */
function notarize(path, upload = path) {
  // its submission id and verdict, which a stapler that fails after it does not say
  process.stdout.write(notarytool('submit', upload, '--wait'));
  sh('xcrun', 'stapler', 'staple', path);
  sh('xcrun', 'stapler', 'validate', path);
}

/** The app's own ticket, as a person drags it out of the disk image and leaves that behind. */
function notarizeApp() {
  const zip = join(out, `${NAME}.zip`);
  sh('ditto', '-c', '-k', '--keepParent', app, zip);
  notarize(app, zip);
  rmSync(zip);
  sh('spctl', '--assess', '--type', 'execute', app);
}

/** The disk image, signed and notarized as the app in it is. */
async function diskImage() {
  const dmg = join(out, image);
  const icon = join(resources, `${ICON}.icns`);
  await buildDiskImage({ app, icon, dmg, cache: join(out, 'cache') });
  if (identity) sh('codesign', '--sign', identity, '--timestamp', dmg);
  if (notary) notarize(dmg);
  return dmg;
}

/**
 * What a release says of itself, signed: the only thing an app believes before it downloads.
 * @param {string} dmg
 * @param {string} key
 */
function appcast(dmg, key) {
  const url = `${repository}/releases/download/v${version}/${image}`;
  const cast = { version, url, sha256: sha256(dmg), size: statSync(dmg).size };
  const text = `${JSON.stringify(cast, null, 2)}\n`;
  writeFileSync(join(out, 'appcast.json'), text);
  const signature = sign(null, Buffer.from(text), createPrivateKey(key));
  writeFileSync(join(out, 'appcast.json.sig'), `${signature.toString('base64')}\n`);
}

/** @param {string} dmg */
function cask(dmg) {
  const text = readFileSync(join(repo, 'mac/App/appdyno.rb'), 'utf8')
    .replaceAll('@VERSION@', version)
    .replaceAll('@SHA256@', sha256(dmg))
    .replaceAll('@REPOSITORY@', repository);
  writeFileSync(join(out, 'appdyno.rb'), text);
}

mkdirSync(out, { recursive: true });
// a build with no key has no appcast, and must not leave one of an earlier build
for (const file of ['appcast.json', 'appcast.json.sig']) rmSync(join(out, file), { force: true });
assemble();
await runtime();
await helperBinaries();
await traceProcessorBinary();
icon();
await thePackage();
signAll();
if (notary) notarizeApp();
const dmg = await diskImage();
if (updateKey) appcast(dmg, updateKey);
cask(dmg);

/** @type {[string, number][]} */
const parts = [
  ['Node runtime', sizeOf(join(macos, 'node'))],
  ['viewer and scanner', sizeOf(helpers) - sizeOf(traceProcessor)],
  ['trace processor', sizeOf(traceProcessor)],
  ['menu bar item', sizeOf(join(macos, NAME))],
  ['the package', sizeOf(join(resources, 'app'))],
];
for (const [what, bytes] of parts) console.log(`${what.padEnd(20)}${mb(bytes)}`);
console.log(`${'the app'.padEnd(20)}${mb(sizeOf(app))}`);
const signed = notary ? 'signed and notarized' : identity ? 'signed, NOT notarized' : 'ad hoc';
console.log(`${image.padEnd(32)}${mb(statSync(dmg).size)}, ${signed}`);
