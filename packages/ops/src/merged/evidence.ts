import { z } from 'zod';
import type { Pieces } from '../catalog.js';
import { mergeOp } from '../merge.js';
import { DESTRUCTIVE, READ, refuseGiven, SAVES } from '../tool.js';

export const readLogs = ({
  logs,
  crashes,
  notifications,
}: Pick<Pieces, 'logs' | 'crashes' | 'notifications'>) =>
  mergeOp({
    name: 'read_logs',
    title: 'Logs and crashes',
    description:
      "Read the app's log, or with source crashes its crash, ANR and exit reports, or notifications those it posted (Android). The log: the app's own lines (logcat on Android), newest last, secrets redacted; level, contains, limit (200). Crashes: a bounded summary and each report's file; limit (5), symbols. Use it when the app misbehaves; its requests: capture_network. Returns the lines or reports.",
    input: z
      .object({
        source: z.enum(['app', 'crashes', 'notifications']).default('app'),
        ...logs.input.omit({ maxLines: true }).shape,
        ...crashes.input.omit({ since: true }).shape,
        limit: z.number().int().optional(),
      })
      .strict(),
    annotations: READ,
    parts: [logs, crashes, notifications],
    pick: ({ source, limit, ...a }) => {
      if (source === 'crashes') return [crashes, { ...a, limit }];
      if (source === 'notifications') {
        const { app, contains, level, ...rest } = a;
        refuseGiven(
          { ...rest, level: level === 'info' ? undefined : level },
          'source notifications',
          'notifications take app, contains and limit',
        );
        return [notifications, { app, contains, limit }];
      }
      return [logs, { ...a, maxLines: limit }, { maxLines: 'limit' }];
    },
  });

export const checkScreen = ({
  audit,
  visual,
  design,
}: Pick<Pieces, 'audit' | 'visual' | 'design'>) =>
  mergeOp({
    name: 'check_screen',
    title: 'Check the whole screen',
    description:
      'Check the whole screen: an accessibility audit (WCAG 2.2), a visual regression test, or a Figma frame. accessibility: findings failed or for a person, ids, exact values, what was not tested; settings: again under each (text near 200 %), put back. visual: against the image name in dir, CHECK_FAILED and a diff past tolerance (% of pixels); visual_baseline saves it. design: against the frame in design. dir keeps all. One element: check_element. Returns findings, a diff or what differs.',
    input: z
      .object({
        check: z.enum([
          'accessibility',
          'visual',
          'visual_baseline',
          'accessibility_baseline',
          'design',
        ]),
        ...visual.input.omit({ action: true }).shape,
        name: visual.input.shape.name.optional(),
        ...audit.input.omit({ update: true }).shape,
        design: design.input.shape.design
          .optional()
          .describe('a Figma link, or a frame saved as nodes JSON or get_metadata XML'),
        node: design.input.shape.node,
      })
      .strict(),
    // a baseline and a scan's detail are files on this Mac; settings a sweep changes are written down first and put back
    annotations: SAVES,
    parts: [audit, visual, design],
    pick: ({ check, ...a }) =>
      check === 'design'
        ? [design, a]
        : check === 'accessibility'
          ? [audit, a]
          : check === 'accessibility_baseline'
            ? [audit, { ...a, update: true }]
            : [visual, { ...a, action: check === 'visual' ? 'compare' : 'baseline' }],
  });

/** A report's part's action: a timeline and a flight recorder begin under their own word, and a recorder keeps its own. */
const reportAction = (
  kind: 'report' | 'timeline' | 'flight',
  action: 'start' | 'stop' | 'write',
) =>
  kind === 'flight' && action === 'write'
    ? 'keep'
    : kind !== 'report' && action === 'start'
      ? kind
      : action;

export const recordSession = ({
  record,
  report,
  measure,
  bug,
}: Pick<Pieces, 'record' | 'report' | 'measure' | 'bug'>) =>
  mergeOp({
    name: 'record_session',
    title: 'Video and report',
    description:
      "Keep evidence as files: start a kind, then stop it. video: the screen, one per device. report: a test report, index.html of steps, video, logs, crashes, measures, secrets hidden; write too. timeline: timeline.html of the journey's video, touches, frames, requests, log, memory on one clock. flight: the last seconds, kept on a crash or stall; start, stop. measure: spans, crashes, app busy time while tests run anywhere; nothing on the device. One image: take_screenshot; replays: run_flow. Returns the file.",
    input: z
      .object({
        kind: z
          .enum(['video', 'report', 'timeline', 'flight', 'measure', 'bug'])
          .describe(
            'bug: write, a problem report to read; nothing is sent. flight: write keeps them now. video: to file; the rest: in dir',
          ),
        action: z.enum(['start', 'stop', 'write']),
        ...record.input.omit({ action: true }).shape,
        ...report.input.omit({ action: true }).shape,
        ...measure.input.omit({ action: true, dir: true }).shape,
        maxSeconds: record.input.shape.maxSeconds.describe('video: stops itself after this'),
      })
      .strict(),
    annotations: DESTRUCTIVE,
    parts: [record, report, measure, bug],
    // a timeline and a flight recorder end as a report does
    pick: ({ kind, action, ...a }) =>
      kind === 'video'
        ? [record, { ...a, action }]
        : kind === 'measure'
          ? [measure, { ...a, action }]
          : kind === 'bug'
            ? [bug, { ...a, action }]
            : [report, { ...a, action: reportAction(kind, action) }],
  });
