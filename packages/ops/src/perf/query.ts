import { existsSync, realpathSync } from 'node:fs';
import { resolve, relative, isAbsolute } from 'node:path';
import { tracesDir, type TraceDigest } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';
import type { ServerContext } from '../context.js';
import { hintSaid } from '../listed.js';
import { QueryOut } from './schemas.js';
import { definePart, READ, ToolError, reply } from '../tool.js';

/** What a kept trace is asked with, by its kind. */
const ASKED_WITH =
  'a Perfetto trace (.pftrace) takes sql, one read-only SELECT; an Instruments trace (.trace) a table, and lists them with none';

/** Of a trace its tool could not read, as one whose recording broke off. */
const UNREAD =
  'record it again with the measure that kept it: a recording cut short has nothing to read';

export function perfQueryOp(ctx: ServerContext) {
  return definePart({
    name: 'perf_query',
    input: z
      .object({
        trace: z.string().max(1000),
        sql: z.string().max(10_000).optional(),
        table: z.string().max(200).optional(),
        limit: z.number().int().min(1).max(500).default(50),
      })
      .strict(),
    output: QueryOut,
    annotations: READ,
    run: async ({ trace, sql, table, limit }) => {
      const path = resolve(trace);
      const under = (p: string, d: string) => {
        const r = relative(d, p);
        return r !== '' && !r.startsWith('..') && !isAbsolute(r);
      };
      // by its real path too: a link in the measurements folder, which a call may write in, leads nowhere else
      const real = (p: string) => (existsSync(p) ? realpathSync(p) : p);
      const inside = [tracesDir(), ctx.measurementsDir].some(
        (d) => under(path, d) && under(real(path), real(d)),
      );
      if (!inside)
        throw new ToolError(
          `not a kept trace: ${trace}`,
          'INVALID_ARGUMENT',
          'give the file a measure_performance answer names on its "trace (compare_performance query):" line, not a measurement\'s id',
        );
      let digest: TraceDigest | undefined;
      for (const p of ctx.providers) {
        digest = await p
          .queryTrace?.(path, {
            ...(sql && { sql }),
            ...(table && { table }),
            limit,
          })
          .catch((e: unknown) => {
            // a driver's refusal with nothing to do said: of how it was asked, or of a trace it could not read
            if (e instanceof DeviceError && !e.hint)
              throw new ToolError(
                e.message,
                e.code,
                e.code === 'INVALID_ARGUMENT' ? ASKED_WITH : UNREAD,
              );
            throw e;
          });
        if (digest) break;
      }
      if (!digest)
        throw new ToolError(
          `no driver reads this trace: ${trace}: ${hintSaid('compare_performance query')} reads a Perfetto trace (.pftrace) and an Instruments trace (.trace)`,
          'UNSUPPORTED',
          "a raw output or a probe's output is text: read the file itself",
        );
      return reply(
        [
          digest.columns.join(' | '),
          ...digest.rows.map((r) => r.join(' | ')),
          ...(digest.dropped ? [`(${digest.dropped} more rows left out)`] : []),
          `from: ${digest.source}`,
        ].join('\n'),
        { columns: digest.columns, rows: digest.rows, dropped: digest.dropped, trace: path },
      );
    },
  });
}
