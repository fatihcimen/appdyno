import { barred, logNotes, must, scanSummary, sizeUnitOf, type LogsAnswer } from '@appdyno/core';
import { AUDIT_TYPES, STANDARDS, SWEEP_SETTINGS, type A11yScan } from '@appdyno/protocol';
import { z } from 'zod';
import type { Answers } from './answers.js';
import type { ServerContext } from './context.js';
import { appFor } from './app-meant.js';
import { redactLog } from './policy.js';
import { AuditOut, CrashesOut, LogsOut, NotificationsOut } from './diagnose-schemas.js';
import { crashList } from './crash-list.js';
import { foldRepeats, sharedHead } from './log-heads.js';
import type { Session } from './session.js';
import { definePart, READ, refuseGiven, reply, SAVES, ToolError } from './tool.js';
import { App } from './step-schemas.js';
import { readInside } from './writes.js';
import { auditOfScreen } from './audit-screens.js';
import {
  againstBaseline,
  baselineOf,
  lastAudit,
  OBSERVED_MAX,
  scanDirAllowed,
  scanOfAudit,
  writeScanDetail,
} from './audit-scan.js';
import { sweptScan } from './a11y-sweep.js';
import { afterActions } from './turn.js';
import { xcodeFolder } from './builds-found.js';
import { notificationLine, notificationsOf } from './notifications.js';
import { designScan } from './design-audit.js';

const MAX_LINES = 1_000;
const DEFAULT_LINES = 200;
/** The lines read of a log where only a count bounds them: many may be one that repeats, which an answer shows once. */
const READ_LINES = 2 * MAX_LINES;
/** What an answer may hold of a log, however long its lines. */
const MAX_LOG_CHARS = 20_000;
const MAX_ISSUES = 50;
const Since = z
  .string()
  .max(40)
  .optional()
  .describe('ISO time or 5m; the log: default since the last action');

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

/**
 * The newest of a log's lines that fit, each that repeats shown once and counted as one: by when it last came, so that
 * one written all along is not taken for an old one, and in the order they first came. Where not all fit, the app's own
 * go before those of the system's libraries: an iPhone's network library alone wrote eight errors a second in a shop that
 * had logged one. `repeats`: the lines of the log they stand for beyond themselves; `dropped`, how many were left out,
 * and how many of those the libraries wrote.
 */
function newestLines(lines: string[], system: boolean[] | undefined, maxLines: number) {
  const all = foldRepeats(lines).map((l, first) => ({ ...l, first, own: !system?.[l.last] }));
  const byLast = all.toSorted((a, b) => Number(a.own) - Number(b.own) || a.last - b.last);
  const { kept, dropped } = boundLines(
    byLast.map((l) => l.text),
    maxLines,
  );
  const shown = byLast
    .slice(dropped)
    .map((l, i) => ({ ...l, text: kept[i] ?? '' }))
    .sort((a, b) => a.first - b.first);
  return {
    shown: shown.map((l) => l.text),
    repeats: shown.reduce((n, l) => n + l.times - 1, 0),
    dropped,
    ofSystem: byLast.slice(0, dropped).filter((l) => !l.own).length,
  };
}

/** What a log's head says was left out of it: the app's own by their age, and the lines of the system's libraries. */
function leftOut(dropped: number, ofSystem: number) {
  const lines = (n: number, what = '') => `${n} ${what}line${n === 1 ? '' : 's'}`;
  const parts = [
    ...(dropped > ofSystem ? [lines(dropped - ofSystem, 'older ')] : []),
    ...(ofSystem ? [`${lines(ofSystem)} of the system's libraries`] : []),
  ];
  return parts.length ? [`${parts.join(' and ')} left out`] : [];
}

/** A log's answer: how many lines of what, what each of them repeats said once, and the lines. */
function logReply(
  read: LogsAnswer,
  o: { pkg: string; from: number | undefined; contains: string | undefined; maxLines: number },
) {
  const { source } = read;
  const want = o.contains?.toLowerCase();
  const note = logNotes(read);
  const asked = (_: unknown, i: number) => !want || !!read.lines[i]?.toLowerCase().includes(want);
  const { shown, repeats, dropped, ofSystem } = newestLines(
    read.lines.filter(asked),
    read.system?.filter(asked),
    o.maxLines,
  );
  // after the choice of lines, which is made on them whole: the same lines, each said shorter
  const { lines, shared } = sharedHead(shown);
  const aside = [
    ...(repeats ? [`${repeats} repeat${repeats === 1 ? '' : 's'} counted in them`] : []),
    ...leftOut(dropped, ofSystem),
  ];
  const head = [
    `${shown.length} line${shown.length === 1 ? '' : 's'}${want ? ` with ${JSON.stringify(o.contains)}` : ''} of ${o.pkg} from ${source}${o.from !== undefined ? ` since ${new Date(o.from).toISOString()}` : ''}${aside.length ? ` (${aside.join(', ')})` : ''}`,
    ...(note ? [note] : []),
    ...(shared.length ? [`every line: ${shared.join(', ')}, left out below`] : []),
  ];
  return reply([...head, ...lines.map(barred)].join('\n'), {
    lines: shown.length,
    ...(repeats && { repeats }),
    dropped,
    source,
    ...(note && { note }),
  });
}

/** A scan as a tool's data: what 1.3.1 gave of each issue, and what the rules said of it; the rest is in `scan.json`. */
function auditData(engine: string, scan: A11yScan, max: number) {
  const issues = scan.issues.slice(0, max).map((f) => ({
    type: f.type,
    rule: f.rule,
    message: f.message,
    ...(f.label && { label: f.label }),
    ...(f.rect && {
      x: Math.round(f.rect.x + f.rect.width / 2),
      y: Math.round(f.rect.y + f.rect.height / 2),
    }),
    id: f.id,
    outcome: f.outcome,
    confidence: f.confidence,
    class: f.class,
    criteria: f.criteria,
    ...(f.advisory && { advisory: f.advisory }),
    ...(f.key && { key: f.key }),
    ...(f.origin && { origin: f.origin }),
    ...(f.fix && { fix: f.fix }),
    ...(f.variant && { variant: f.variant }),
    // a setting's finding is no element of the screen as it is: its frame is where a window marks it
    ...(f.variant && f.rect && { rect: f.rect }),
    ...(f.verdict && { verdict: f.verdict }),
    ...(f.baseline && { baseline: f.baseline }),
  }));
  const wcag = scan.issues.filter((f) => f.class === 'wcag');
  const failed = wcag.filter((f) => f.outcome === 'failed').length;
  return {
    engine,
    truncated: scan.truncated || scan.issues.length > max,
    observedAll: !scan.truncated,
    issues,
    standard: scan.standard,
    failed,
    cantTell: wcag.length - failed,
    tested: scan.tested,
    ...(scan.compared && { compared: scan.compared }),
    ...(scan.baseline && { baseline: scan.baseline }),
    ...(scan.sweep && { sweep: scan.sweep }),
    ...(scan.files && { files: scan.files }),
  };
}

/** What `check_screen` takes for an accessibility check, its `audit` part. */
const AuditIn = z
  .object({
    types: z.array(z.enum(AUDIT_TYPES)).max(AUDIT_TYPES.length).optional(),
    maxIssues: z.number().int().min(1).max(MAX_ISSUES).default(MAX_ISSUES),
    standard: z.enum(STANDARDS).optional(),
    settings: z.array(z.enum(SWEEP_SETTINGS)).max(SWEEP_SETTINGS.length).optional(),
    dir: z.string().max(1_000).optional(),
    baseline: z
      .string()
      .max(1_000)
      .optional()
      .describe('a file of known findings and waivers; accessibility_baseline writes it'),
    /** A design's frame, judged in place of the screen. */
    design: z.string().max(1_000).optional(),
    node: z.string().max(200).optional(),
    /** `accessibility_baseline`: the scan is written into `baseline`. */
    update: z.boolean().optional(),
  })
  .strict();

export function diagnoseOps(ctx: ServerContext, { clean }: Answers) {
  return [
    definePart({
      name: 'audit',
      input: AuditIn,
      output: AuditOut,
      // with dir, or a baseline to write, it writes on this Mac; settings it changes are written down first and put
      // back, so nothing is lost and a client need not ask before an audit, which a sweep is
      annotations: SAVES,
      run: async (a) => {
        const { types, maxIssues, standard, settings, dir, baseline, update = false } = a;
        if (update && !baseline)
          throw new ToolError(
            'accessibility_baseline needs baseline: the file to write',
            'INVALID_ARGUMENT',
          );
        if (a.design !== undefined) {
          const { scan, lines } = await designScan(ctx, { ...a, design: a.design });
          return reply(lines.join('\n'), auditData('design', scan, maxIssues));
        }
        refuseGiven({ node: a.node }, 'a screen', 'node picks a frame of design');
        if (dir) scanDirAllowed(ctx.policy, dir);
        const base = baseline === undefined ? undefined : baselineOf(ctx.policy, baseline, update);
        const s = await ctx.session();
        const audit = () => s.device.audit({ ...(types && { types }), maxIssues: OBSERVED_MAX });
        const o = { standard, types, clean };
        // a sweep changes the device: in turn with the actions sent before it, as `inTurn` passes a call that reads
        const { engine, note, swept, screen, ...judged } = settings?.length
          ? await afterActions(ctx.acting, () => sweptScan(s, { ...o, settings, audit }))
          : await auditOfScreen(s, audit).then(async ({ r, note, screen }) => {
              const judged = await scanOfAudit(s, r, screen, o);
              return {
                scan: judged.scan,
                record: judged.record,
                engine: r.engine,
                note,
                swept: judged,
                screen: screen.hash,
              };
            });
        // a setting's finding is matched with its setting, as the file keeps it
        const scan = base ? againstBaseline(judged, base, update, ctx.policy) : judged.scan;
        if (dir) scan.files = await writeScanDetail(s, ctx.policy, dir, scan);
        lastAudit.set(s, { scan, swept, screen });
        const [head = '', ...rest] = scanSummary(scan, {
          unit: sizeUnitOf(s.device).unit,
          ...(scan.app && { app: scan.app.id }),
          max: maxIssues,
          ...(scan.files && { folder: scan.files.scan.replace(/\/scan\.json$/, '') }),
          rewrite: 'accessibility_baseline',
        });
        return reply(
          [head, ...(note ? [note] : []), ...rest].join('\n'),
          auditData(engine, scan, maxIssues),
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
        const pkg = await appFor(ctx.policy, s, app);
        const from = sinceOf(since, s);
        const read = await s.device.logs({
          app: pkg,
          level,
          maxLines: READ_LINES,
          ...(from !== undefined && { since: from }),
        });
        // matched as shown: a secret's words find nothing
        const lines = read.lines.map((l) => redactLog(ctx.policy, l));
        return logReply({ ...read, lines }, { pkg, from, contains, maxLines });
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
        const pkg = await appFor(ctx.policy, s, app);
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
        const pkg = await appFor(ctx.policy, s, app);
        const from = since ? sinceOf(since, s) : undefined;
        // a folder where a tool reads, or one Xcode keeps: the names in it go into the answer
        if (symbols) readInside(ctx.policy, symbols, xcodeFolder());
        const { reports, source, note, exits } = await s.device.crashes({
          app: pkg,
          limit,
          ...(from !== undefined && { since: from }),
          ...(symbols && { symbols }),
        });
        const shown = crashList(
          reports.map((r) => ({
            ...r,
            reason: clean(r.reason),
            ...(r.detail && { detail: redactLog(ctx.policy, r.detail).slice(0, 1_000) }),
          })),
        );
        const head = `${reports.length} crash report${reports.length === 1 ? '' : 's'} of ${pkg} from ${source}${note ? `\n${note}` : ''}`;
        return reply(
          [
            head,
            ...shown.lines,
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
          { reports: shown.reports, source, ...(note && { note }), ...(exits && { exits }) },
        );
      },
    }),
  ];
}
