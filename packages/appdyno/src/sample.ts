import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  fetchesNothing,
  fromRelease,
  inCheckout,
  inPackage,
  ReleaseFile,
  SAMPLES,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';

/** What `scripts/build-samples.mjs` says of the shop it built for each. */
const Samples = z.object({ android: ReleaseFile, simulator: ReleaseFile });
export type SampleKind = keyof z.infer<typeof Samples>;

/** The sample's file on this Mac, and what removes it once it is installed, where it was fetched for that. */
export type Sample = { path: string; drop: () => Promise<void> };

const carried = (file: string) =>
  [inCheckout('samples', file), inPackage('samples', file)].find((p) => p && existsSync(p));

/**
 * The sample shop built for `kind`: the file this install carries, else its release's, held to the hash this install
 * names. The npm package carries both, and the Mac app the one for Android alone (scripts/build-app.mjs).
 */
export async function sampleFor(kind: SampleKind, find = carried): Promise<Sample> {
  const list = find(SAMPLES);
  if (!list)
    throw new DeviceError(
      'UNSUPPORTED',
      'this build of appdyno has no sample app',
      'every release has one; in a checkout, node scripts/build-samples.mjs builds it',
    );
  const sample = Samples.parse(JSON.parse(await readFile(list, 'utf8')))[kind];
  const here = find(sample.file);
  if (here) return { path: here, drop: () => Promise.resolve() };
  if (fetchesNothing())
    throw new DeviceError(
      'OFFLINE',
      `the sample app for a ${kind} comes from this release's page, and APPDYNO_NO_FETCH is set`,
      'run it once without APPDYNO_NO_FETCH',
    );
  const data = await fromRelease(sample);
  const dir = await mkdtemp(join(tmpdir(), 'appdyno-sample-'));
  // under its own name, whose ending says to the install what it is
  const path = join(dir, sample.file);
  await writeFile(path, data);
  return { path, drop: () => rm(dir, { recursive: true, force: true }) };
}
