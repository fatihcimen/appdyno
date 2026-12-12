import { readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import type { Timings } from '@appdyno/flows';
import type { Policy } from '../policy.js';
import { ToolError } from '../tool.js';
import { readInside } from '../writes.js';
import { inShard, type Shard } from './shard.js';
import { isShared, readFlow } from './shared.js';

/**
 * The `.flow` files the words name: a file, or every one under a directory, in name order, each where `policy` reads
 * (`readInside`), a word before it is looked at and a folder's file as a link in it may lead out.
 */
export function flowFiles(policy: Policy, paths: string[]): string[] {
  const files = paths.flatMap((p) => {
    if (!statSync(readInside(policy, p)).isDirectory()) return [p];
    const listed = (readdirSync(p, { recursive: true }) as string[])
      // a folder's shared setup and teardown, and what else a project marks so, are no tests of their own
      .filter((f) => extname(f) === '.flow' && !isShared(f))
      .sort()
      .map((f) => join(p, f));
    for (const f of listed) readInside(policy, f);
    return listed;
  });
  // a CI job that found nothing to run has not passed
  if (files.length === 0) throw new ToolError(`no .flow files in ${paths.join(', ')}`, 'NOT_FOUND');
  return files;
}

/**
 * The files holding any of `tags`, or all with none given, and none of `exclude`. A file that cannot be read stays,
 * to fail as such: its tags are not known, and a broken file must not leave a run unseen.
 */
export function flowsTagged(
  policy: Policy,
  files: string[],
  tags: string[] = [],
  exclude: string[] = [],
) {
  const chosen = files.filter((file) => {
    let have: string[];
    try {
      have = readFlow(file, policy).tags;
    } catch {
      return true;
    }
    const wanted = tags.length === 0 || tags.some((t) => have.includes(t));
    return wanted && !exclude.some((t) => have.includes(t));
  });
  if (chosen.length === 0)
    throw new ToolError(
      `no flow of ${files.length} is selected by ${[...tags.map((t) => `--tag ${t}`), ...exclude.map((t) => `--exclude-tag ${t}`)].join(' ')}`,
      'NOT_FOUND',
    );
  return chosen;
}

/** The folder all of a run's files share: a file is named by its path under it, so two smoke.flow in two folders are two. */
const sharedBy = (files: string[]) =>
  files
    .map((f) => dirname(resolve(f)))
    .reduce(
      (a, b) => {
        while (relative(a, b).startsWith('..')) a = dirname(a);
        return a;
      },
      dirname(resolve(files[0] ?? '.')),
    );

/** Whether a file, read where `policy` reads, holds a tag: one that cannot be read holds none, and fails where it runs. */
const holds = (policy: Policy, file: string, tag: string) => {
  try {
    return readFlow(file, policy).tags.includes(tag);
  } catch {
    return false;
  }
};

/**
 * The files a run takes, its shard's and then its phase's by the measure tag, each named by its path under the folder
 * all of `files` share: the same in a parallel run's parent and in each of its lanes.
 */
export function planOf(
  o: {
    files: string[];
    shard?: Shard | undefined;
    timings?: Timings | undefined;
    measureTag?: string | undefined;
    iterations?: number | undefined;
  },
  policy: Policy,
) {
  const shared = sharedBy(o.files);
  const labelOf = (file: string) => relative(shared, resolve(file));
  const part = o.shard ? inShard(o.files, labelOf, o.shard, o.timings) : o.files;
  const tag = o.measureTag;
  const files =
    tag === undefined ? part : part.filter((f) => holds(policy, f, tag) === !!o.iterations);
  return { part, files, labelOf };
}
