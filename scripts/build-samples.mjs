#!/usr/bin/env node
// The sample shop `appdyno demo` installs, as a release attaches it: android/shop's .apk, and docs/examples/shop built
// for a simulator, its .app zipped. Both land in `.app-build`, with `samples.json`, which names each with its sha256,
// and in the package, which carries all three. The Mac app leaves the simulator's out, and fetches it by that sha256.
// Run before anything that packs the package:
//   pnpm build && node scripts/build-samples.mjs
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NATIVE_PARTS, SAMPLES } from '@appdyno/core';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const agents = join(repo, 'packages/appdyno/agents');
if (!existsSync(agents)) throw new Error(`${agents} is missing: pnpm build`);
const out = join(repo, NATIVE_PARTS.samples.repo);
mkdirSync(out, { recursive: true });
/** @type {unknown} */
const manifest = JSON.parse(readFileSync(join(repo, 'packages/appdyno/package.json'), 'utf8'));
const { version } = /** @type {{ version: string }} */ (manifest);

const android = 'appdyno-shop.apk';
const simulator = 'appdyno-shop-simulator.zip';

execFileSync(
  join(repo, 'scripts/gradle.sh'),
  [join(out, 'gradle-shop.log'), '--quiet', ':shop:assembleDebug'],
  { cwd: repo, stdio: 'inherit' },
);
copyFileSync(join(repo, 'android/shop/build/outputs/apk/debug/shop-debug.apk'), join(out, android));

const derived = mkdtempSync(join(tmpdir(), 'appdyno-shop-'));
try {
  execFileSync(
    'xcodebuild',
    [
      'build',
      '-quiet',
      '-project',
      join(repo, 'docs/examples/shop/Shop.xcodeproj'),
      '-scheme',
      'Shop',
      // for either kind of Mac: the second is 70 KB of the zip
      '-destination',
      'generic/platform=iOS Simulator',
      '-derivedDataPath',
      derived,
      // the app's own code in the app's own file, as a crash report then names it, and none of Xcode's previews
      'ENABLE_DEBUG_DYLIB=NO',
    ],
    { stdio: 'inherit' },
  );
  rmSync(join(out, simulator), { force: true });
  execFileSync('zip', ['-qryX9', join(out, simulator), 'Shop.app'], {
    cwd: join(derived, 'Build/Products/Debug-iphonesimulator'),
  });
} finally {
  rmSync(derived, { recursive: true, force: true });
}

/** @param {string} file */
const named = (file) => {
  const data = readFileSync(join(out, file));
  const sha256 = createHash('sha256').update(data).digest('hex');
  console.log(`${file} ${(data.length / 1e3).toFixed(0)} KB\nsha256 ${sha256}`);
  return { version, file, sha256, bytes: data.length };
};
const samples = { android: named(android), simulator: named(simulator) };
writeFileSync(join(out, SAMPLES), `${JSON.stringify(samples, null, 2)}\n`);
const packaged = join(agents, NATIVE_PARTS.samples.packaged);
rmSync(packaged, { recursive: true, force: true });
for (const file of [SAMPLES, android, simulator]) cpSync(join(out, file), join(packaged, file));
