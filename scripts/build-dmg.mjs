// The disk image of a built app, and its check: scripts/build-app.mjs signs and notarizes what this makes.
// The image's window is dmgbuild's, which uvx runs: uv is in .mise.toml. What the window shows is scripts/dmg-art.mjs's.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { buildDmgBackground } from './build-icons.mjs';
import { dmgSettings } from './dmg-art.mjs';
import { download } from './download.mjs';

/**
 * dmgbuild, which writes the disk image's window as Finder keeps it in a .DS_Store, with no Finder and no AppleScript,
 * and the two packages it needs: pure Python, by the digests PyPI publishes, run by uvx on this Python.
 * @type {[string, string, string][]}
 */
const DMGBUILD = [
  ['dmgbuild', '1.6.7', '37ee5771c377beb3203d9164aae8046ffed8531c06edf9227f5788b3c599b1bf'],
  ['ds_store', '1.3.3', 'b92a371efbf1b4ccce2a04d1ed13fceacc4736c81ba09cf5aefb74c088160a35'],
  ['mac_alias', '2.2.3', '7362b521d2132ef92f606a37abfed5fcd849ceb2f28b6f9743e014b02af92f0d'],
];
const PYTHON = '3.14';

/**
 * @param {string} file
 * @param {...string} args
 */
const sh = (file, ...args) =>
  execFileSync(file, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

/**
 * uvx's words for the pinned dmgbuild, from the wheels alone: nothing else is fetched for it.
 * @param {string} cache where the wheels are kept, and all that uv keeps
 */
async function dmgbuild(cache) {
  // its environments and any Python it downloads stay in this build's cache, off the person's own
  process.env.UV_CACHE_DIR = join(cache, 'uv');
  process.env.UV_PYTHON_INSTALL_DIR = join(cache, 'python');
  const wheels = [];
  for (const [name, release, digest] of DMGBUILD) {
    const wheel = join(cache, `${name}-${release}-py3-none-any.whl`);
    if (!existsSync(wheel)) {
      const url = `https://files.pythonhosted.org/packages/py3/${name.charAt(0)}/${name}/${basename(wheel)}`;
      await download(url, wheel);
    }
    if (createHash('sha256').update(readFileSync(wheel)).digest('hex') !== digest)
      throw new Error(`${wheel} is not the pinned release`);
    wheels.push(wheel);
  }
  const [tool = '', ...needs] = wheels;
  return ['--python', PYTHON, '--no-index', '--from', tool, ...needs.flatMap((w) => ['--with', w])];
}

/**
 * The image as a person and an update meet it, as dmgbuild leaves a failed copy or icon flag unsaid: the app whole at
 * its root, where `update` takes it from, and the window's parts, with the volume's own icon turned on.
 * @param {string} dmg
 * @param {string} name the app's, as it is at the image's root
 */
function checkImage(dmg, name) {
  const image = basename(dmg);
  const mount = mkdtempSync(join(tmpdir(), 'appdyno-dmg-check-'));
  sh(
    'hdiutil',
    'attach',
    '-quiet',
    '-nobrowse',
    '-readonly',
    '-noautoopen',
    '-mountpoint',
    mount,
    dmg,
  );
  try {
    sh('codesign', '--verify', '--deep', '--strict', join(mount, name));
    for (const part of ['.VolumeIcon.icns', '.background.tiff', '.DS_Store', 'Applications'])
      if (!existsSync(join(mount, part))) throw new Error(`${image} has no ${part}`);
    // the folder's Finder flags, two bytes in: kHasCustomIcon, without which Finder shows a plain disk
    const flags = sh('xattr', '-px', 'com.apple.FinderInfo', mount)
      .replace(/\s/g, '')
      .slice(16, 20);
    if ((parseInt(flags, 16) & 0x400) === 0) throw new Error(`${image} has no icon of its own`);
  } finally {
    sh('hdiutil', 'detach', '-quiet', '-force', mount);
    rmSync(mount, { recursive: true, force: true });
  }
}

/**
 * The window a read-only image opens by itself as it is double-clicked: the app, Applications and the way between.
 * Written to `dmg` and checked; not signed.
 * @param {{ app: string; icon: string; dmg: string; cache: string }} of the built app, the volume's icon, the image to
 * write, and the build's cache
 */
export async function buildDiskImage({ app, icon, dmg, cache }) {
  const art = mkdtempSync(join(tmpdir(), 'appdyno-dmg-'));
  buildDmgBackground(art);
  const settings = dmgSettings({ app, icon, background: join(art, 'background.png') });
  // its settings are Python, and these values read the same in JSON
  const file = join(art, 'settings.py');
  writeFileSync(
    file,
    Object.entries(settings)
      .map(([k, v]) => `${k} = ${JSON.stringify(v)}\n`)
      .join(''),
  );
  rmSync(dmg, { force: true });
  const volume = basename(app, '.app');
  sh('uvx', ...(await dmgbuild(cache)), 'dmgbuild', '-s', file, volume, dmg);
  rmSync(art, { recursive: true, force: true });
  checkImage(dmg, basename(app));
}
