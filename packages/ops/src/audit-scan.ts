import { existsSync, mkdirSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import {
  baselineText,
  deviceState,
  elementsOf,
  EMPTY_BASELINE,
  evaluate,
  LastScan,
  originEvidence,
  parseBaseline,
  scanFolderOf,
  sizeUnitOf,
  utcDay,
  withBaseline,
  writeScanFiles,
  writeWhole,
  type A11yBaseline,
  type Evaluated,
  type Screen,
  type Swept,
} from '@appdyno/core';
import type { A11yScan, AuditResult, Standard, SweepVariant } from '@appdyno/protocol';
import { z } from 'zod';
import { redactLog, type Policy } from './policy.js';
import type { Session } from './session.js';
import { ToolError } from './tool.js';
import { inside, textInside } from './writes.js';

/** Each app's last scan on a device, by app: a CLI command, one process each, and a server session both compare. */
export const lastScans = deviceState('a11y-scans', z.record(z.string(), LastScan));
/** What a device is asked for: observations the rules may judge as passed, more than the findings an answer lists. */
export const OBSERVED_MAX = 200;

/** What an audit is judged in: the device, its unit, the app in front and the standard; and what may show of words. */
export type ScanOptions = {
  standard?: Standard | undefined;
  types?: readonly string[] | undefined;
  clean: (w: string) => string;
};

/**
 * An audit's observations judged by the rules, compared with nothing: the scan, what to keep of it, the elements it
 * was of, and what the device told of whose views they are. The elements are the read the checks ran on where the
 * device gives it, else the screen read after the audit. Where the device observed anything, or the screen is a
 * sweep's, whose rules find more, whose views they are is read once, for each finding's origin and fix. `variant`: the
 * setting the screen was under; `last`: the scan to compare with.
 */
export async function evaluatedOf(
  s: Session,
  r: AuditResult,
  screen: Screen,
  o: ScanOptions & { variant?: SweepVariant; last?: LastScan | undefined; sweep?: boolean },
) {
  const hello = s.device.hello;
  const app = screen.foreground ?? s.appId;
  const serial = s.device.serial;
  const elements = r.read ? elementsOf(r.read.tree, r.read.traversal) : screen.elements;
  const origin = r.issues.length || o.sweep ? await originEvidence(s.device, app) : {};
  const { scan, record } = evaluate(r, {
    platform: s.device.platform,
    device: {
      serial,
      os: hello?.osVersion ?? '',
      ...(hello?.model && { model: hello.model }),
      virtual: s.device.virtual,
    },
    ...sizeUnitOf(s.device),
    elements,
    ...(o.standard && { standard: o.standard }),
    ...(o.types && { types: o.types }),
    ...(app && { app: { id: app } }),
    ...(o.variant && { variant: o.variant }),
    ...(o.last && { last: o.last }),
    origin,
    clean: o.clean,
  });
  return { scan, record, elements, window: screen.window, app, origin };
}

/** The app's last scan on this device to compare with: none for a scan the device cut short, or of no app. */
export const lastScanOf = (s: Session, app: string | undefined, whole: boolean) =>
  app && whole ? lastScans.read(s.device.serial)?.[app] : undefined;

/** A scan kept as the app's last on this device, unless the device cut it short: compared, that would read as fixed. */
export function keepScan(s: Session, app: string | undefined, whole: boolean, record: LastScan) {
  if (app && whole) lastScans.update(s.device.serial, (now) => ({ ...now, [app]: record }));
}

/**
 * An audit's observations judged by the rules, against the app's last scan on this device, which this one then is:
 * the scan, and the screen it was of.
 */
export async function scanOfAudit(s: Session, r: AuditResult, screen: Screen, o: ScanOptions) {
  const app = screen.foreground ?? s.appId;
  // a scan the device cut short is missing what it dropped: compared, that would read as fixed
  const whole = !r.truncated;
  const judged = await evaluatedOf(s, r, screen, { ...o, last: lastScanOf(s, app, whole) });
  keepScan(s, app, whole, judged.record);
  return judged;
}

/**
 * A session's last audit: its scan as answered, the screen as it was with what its rules made of it, and that screen's
 * layout digest, which a flow's run keeps of each audit step and compares a language's run with.
 */
export const lastAudit = new WeakMap<Session, { scan: A11yScan; swept: Swept; screen: string }>();

/** What a baseline file holds, as a refusal says it. */
const BASELINE_SHAPE =
  'it holds {"version": 1, "findings": [...], "waivers": [{"rule": "text-contrast", "anchor": "#promo*", "reason": "why", "expires": "2027-03-31", "by": "who"}]}, a waiver naming an id or a rule';

/**
 * A baseline file where a tool reads and writes, refused before the device is asked: to write, a file not there yet is
 * an empty one, and one that is there must read as a baseline, so that no other file is written over.
 */
export function baselineOf(policy: Pick<Policy, 'writeDirs'>, file: string, write: boolean) {
  const path = write ? inside(policy, file) : resolve(file);
  if (write && !existsSync(path)) return { path, base: EMPTY_BASELINE };
  let text: string;
  try {
    text = textInside(policy, path);
  } catch (e) {
    if (!(e instanceof ToolError) || e.code !== 'NOT_FOUND') throw e;
    throw new ToolError(
      `no accessibility baseline ${path}`,
      'NOT_FOUND',
      'check_screen with check accessibility_baseline and baseline writes it',
    );
  }
  try {
    return { path, base: parseBaseline(text) };
  } catch (e) {
    throw new ToolError(
      `${path}: ${e instanceof z.ZodError ? z.prettifyError(e) : (e as Error).message}`,
      'INVALID_ARGUMENT',
      BASELINE_SHAPE,
    );
  }
}

/** An e-mail address and a JWT, with no word's edge: an identifier joins its parts with `_`, as `row_<id>`. */
const IDENTIFIER_SECRETS = [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, /eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]+/g];

/**
 * The scan against its baseline, and with `write` the file as the scan leaves it, written in its place. An anchor is
 * hidden more than an answer's words, as git keeps the file for ever: the run's secrets, what a log's line hides by
 * its shape, an e-mail address and a JWT; it is matched so hidden.
 */
export function againstBaseline(
  { scan, record }: Evaluated,
  { path, base }: { path: string; base: A11yBaseline },
  write: boolean,
  policy: Policy,
) {
  const near = relative(process.cwd(), path);
  const file = near && !near.startsWith('..') && !isAbsolute(near) ? near : path;
  const clean = (s: string) =>
    IDENTIFIER_SECRETS.reduce((t, re) => t.replace(re, '•••'), redactLog(policy, s));
  const judged = withBaseline(scan, record, base, { file, today: utcDay(), write, clean });
  if (judged.written) {
    mkdirSync(dirname(path), { recursive: true });
    // whole or not at all, beside it: a write cut short leaves the file a pull request reviews as it was
    writeWhole(path, baselineText(judged.written), { mode: 0o644, durable: true });
  }
  return judged.scan;
}

/** Where a scan's detail may go, refused before anything is asked of the device: a folder the server writes in. */
export const scanDirAllowed = (policy: Pick<Policy, 'writeDirs'>, dir: string) =>
  inside(policy, join(dir, 'scan.json'));

/**
 * The scan's full detail under `dir`, in a folder of its own that the server writes in. The picture is taken after
 * the audit, of the screen it was of; a device that gives no PNG gives no crops.
 */
export async function writeScanDetail(
  s: Session,
  policy: Pick<Policy, 'writeDirs'>,
  dir: string,
  scan: A11yScan,
) {
  const folder = dirname(inside(policy, join(scanFolderOf(dir, scan.at), 'scan.json')));
  // shortcut: the picture the Android checks read stays in the driver, so this is a second one; keep theirs once the driver returns it
  const shot = await s.device.screenshot({ format: 'png', quality: 100 });
  const { w } = await s.standing();
  return writeScanFiles(folder, scan, shot.meta.format === 'png' ? shot.data : undefined, w);
}
