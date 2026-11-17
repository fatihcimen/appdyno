// How the package's code is bundled. The npm package's entry points share what they have in common in chunks beside
// them in dist, where each finds its files by its own place as an entry does. What a host we do not control loads, the
// desktop extension and the Mac app's command line, is one file: `wholeMain` builds it.
import { chmodSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

export const pkg = join(dirname(fileURLToPath(import.meta.url)), '..');

/** @type {import('esbuild').BuildOptions} */
export const options = {
  absWorkingDir: pkg,
  // not tsconfig.json: its paths lead to the sources, and what was type-checked is each package's dist
  tsconfig: 'tsconfig.build.json',
  platform: 'node',
  format: 'esm',
  target: 'node22',
  bundle: true,
  logLevel: 'warning',
  // the CJS code inside (ajv) requires Node's modules
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module';\nconst require = __createRequire(import.meta.url);",
  },
};

/**
 * The command line with all it runs in one file, at `outfile`: it goes where the package's `dist/main.js` is, as it
 * finds the package's other files from there.
 * @param {string} outfile
 */
export async function wholeMain(outfile) {
  await build({ ...options, entryPoints: ['src/main.ts'], outfile });
  chmodSync(outfile, 0o755);
}
