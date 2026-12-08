/** What ends a line for a pattern: what its `.` never takes, and where its `$` with the `m` flag may stand. */
export const LINE_END = /[\n\r\u2028\u2029]/;

const SPACE = /\s/;

/**
 * The words of `line` after `at`, as the pattern `\s+(.+?)\s*$` takes them from there, where what comes before `at` ends
 * in no space: the spaces around them left out. Undefined where that pattern takes nothing. In one pass, as a pattern of
 * that shape is not, on a line of many spaces that does not end as it wants.
 */
export function restOfLine(line: string, at: number): string | undefined {
  let from = at;
  while (from < line.length && SPACE.test(line.charAt(from))) from++;
  if (from === at) return undefined;
  const rest = line.slice(from).trimEnd();
  if (rest) return LINE_END.test(rest) ? undefined : rest;
  // spaces alone to its end: the pattern takes the last of them that ends no line, with one left before it
  for (let k = line.length - 1; k > at; k--)
    if (!LINE_END.test(line.charAt(k))) return line.charAt(k);
  return undefined;
}
