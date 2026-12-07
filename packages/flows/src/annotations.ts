import type { RunRecord } from './run-record.js';
import { failureLine, findingLine, problemsOf } from './sarif.js';

/** How many annotations a run prints unless told otherwise: GitHub shows only so many of a job's. */
export const ANNOTATIONS_MOST = 50;

/** A workflow command's message as GitHub reads it: a `%` and a line's end would end or change the command. */
export const escapeData = (s: string) =>
  s.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');

/** A workflow command's property: as a message, and its `:` and `,` too, which part one property from the next. */
export const escapeProperty = (s: string) =>
  escapeData(s).replaceAll(':', '%3A').replaceAll(',', '%2C');

const command = (
  kind: 'error' | 'warning' | 'notice',
  at: { file?: string; line?: number; title: string },
  message: string,
) => {
  const properties = [
    ...(at.file ? [`file=${escapeProperty(at.file)}`] : []),
    ...(at.line !== undefined ? [`line=${String(Math.max(1, at.line))}`] : []),
    `title=${escapeProperty(at.title)}`,
  ];
  return `::${kind} ${properties.join(',')}::${escapeData(message)}`;
};

/**
 * A run as GitHub's workflow commands, a line each, for a job's log: an error at each step that failed, then a warning
 * at the audit step of each finding a step's gate counted. The first `most` are printed, the errors first, and one
 * notice says how many are not. `pathOf`: a file by the repository's root, as GitHub places an annotation.
 */
export function githubAnnotations(
  r: RunRecord,
  pathOf: (file: string) => string,
  most = ANNOTATIONS_MOST,
): string[] {
  const { failures, findings } = problemsOf(r, pathOf);
  const all = [
    ...failures.map((x) =>
      command(
        'error',
        {
          file: pathOf(x.file),
          ...(x.line !== undefined && { line: x.line }),
          title: `appdyno: ${x.label} failed on ${x.device}`,
        },
        x.message || failureLine(x),
      ),
    ),
    ...findings
      .filter((x) => x.level === 'error')
      .map((x) => {
        const at = x.at[0];
        return command(
          'warning',
          {
            ...(at && { file: pathOf(at.file), line: at.line }),
            title: `appdyno accessibility: ${x.f.rule}`,
          },
          findingLine(x),
        );
      }),
  ];
  const left = all.length - most;
  return left > 0
    ? [
        ...all.slice(0, most),
        command(
          'notice',
          { title: 'appdyno' },
          `${String(left)} more ${left === 1 ? 'annotation is' : 'annotations are'} not shown here: the run's verdict and a11y.json have every one`,
        ),
      ]
    : all;
}
