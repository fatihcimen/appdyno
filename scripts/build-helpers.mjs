#!/usr/bin/env node
// The Mac's programs of the npm package, built: the window's viewer and the text scanner, each for Apple silicon and
// for Intel in one file, in `agents/mac` of the package, with the sources each is of beside them. A package that
// carries them opens its first window with no compiler and no wait. Run before anything that packs the package:
//   pnpm build && node scripts/build-helpers.mjs [--release]
// It signs as scripts/signing.mjs says. A program alone holds no ticket of Apple's, so with --release they go to Apple
// for a scan that is not waited for here:
//   node scripts/build-helpers.mjs --accepted
// waits for it, and refuses to go on without it. Run before anything is published.
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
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
import {
  CARRIED,
  NATIVE_PARTS,
  nativeBinary,
  nativeId,
  scannerBuild,
  viewerBuild,
} from '@appdyno/core';
import { codesign, identity, MIN_MACOS, notarytool, sh } from './signing.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(repo, '.app-build');
const packaged = join(repo, 'packages/appdyno/agents', NATIVE_PARTS.helpers.packaged);
/** What Apple was sent, until its scan is waited for. */
const SENT = join(out, 'helpers-sent.json');
const ARCHS = ['arm64', 'x86_64'];

/**
 * Each program of the Mac's in one file for both kinds, stripped and not signed, for the oldest macOS a release runs
 * on. Built anew at each call, but for what the same sources and the same compiler made at the last.
 */
export async function builtHelpers() {
  const kept = join(out, 'cache/native');
  // a program is found by its sources alone; the parts it is linked from, by their compiler too
  if (existsSync(kept))
    for (const f of readdirSync(kept))
      if (f !== 'objects') rmSync(join(kept, f), { recursive: true, force: true });
  process.env.APPDYNO_NATIVE_DIR = kept;
  process.env.MACOSX_DEPLOYMENT_TARGET = MIN_MACOS;
  const folder = join(repo, NATIVE_PARTS.helpers.repo);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  /** @type {Record<string, string>} */
  const ids = {};
  for (const build of [viewerBuild(), scannerBuild()]) {
    const flags = [...build.flags, ...ARCHS.flatMap((a) => ['-arch', a])];
    const built = await nativeBinary({ ...build, flags });
    const to = join(folder, build.name);
    copyFileSync(built, to);
    sh('strip', '-x', to);
    ids[build.name] = await nativeId(build);
  }
  writeFileSync(join(folder, CARRIED), `${JSON.stringify(ids, null, 2)}\n`);
  return { folder, names: Object.keys(ids) };
}

/**
 * Whether the viewer starts and ends as its session does it, on each kind of Mac this one can be.
 * @param {string} viewer
 */
function mustStart(viewer) {
  for (const arch of ARCHS) {
    if (spawnSync('arch', [`-${arch}`, '/usr/bin/true']).status !== 0) {
      console.log(`${arch}: not run, as this Mac runs none`);
      continue;
    }
    const r = spawnSync('arch', [`-${arch}`, viewer, '--headless'], { input: '', timeout: 60_000 });
    const said = String(r.stdout).trim();
    if (r.status !== 0 || said !== '{"op":"ready"}')
      throw new Error(`the viewer does not start on ${arch}: ${said} ${String(r.stderr)}`);
    console.log(`${arch}: the viewer starts`);
  }
}

/** Sent to Apple, whose scan takes minutes that the rest of a release has to do anyway. */
function sendAll() {
  const temp = mkdtempSync(join(tmpdir(), 'appdyno-helpers-'));
  try {
    const zip = join(temp, 'helpers.zip');
    sh('ditto', '-c', '-k', packaged, zip);
    /** @type {unknown} */
    const sent = JSON.parse(notarytool('submit', zip, '--output-format', 'json'));
    const { id } = /** @type {{ id: string }} */ (sent);
    writeFileSync(SENT, `${JSON.stringify({ id })}\n`);
    console.log(`sent to Apple: ${id}`);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

/** The package's programs are there, signed as they were, and Apple took them. */
function mustBeAccepted() {
  /** @type {unknown} */
  const ids = JSON.parse(readFileSync(join(packaged, CARRIED), 'utf8'));
  for (const name of Object.keys(/** @type {object} */ (ids)))
    sh('codesign', '--verify', '--strict', join(packaged, name));
  /** @type {unknown} */
  const sent = JSON.parse(readFileSync(SENT, 'utf8'));
  const { id } = /** @type {{ id: string }} */ (sent);
  /** @type {unknown} */
  const scan = JSON.parse(notarytool('wait', id, '--timeout', '60m', '--output-format', 'json'));
  const { status } = /** @type {{ status: string }} */ (scan);
  if (status !== 'Accepted') {
    console.error(notarytool('log', id));
    throw new Error(`Apple's scan of the package's programs ended ${status}`);
  }
  console.log(`accepted by Apple: ${id}`);
}

async function main() {
  if (process.argv.includes('--accepted')) {
    mustBeAccepted();
    return;
  }
  if (!existsSync(dirname(packaged)))
    throw new Error(`${dirname(packaged)} is missing: pnpm build`);
  const { folder, names } = await builtHelpers();
  rmSync(packaged, { recursive: true, force: true });
  mkdirSync(packaged);
  for (const name of names) {
    const to = join(packaged, name);
    copyFileSync(join(folder, name), to);
    chmodSync(to, 0o755);
    codesign(to);
    console.log(
      `${name} ${(statSync(to).size / 1e6).toFixed(1)} MB, ${identity ? 'signed' : 'ad hoc'}`,
    );
  }
  copyFileSync(join(folder, CARRIED), join(packaged, CARRIED));
  mustStart(join(packaged, viewerBuild().name));
  if (process.argv.includes('--release')) sendAll();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
