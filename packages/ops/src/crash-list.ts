import { basename, dirname } from 'node:path';
import { barred, onLine, type CrashReport } from '@appdyno/core';

/** What a line holds of an older crash, however long the message it was thrown with. */
const LINE_CHARS = 200;
/** What the newest one's stack holds with the mark each of its lines begins with. */
const STACK_CHARS = 1_200;

/**
 * An app's crashes as an answer lists them, newest first: the newest with its stack, as it is the one asked about most
 * often, and each older one in a line, by its reason, the first line of its stack and its file, by its name alone where
 * that is beside the newest's. `reports`: the same in data, an older one's stack left to its file.
 */
export function crashList([newest, ...older]: CrashReport[]): {
  lines: string[];
  reports: CrashReport[];
} {
  if (!newest) return { lines: [], reports: [] };
  const beside = (file: string) =>
    newest.file && dirname(file) === dirname(newest.file) ? basename(file) : file;
  const cut = older.map((r) => {
    const first = r.detail?.split('\n')[0]?.slice(0, LINE_CHARS);
    const { detail: _stack, ...rest } = r;
    return { ...rest, ...(first && { detail: first }) };
  });
  const lineOf = (r: CrashReport) => {
    const files = [
      ...(r.file ? [beside(r.file)] : []),
      ...(r.symbolicated ? [`named: ${beside(r.symbolicated)}`] : []),
    ].join(', ');
    return `  ${r.at} ${onLine(r.reason)}${r.detail ? `: ${onLine(r.detail)}` : ''}${files ? ` (${files})` : ''}`;
  };
  const near = cut.some((r) => r.file && beside(r.file) !== r.file)
    ? `, ${cut.length === 1 ? 'its file' : 'their files'} beside it`
    : '';
  return {
    lines: [
      `${newest.at} ${onLine(newest.reason)}`,
      ...(newest.file ? [`  file: ${newest.file}`] : []),
      ...(newest.symbolicated ? [`  named: ${newest.symbolicated}`] : []),
      ...(newest.detail ? [`  | ${barred(newest.detail).slice(0, STACK_CHARS)}`] : []),
      ...(cut.length > 0 ? [`${cut.length} older${near}:`, ...cut.map(lineOf)] : []),
    ],
    reports: [newest, ...cut],
  };
}
