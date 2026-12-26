import { repoFile } from './repo.ts';

/** The names of the tools the server lists, read from its own groups, so a page never says a count gone stale. */
export const toolsIn = (source: string) => {
  const groups = /export const TOOLSETS = \{([^]*?)\} as const/.exec(source)?.[1];
  if (!groups) throw new Error('packages/ops/src/toolsets.ts has no TOOLSETS');
  return [...groups.matchAll(/'([a-z_]+)'/g)].map((m) => m[1] ?? '');
};

export const TOOL_COUNT = toolsIn(repoFile('packages/ops/src/toolsets.ts')).length;
