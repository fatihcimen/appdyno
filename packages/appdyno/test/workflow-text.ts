// What the tests of the workflows share: a workflow's jobs as the file has them, and an expression of GitHub's worked
// out on a context of a test's own. No YAML is parsed: each workflow here is written one way, which prettier holds.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

const workflows = join(import.meta.dirname, '../../../.github/workflows');

export const workflow = (name: string) => readFileSync(join(workflows, name), 'utf8');

/** Each job's own lines, by its key: two spaces in, after `jobs:`. */
export function jobsOf(text: string): Record<string, string> {
  const [, ...parts] = text.slice(text.indexOf('\njobs:\n')).split(/^ {2}(?=[\w-]+:$)/m);
  return Object.fromEntries(
    parts.map((part) => {
      const at = part.indexOf(':');
      return [part.slice(0, at), part.slice(at + 2)];
    }),
  );
}

/** What a key says, `indent` spaces in: on its line, or folded over the lines under it. */
export function keyOf(lines: string, key: string, indent = 4): string | undefined {
  const pad = ' '.repeat(indent);
  const found = new RegExp(`^${pad}${key}:(?: (?!>-$)(.+)| >-\\n((?:${pad}  .+\\n)+))`, 'm').exec(
    lines,
  );
  return found ? (found[1] ?? found[2]?.trim().replace(/\n\s+/g, ' ')) : undefined;
}

/** The needs of a job, a list or one. */
export const needsOf = (job: string) =>
  (keyOf(job, 'needs') ?? '').replace(/[[\]]/g, '').split(/,\s*/).filter(Boolean);

/**
 * What GitHub makes of an expression, on this context: its operators are JavaScript's as far as these workflows use
 * them, but a name with a hyphen in it, and a thing not there is an empty text.
 */
export function valueOf(expression: string, context: Record<string, unknown>): unknown {
  const code = /^\$\{\{(.*)\}\}$/.exec(expression)?.[1] ?? JSON.stringify(expression);
  return runInNewContext(code.replace(/\.(\w+(?:-\w+)+)/g, "['$1']"), {
    startsWith: (s: string, start: string) => s.startsWith(start),
    format: (s: string, ...of: unknown[]) =>
      s.replace(/\{(\d)\}/g, (_, n) => String(of[Number(n)])),
    cancelled: () => false,
    ...context,
  });
}
