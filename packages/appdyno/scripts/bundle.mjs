// The one package: the workspace and every dependency inlined in dist (installing it needs no registry), its entry
// points sharing their code in chunks there, the workspace's types beside them, and the agents the driver packages made.
import {
  chmodSync,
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
import { basename, join } from 'node:path';
import { NATIVE_PARTS, VIEWER_TEST_FILES } from '@appdyno/core';
import { DEFAULT_POLICY, opsFor, RunRecord, ServerContext } from '@appdyno/ops';
import { build } from 'esbuild';
import { options, pkg } from './bundling.mjs';
import { bundledPackages, inlinedPackages, noticesFor } from './notices.mjs';
import { publishedReadme } from './published-readme.mjs';
import { install, notKept, WAS } from './additive.mjs';
import { checkAsStranger, EXAMPLES } from './stranger.mjs';
import { outputType, toolsInterface } from './tool-types.mjs';

const dist = join(pkg, 'dist');

const main = await build({
  ...options,
  outdir: 'dist',
  entryPoints: ['src/appdyno.ts', 'src/main.ts', 'src/index.ts', 'src/device.ts'],
  // once in the package, not once in each: in chunks beside them, so a file found by its own place is found from any
  splitting: true,
  metafile: true,
});
// what a process holds is counted in one place: two copies, one by entry, would each count their own holders
const counting = readdirSync(dist).filter(
  (f) => f.endsWith('.js') && readFileSync(join(dist, f), 'utf8').includes(' is held by pid '),
);
if (counting.length !== 1)
  throw new Error(`the claims are in ${counting.join(', ')}, not in one file`);
// their own files, found at run time: what a build with this folder gone simply does not have
const metafiles = [main.metafile];
const stream = '../driver-apple/src/phone-stream';
if (existsSync(stream)) {
  const worker = await build({
    ...options,
    outdir: 'dist',
    entryPoints: ['index', 'worker'].map((f) => ({
      in: `${stream}/${f}.ts`,
      out: `phone-stream/${f}`,
    })),
    metafile: true,
  });
  metafiles.push(worker.metafile);
}
for (const f of ['appdyno.js', 'main.js']) chmodSync(join(dist, f), 0o755);

// the public face and nothing behind it: the workspace is inlined, and shows no types
const PUBLIC = [
  'index.d.ts',
  'library.d.ts',
  'library-features.d.ts',
  'library-import.d.ts',
  'replay-types.d.ts',
  'device.d.ts',
  'device-types.d.ts',
];
for (const f of readdirSync(dist))
  if (f.endsWith('.d.ts') && !PUBLIC.includes(f)) rmSync(join(dist, f));
const face = join(dist, 'library.d.ts');
// the source's stand-in as tsc writes it, which the published interface replaces
const interfaceInSource = /export type Tools = Record<string, \{[\s\S]*?\n\}>;/;
const recordInSource = "export type RunRecord = import('@appdyno/ops').RunRecord;";
const declared = readFileSync(face, 'utf8');
if (!interfaceInSource.test(declared)) throw new Error('library.d.ts has no Tools to fill in');
if (!declared.includes(recordInSource)) throw new Error('library.d.ts has no RunRecord to fill in');
const ops = Object.values(opsFor(new ServerContext(DEFAULT_POLICY, [])));
writeFileSync(
  face,
  declared
    .replace(interfaceInSource, toolsInterface(ops))
    .replace(recordInSource, `export type RunRecord = ${outputType(RunRecord)};`),
);

// a stranger's project: this package's types alone, by each entry point's example
const stranger = mkdtempSync(join(tmpdir(), 'appdyno-types-'));
try {
  const installed = join(stranger, 'node_modules/appdyno');
  mkdirSync(join(installed, 'dist'), { recursive: true });
  for (const f of PUBLIC) cpSync(join(dist, f), join(installed, 'dist', f));
  writeFileSync(join(installed, 'package.json'), readFileSync(join(pkg, 'package.json')));
  for (const [to, from] of Object.entries(EXAMPLES)) cpSync(join(pkg, from), join(stranger, to));
  checkAsStranger(stranger, Object.keys(EXAMPLES));
  // and what 1.3.1 published beside it: a program written for that still type-checks
  install(stranger, WAS, join(pkg, 'published/1.3.1'));
  const lost = notKept(stranger);
  if (lost.length > 0)
    throw new Error(
      `what 1.3.1 published is not kept: ${lost.join('; ')} (docs/reference/library.md, What a release may change)`,
    );
} finally {
  rmSync(stranger, { recursive: true, force: true });
}

const agents = join(pkg, 'agents');
rmSync(agents, { recursive: true, force: true });
const { agent, ios, mac, viewer } = NATIVE_PARTS;
/**
 * @param {string} from
 * @param {{ packaged: string }} part
 * @param {(f: string) => boolean} [filter]
 */
const packed = (from, part, filter = () => true) =>
  cpSync(from, join(agents, part.packaged), { recursive: true, filter });
const android = join(pkg, '../driver-android/agents', agent.packaged);
if (existsSync(android)) packed(android, agent);
packed(join(pkg, '../driver-apple/agents', ios.packaged), ios);
packed(join(pkg, '../..', viewer.repo), viewer, (f) => !VIEWER_TEST_FILES.test(basename(f)));
packed(join(pkg, '../..', mac.repo), mac);

// what a registry shows, and what has to travel with copies of the code inlined above
/** @type {unknown} */
const manifest = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8'));
const { repository, version } = /** @type {{ repository: { url: string }; version: string }} */ (
  manifest
);
writeFileSync(
  join(pkg, 'README.md'),
  publishedReadme(readFileSync(join(pkg, '../../README.md'), 'utf8'), repository.url, version),
);
cpSync(join(pkg, '../../LICENSE'), join(pkg, 'LICENSE'));
writeFileSync(
  join(pkg, 'THIRD_PARTY_NOTICES'),
  noticesFor(readFileSync(join(pkg, '../../THIRD_PARTY_NOTICES'), 'utf8'), [
    ...bundledPackages(metafiles, pkg),
    ...inlinedPackages(metafiles, pkg, join(pkg, 'licenses')),
  ]),
);

const sizes = readdirSync(dist)
  .filter((f) => f.endsWith('.js'))
  .map((f) => /** @type {const} */ ([f, statSync(join(dist, f)).size / 1e6]));
for (const [f, mb] of sizes) console.log(`${f} ${mb.toFixed(1)} MB`);
console.log(`${sizes.reduce((n, [, mb]) => n + mb, 0).toFixed(1)} MB in all`);
