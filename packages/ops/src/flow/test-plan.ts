import { existsSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { noFileFell, type Timings } from '@appdyno/flows';
import { HAR_DIR } from '../network-save.js';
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
export const sharedBy = (files: string[]) =>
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

/** A scenario each file of a run runs in: its name, which a case's label gives after `@`, and its file of rules. */
export type Scenario = { name: string; from: string };

/** A file of a run in the scenario it runs in, and its case's label: `login.flow@offline`. */
export type RunItem = { file: string; label: string; scenario?: Scenario };

/**
 * The scenarios a run names, each a file of rules: a bare name is `appdyno-network/<name>.rules` in the folder the run
 * starts in, and a path names a `.rules` file. Each is named by its file's name; two of one name are refused, as their
 * cases would be one.
 */
export function scenariosOf(names: string[]): Scenario[] {
  const all = names
    .map((n) => n.trim())
    .filter(Boolean)
    .map((n) => {
      const from = /[\\/]|\.\w+$/.test(n) ? resolve(n) : resolve(HAR_DIR, `${n}.rules`);
      if (!/\.rules$/i.test(from))
        throw new ToolError(
          `--scenarios ${n}: a scenario is a .rules file, or its name in ${HAR_DIR}`,
          'INVALID_ARGUMENT',
        );
      if (!existsSync(from))
        throw new ToolError(
          `no scenario ${n}: ${relative(process.cwd(), from)}`,
          'NOT_FOUND',
          `${HAR_DIR}/${basename(from)} holds its rules, each line a mock step's words after mock`,
        );
      return { name: basename(from).replace(/\.rules$/i, ''), from };
    });
  if (all.length === 0) throw new ToolError('--scenarios names none', 'INVALID_ARGUMENT');
  const twice = all.find((sc, i) => all.findIndex((o) => o.name === sc.name) !== i);
  if (twice)
    throw new ToolError(
      `--scenarios names ${twice.name} twice, and a case is named by it`,
      'INVALID_ARGUMENT',
    );
  return all;
}

/**
 * The files a run takes, its shard's and then its phase's by the measure tag, each named by its path under the folder
 * all of `files` share: the same in a parallel run's parent and in each of its lanes. `items` are what runs: each file
 * in each scenario, `file@scenario`, or each file alone where the run names none. `split` is of a shard's run alone.
 */
export function planOf(
  o: {
    files: string[];
    shard?: Shard | undefined;
    timings?: Timings | undefined;
    measureTag?: string | undefined;
    iterations?: number | undefined;
    scenarios?: string[] | undefined;
  },
  policy: Policy,
) {
  const shared = sharedBy(o.files);
  const labelOf = (file: string) => relative(shared, resolve(file));
  const part = o.shard ? inShard(o.files, labelOf, o.shard, o.timings) : o.files;
  const tag = o.measureTag;
  const files =
    tag === undefined ? part : part.filter((f) => holds(policy, f, tag) === !!o.iterations);
  const scenarios = o.scenarios ? scenariosOf(o.scenarios) : [undefined];
  const itemsOf = (some: string[]) =>
    some.flatMap((file) =>
      scenarios.map((sc): RunItem => ({
        file,
        label: sc ? `${labelOf(file)}@${sc.name}` : labelOf(file),
        ...(sc && { scenario: sc }),
      })),
    );
  /** What a shard's record keeps of the split, for a merge to hold the shards against it. */
  const split = o.shard && {
    shard: o.shard,
    split: itemsOf(o.files).map((i) => i.label),
    ...(part.length === 0 && { notes: [noFileFell(o.shard, o.files.length)] }),
  };
  return { part, files, labelOf, items: itemsOf(files), split };
}
