import {
  A11yFinding,
  A11yScan,
  Confidence,
  ElementKey,
  FindingClass,
  Fix,
  Origin,
  Standard,
  SweepVariant,
} from '@appdyno/protocol';
import { z } from 'zod';

/**
 * An audit's data: each finding as 1.3.1 gave an issue (`type`, `rule`, `message`, `label`, `x`, `y`), with its id, ACT
 * outcome, confidence, class and criteria; the counts by WCAG; what was tested. The rest of a scan is in `scan.json`.
 */
export const AuditOut = z.object({
  engine: z.string(),
  /** More findings than listed, or the device stopped at its limit. */
  truncated: z.boolean(),
  /** False where the device stopped at its limit: what it did not observe was judged by no rule. */
  observedAll: z.boolean(),
  issues: z.array(
    z.object({
      type: z.string(),
      rule: z.string(),
      message: z.string(),
      label: z.string().optional(),
      x: z.number().optional(),
      y: z.number().optional(),
      id: z.string(),
      outcome: A11yFinding.shape.outcome,
      confidence: Confidence,
      class: FindingClass,
      criteria: z.array(z.string()),
      advisory: z.array(z.string()).optional(),
      key: ElementKey.optional(),
      origin: Origin.optional(),
      fix: Fix.optional(),
      variant: SweepVariant.optional(),
      /** A setting's finding: its frame in the screen's units, as a window marks it. */
      rect: A11yFinding.shape.rect,
      verdict: A11yFinding.shape.verdict,
      baseline: A11yFinding.shape.baseline,
    }),
  ),
  standard: Standard,
  /** WCAG findings failed, and those for a person. */
  failed: z.number().int(),
  cantTell: z.number().int(),
  /** The criteria a rule ran for. */
  tested: z.array(z.string()),
  compared: A11yScan.shape.compared,
  baseline: A11yScan.shape.baseline,
  sweep: A11yScan.shape.sweep,
  files: A11yScan.shape.files,
});

export const LogsOut = z.object({
  /** The lines shown, as `limit` counts them: one the log repeats is one. */
  lines: z.number(),
  /** How many more of the log's lines those stand for; absent where none of them repeats. */
  repeats: z.number().optional(),
  /** Older lines left out, counted as `lines` are. */
  dropped: z.number(),
  source: z.string(),
  note: z.string().optional(),
});

export const NotificationsOut = z.object({
  notifications: z.array(
    z.object({
      at: z.string().optional(),
      title: z.string().optional(),
      text: z.string().optional(),
      channel: z.string().optional(),
      importance: z.number().optional(),
      dismissed: z.literal(true).optional(),
    }),
  ),
  source: z.string(),
  note: z.string().optional(),
});

export const CrashesOut = z.object({
  reports: z.array(
    z.object({
      at: z.string(),
      reason: z.string(),
      detail: z.string().optional(),
      file: z.string().optional(),
      symbolicated: z.string().optional(),
    }),
  ),
  source: z.string(),
  note: z.string().optional(),
  exits: z
    .array(
      z.object({
        reason: z.string(),
        count: z.number().int(),
        newest: z.string(),
        memory: z.string().optional(),
      }),
    )
    .optional(),
});
