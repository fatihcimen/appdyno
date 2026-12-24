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
      "Read what the app left when it misbehaved, as after a crash, a freeze or a failed step: its log (logcat on Android), its crash, ANR and exit reports, or the notifications it posted, by source. The log holds the app's own lines since the last action, newest last, with secrets hidden; since reaches further back. A crash is a bounded summary with the path of its whole report. What is on the screen is read_screen's, its web requests capture_network's. Returns the lines or reports.",
    words: {
      source: 'app: the log; crashes: with ANRs, exits; notifications: Android',
      level: 'the log: this level and worse',
      contains: 'the log, notifications: with these words, any case',
      limit: 'how many of the newest: default 200, crashes 5',
    },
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
      "Check the whole screen: an accessibility audit (WCAG 2.2), a visual regression against a saved image, or its differences from a Figma frame. One element is check_element's, reading it read_screen's. It touches nothing in the app; a device setting an audit changes is put back, and it writes files only for a baseline or with dir. Returns what fails, what a person must judge and what was not tested, or what differs; visual fails with CHECK_FAILED past tolerance.",
    words: {
      check:
        'accessibility_baseline: write findings to baseline as known; visual_baseline: save the image visual compares; design: a Figma frame',
      name: 'visual: the image, as login',
      dir: 'visual: the folder of images, default appdyno-baselines; else where details go',
      tolerance: 'visual: percent of pixels that may differ',
      masks: 'visual, design: not compared: boxes, or elements by text, id, role',
      types: 'accessibility: only these kinds of finding',
      maxIssues: 'accessibility: how many to list',
      standard: 'accessibility: default wcag22-aa',
      settings: 'accessibility: audit again under each (text ~200%), then put back',
      node: "design: the frame's id, where there are several",
    },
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
      'Keep evidence as files: a video of the screen, a test report, a timeline, or the last seconds before a crash, by kind, for a person to see. Call start, do the steps, then stop; what came before start is not in it, and a stop with none started fails. One video runs at a time on a device. Secrets are hidden in text, not in pictures. For one image use take_screenshot, for a test to replay run_flow. Returns the files, in a place it names unless file or dir says.',
    words: {
      kind: 'report: a page of steps, video, logs, crashes; timeline: video, touches, frames, requests, log on one clock; flight: the last seconds, kept on a crash or stall, or now by write; measure: crashes, spans, busy time as tests run; bug: write, a problem report, never sent',
      action: 'write: a report so far, the flight now, a bug',
      file: 'video: .mp4 or .mov, as the device records',
      overwrite: 'video: replace an existing file',
      dir: 'all but video: a folder for it',
      maxSeconds: 'video: stops itself after this, 3600 at most',
    },
    input: z
      .object({
        kind: z.enum(['video', 'report', 'timeline', 'flight', 'measure', 'bug']),
        action: z.enum(['start', 'stop', 'write']),
        ...record.input.omit({ action: true }).shape,
        ...report.input.omit({ action: true }).shape,
        ...measure.input.omit({ action: true, dir: true }).shape,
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
