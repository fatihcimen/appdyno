import { must, type TraceDigest } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { traceDigest } from './trace-parse.js';
import { exporting, traceTable } from './trace-read.js';
import { shownTable } from './trace-show.js';

/**
 * What a kept trace holds: one table with `table`, by Xcode 27's own readers where they read it shorter, else as exported;
 * the list of its tables without.
 */
export async function queryTraceFile(
  tracePath: string,
  q: { sql?: string; table?: string; limit: number },
): Promise<TraceDigest | undefined> {
  if (!tracePath.endsWith('.trace')) return undefined;
  if (q.sql)
    throw new DeviceError(
      'INVALID_ARGUMENT',
      'an Instruments trace has tables, not SQL',
      'name a table',
    );
  if (q.table && !/^[\w-]+$/.test(q.table))
    throw new DeviceError('INVALID_ARGUMENT', `not a table name: ${q.table}`);
  const refused = (e: Error) => {
    throw new DeviceError(
      'UNSUPPORTED',
      `the trace tool could not read the trace: ${e.message.slice(0, 200)}`,
    );
  };
  if (q.table) {
    const shown = await shownTable(tracePath, q.table, q.limit);
    if (shown) return shown;
    const digest = traceDigest(
      tracePath,
      `xctrace export, table ${q.table}`,
      await traceTable(tracePath, q.table).catch(refused),
      q.limit,
    );
    if (!digest.columns.length)
      throw new DeviceError(
        'INVALID_ARGUMENT',
        `the trace has no table ${q.table}`,
        'leave out the table to list them',
      );
    return digest;
  }
  const { stdout } = await exporting(['--input', tracePath, '--toc'], {
    maxBuffer: 64 * 1024 * 1024,
    timeout: 120_000,
  }).catch(refused);
  const schemas = [
    ...new Set([...stdout.matchAll(/\bschema="([^"]+)"/g)].map((m) => must(m[1], 'a schema'))),
  ];
  return {
    tracePath,
    source: 'xctrace export --toc',
    columns: ['table'],
    rows: schemas.slice(0, q.limit).map((s) => [s]),
    dropped: Math.max(0, schemas.length - q.limit),
  };
}

/** When a trace began, by its table of contents: what its rows are counted from. */
export async function traceStart(tracePath: string) {
  const { stdout } = await exporting(['--input', tracePath, '--toc'], {
    maxBuffer: 64 * 1024 * 1024,
    timeout: 120_000,
  });
  const date = /<start-date>([^<]+)<\/start-date>/.exec(stdout)?.[1];
  return date ? Date.parse(date) : undefined;
}
