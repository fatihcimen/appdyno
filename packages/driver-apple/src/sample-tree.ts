import { must } from '@appdyno/core';

/** A call of a sample's call graph: how many of its looks found it on the stack, and what it called. */
export type SampleCall = {
  depth: number;
  count: number;
  /** `???` where its image has no name for it. */
  symbol: string;
  image: string;
  /** `Cart.swift:31`, where its image has lines. */
  at?: string;
  kids: SampleCall[];
};

const CALL =
  /^([\s+!:|]*?)(\d+)\s+(.+?)(?:\s+\(in ([^)]+)\)(?:\s+load address \S+)?)?(?:\s+\+\s+\d.*?)?(?:\s{2}(\S+:\d+))?$/;

/** The call graph of a `sample` report, a root for each thread. */
export function sampleTree(report: string): SampleCall[] {
  const start = report.indexOf('Call graph:');
  if (start < 0) return [];
  const end = report.indexOf('Total number in stack');
  const roots: SampleCall[] = [];
  const stack: SampleCall[] = [];
  for (const line of report
    .slice(start, end < 0 ? undefined : end)
    .split('\n')
    .slice(1)) {
    const m = CALL.exec(line);
    if (!m) continue;
    const node: SampleCall = {
      depth: must(m[1], 'an indent').length,
      count: Number(m[2]),
      symbol: must(m[3], 'a symbol').trim(),
      image: m[4] ?? '',
      ...(m[5] && { at: m[5] }),
      kids: [],
    };
    // a depth is never below 0
    while ((stack.at(-1)?.depth ?? -1) >= node.depth) stack.pop();
    (stack.at(-1)?.kids ?? roots).push(node);
    stack.push(node);
  }
  return roots;
}
