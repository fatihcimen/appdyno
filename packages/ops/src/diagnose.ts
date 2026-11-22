import { must } from '@appdyno/core';
import { AUDIT_TYPES } from '@appdyno/protocol';
import { z } from 'zod';
import type { Answers } from './answers.js';
import type { ServerContext } from './context.js';
import { checkApp, noApp, redactLog } from './policy.js';
import { AuditOut, CrashesOut, LogsOut, NotificationsOut } from './diagnose-schemas.js';
import { foldRuns, sharedHead } from './log-heads.js';
import type { Session } from './session.js';
import { counted, definePart, READ, reply, ToolError } from './tool.js';
import { readInside } from './writes.js';
import { auditOfScreen } from './audit-screens.js';
import { xcodeFolder } from './builds-found.js';
import { notificationLine, notificationsOf } from './notifications.js';

const MAX_LINES = 1_000;
const DEFAULT_LINES = 200;
/** What an answer may hold of a log, however long its lines. */
const MAX_LOG_CHARS = 20_000;
const MAX_ISSUES = 50;
const App = z.string().max(200).optional().describe('default: the selected app');
const Since = z.string().max(40).optional().describe('ISO time; default: since the last action');

function appOf(s: Session, ctx: ServerContext, app?: string) {
  const pkg = checkApp(ctx.policy, app ?? s.appId ?? '');
  if (!pkg) throw noApp();
  return pkg;
}

/** A unit of a time given as how long ago, as `5m`, in ms. */
const AGO: Record<string, number> = { s: 1_000, m: 60_000, h: 3_600_000 };

function sinceOf(given: string | undefined, s: Session) {
  if (!given) return s.lastActionAt;
  const [, n, unit = ''] = /^(\d+)([smh])$/.exec(given) ?? [];
  if (n) return Date.now() - Number(n) * must(AGO[unit], 'a unit');
  const t = Date.parse(given);
  if (Number.isNaN(t))
    throw new ToolError(
      `not a time: ${given} (give ISO 8601, or how long ago as 30s, 5m or 2h)`,
      'INVALID_ARGUMENT',
    );
  return t;
}

/** The newest lines that fit: a log is read from its end. */
export function boundLines(lines: string[], maxLines: number, maxChars = MAX_LOG_CHARS) {
  const kept: string[] = [];
  let chars = 0;
  for (const whole of lines.toReversed()) {
    if (kept.length >= maxLines) break;
    const line = whole.slice(0, 2_000);
    if (chars + line.length + 1 > maxChars) break;
    chars += line.length + 1;
    kept.unshift(line);
  }
  return { kept, dropped: lines.length - kept.length };
}

export function diagnoseOps(ctx: ServerContext, { clean }: Answers) {
  return [
    definePart({
      name: 'audit',
      input: z
        .object({
          types: z.array(z.enum(AUDIT_TYPES)).max(AUDIT_TYPES.length).optional(),
          maxIssues: z.number().int().min(1).max(MAX_ISSUES).default(MAX_ISSUES),
        })
        .strict(),
      output: AuditOut,
      annotations: READ,
      run: async ({ types, maxIssues }) => {
        const s = await ctx.session();
        const { r, note } = await auditOfScreen(s, () =>
          s.device.audit({ ...(types && { types }), maxIssues }),
        );
        const issues = r.issues.map((i) => ({
          type: i.type,
          rule: i.rule,
          message: clean(i.message),
          // by the name a read gives it first: a field filled is named by its label, not by what it holds
          ...(i.element?.d || i.element?.t
            ? { label: clean(i.element.d ?? must(i.element.t, 'its text')) }
            : {}),
          ...(i.b && {
            x: Math.round((i.b[0] + i.b[2]) / 2),
            y: Math.round((i.b[1] + i.b[3]) / 2),
          }),
        }));
        const head = `${issues.length} accessibility issue${issues.length === 1 ? '' : 's'}${r.truncated ? ' (more not shown)' : ''}`;
        return reply(
          [
            head,
            ...(note ? [note] : []),
            // the same issue at one point, as rows a list piles there while it loads, is one line
            ...counted(
              issues.map(
                (i) =>
                  // iOS's rule is the kind again, `XCUIAccessibilityAuditType.textClipped`
                  `${i.rule.endsWith(`.${i.type}`) ? i.type : `${i.type} ${i.rule}`}: ${i.message}${i.label ? ` ${JSON.stringify(i.label)}` : ''}${i.x !== undefined && i.y !== undefined ? ` at ${i.x},${i.y}` : i.label ? '' : ' (no element given)'}`,
              ),
            ),
          ].join('\n'),
          { engine: r.engine, truncated: r.truncated, issues },
        );
      },
    }),
    definePart({
      name: 'logs',
      input: z
        .object({
          app: App,
          since: Since,
          level: z.enum(['verbose', 'debug', 'info', 'warn', 'error']).default('info'),
          maxLines: z.number().int().min(1).max(MAX_LINES).default(DEFAULT_LINES),
          contains: z.string().min(1).max(200).optional(),
        })
        .strict(),
      output: LogsOut,
      annotations: READ,
      run: async ({ app, since, level, maxLines, contains }) => {
        const s = await ctx.session();
        const pkg = appOf(s, ctx, app);
        const from = sinceOf(since, s);
        const { lines, source, note } = await s.device.logs({
          app: pkg,
          level,
          maxLines,
          ...(from !== undefined && { since: from }),
        });
        // matched as shown: a secret's words find nothing
        const want = contains?.toLowerCase();
        const read = lines.map((l) => redactLog(ctx.policy, l));
        const { kept: shown, dropped } = boundLines(
          want ? read.filter((l) => l.toLowerCase().includes(want)) : read,
          maxLines,
        );
        // after the choice of lines, which is made on them whole: the same lines, each said shorter
        const { lines: short, shared } = sharedHead(shown);
        const head = [
          `${shown.length} line${shown.length === 1 ? '' : 's'}${want ? ` with ${JSON.stringify(contains)}` : ''} of ${pkg} from ${source}${from !== undefined ? ` since ${new Date(from).toISOString()}` : ''}${dropped ? ` (${dropped} older lines left out)` : ''}`,
          ...(note ? [note] : []),
          ...(shared.length ? [`every line: ${shared.join(', ')}, left out below`] : []),
        ];
        // a line the log repeats as it is, said once with its count
        return reply([...head, ...foldRuns(short)].join('\n'), {
          lines: shown.length,
          dropped,
          source,
          ...(note && { note }),
        });
      },
    }),
    definePart({
      name: 'notifications',
      input: z
        .object({
          app: App,
          contains: z.string().min(1).max(200).optional(),
          limit: z.number().int().min(1).max(MAX_LINES).default(DEFAULT_LINES),
        })
        .strict(),
      output: NotificationsOut,
      annotations: READ,
      run: async ({ app, contains, limit }) => {
        const s = await ctx.session();
        const pkg = appOf(s, ctx, app);
        const { notifications, source, note } = await notificationsOf(s, pkg, (w) =>
          redactLog(ctx.policy, w),
        );
        const want = contains?.toLowerCase();
        const shown = notifications
          .filter((n) =>
            [n.title, n.text, n.channel].some((w) => !want || w?.toLowerCase().includes(want)),
          )
          .slice(-limit);
        const head = `${shown.length} notification${shown.length === 1 ? '' : 's'}${want ? ` with ${JSON.stringify(contains)}` : ''} of ${pkg} from ${source}`;
        return reply(
          clean([head, ...(note ? [note] : []), ...shown.map(notificationLine)].join('\n')),
          {
            notifications: shown,
            source,
            ...(note && { note }),
          },
        );
      },
    }),
    definePart({
      name: 'crashes',
      input: z
        .object({
          app: App,
          since: z.string().max(40).optional(),
          limit: z.number().int().min(1).max(20).default(5),
          symbols: z
            .string()
            .max(1_000)
            .optional()
            .describe('a .dSYM or folder of them; Android: a folder of .so'),
        })
        .strict(),
      output: CrashesOut,
      annotations: READ,
      run: async ({ app, since, limit, symbols }) => {
        const s = await ctx.session();
        const pkg = appOf(s, ctx, app);
        const from = since ? sinceOf(since, s) : undefined;
        // a folder where a tool reads, or one Xcode keeps: the names in it go into the answer
        if (symbols) readInside(ctx.policy, symbols, xcodeFolder());
        const { reports, source, note, exits } = await s.device.crashes({
          app: pkg,
          limit,
          ...(from !== undefined && { since: from }),
          ...(symbols && { symbols }),
        });
        const shown = reports.map((r) => ({
          ...r,
          reason: clean(r.reason),
          ...(r.detail && { detail: redactLog(ctx.policy, r.detail).slice(0, 1_000) }),
        }));
        const head = `${shown.length} crash report${shown.length === 1 ? '' : 's'} of ${pkg} from ${source}${note ? `\n${note}` : ''}`;
        return reply(
          [
            head,
            ...shown.map(
              (r) =>
                `${r.at} ${r.reason}${r.file ? `\n  file: ${r.file}` : ''}${r.symbolicated ? `\n  named: ${r.symbolicated}` : ''}${r.detail ? `\n  ${r.detail.split('\n').join('\n  ')}` : ''}`,
            ),
            ...(exits?.length
              ? [
                  `every exit kept: ${exits
                    .map(
                      (e) =>
                        `${e.reason} ${e.count}${e.memory ? ` (the last with ${e.memory})` : ''}`,
                    )
                    .join(', ')}`,
                ]
              : []),
          ].join('\n'),
          { reports: shown, source, ...(note && { note }), ...(exits && { exits }) },
        );
      },
    }),
  ];
}
